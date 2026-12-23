import crypto from 'crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { PendingAction } from '../models/PendingAction.js';
import { User } from '../models/User.js';
import {
  createGoogleEvent,
  createOAuthClient,
  getGoogleAuthUrl,
  updateGoogleEvent,
} from '../services/googleCalendar.js';
import { encryptText } from '../utils/crypto.js';

const router = express.Router();
router.use(requireAuth);

const timezoneSchema = z.object({
  timezone: z.string().trim().min(1).max(80),
});

const editPendingSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Time must be HH:MM'),
  durationMinutes: z.coerce.number().int().min(5).max(1440),
  description: z.string().trim().max(1000).optional(),
});

// GET /api/calendar/status
router.get('/status', (req, res) => {
  res.json({
    connected: Boolean(req.user.googleCalendarConnected),
    needsReconnect: Boolean(req.user.googleCalendarNeedsReconnect),
    timezone: req.user.timezone || 'UTC',
  });
});

// POST /api/calendar/timezone — save the browser's IANA timezone
router.post('/timezone', async (req, res, next) => {
  try {
    const parsed = timezoneSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0].message });
    }

    await User.findByIdAndUpdate(req.user._id, {
      timezone: parsed.data.timezone,
    });

    res.json({ timezone: parsed.data.timezone });
  } catch (error) {
    next(error);
  }
});

// GET /api/calendar/connect — start Google OAuth 2.0 flow with random state
router.get('/connect', (req, res, next) => {
  try {
    const state = crypto.randomBytes(24).toString('hex');
    const signedState = jwt.sign(
      { state, userId: String(req.user._id) },
      process.env.JWT_SECRET,
      { expiresIn: '10m' }
    );

    res.cookie('gcal_oauth_state', signedState, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 10 * 60 * 1000,
    });

    const url = getGoogleAuthUrl(state);
    res.json({ url });
  } catch (error) {
    next(error);
  }
});

// GET /api/calendar/callback — verify state, encrypt refresh token, redirect
router.get('/callback', async (req, res) => {
  const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';

  try {
    const { code, state, error: oauthError } = req.query;
    if (oauthError) {
      return res.redirect(`${clientUrl}/?calendar=denied`);
    }

    const signedCookie = req.cookies?.gcal_oauth_state;
    if (!signedCookie || !state || !code) {
      return res.redirect(`${clientUrl}/?calendar=invalid_state`);
    }

    const decoded = jwt.verify(signedCookie, process.env.JWT_SECRET);
    if (
      decoded.state !== state ||
      decoded.userId !== String(req.user._id)
    ) {
      return res.redirect(`${clientUrl}/?calendar=invalid_state`);
    }

    res.clearCookie('gcal_oauth_state', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
    });

    const oauth2Client = createOAuthClient();
    const { tokens } = await oauth2Client.getToken(String(code));

    const update = {
      googleCalendarConnected: true,
      googleCalendarNeedsReconnect: false,
    };

    if (tokens.refresh_token) {
      update.googleRefreshTokenEnc = encryptText(tokens.refresh_token);
    }

    await User.findByIdAndUpdate(req.user._id, update);

    res.redirect(`${clientUrl}/?calendar=connected`);
  } catch (err) {
    console.error('Google Calendar callback error:', err.message);
    res.redirect(`${clientUrl}/?calendar=error`);
  }
});

// POST /api/calendar/disconnect — remove encrypted token
router.post('/disconnect', async (req, res, next) => {
  try {
    await User.findByIdAndUpdate(req.user._id, {
      googleRefreshTokenEnc: '',
      googleCalendarConnected: false,
      googleCalendarNeedsReconnect: false,
    });
    res.json({ connected: false, needsReconnect: false });
  } catch (error) {
    next(error);
  }
});

// PUT /api/calendar/pending/:id — edit a pending event before confirming
router.put('/pending/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid pending action ID.' });
    }

    const parsed = editPendingSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0].message });
    }

    const action = await PendingAction.findOneAndUpdate(
      { _id: id, userId: req.user._id, status: 'pending' },
      parsed.data,
      { new: true, runValidators: true }
    );

    if (!action) {
      return res
        .status(404)
        .json({ error: 'Pending action not found or already processed.' });
    }

    res.json({ action });
  } catch (error) {
    next(error);
  }
});

// POST /api/calendar/pending/:id/confirm — atomically confirm & write to Google Calendar
router.post('/pending/:id/confirm', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid pending action ID.' });
    }

    // Atomic lock prevents double-clicks from creating duplicate events
    const action = await PendingAction.findOneAndUpdate(
      { _id: id, userId: req.user._id, status: 'pending' },
      { status: 'confirmed' },
      { new: true }
    );

    if (!action) {
      return res
        .status(409)
        .json({ error: 'This event was already confirmed or cancelled.' });
    }

    try {
      let googleEvent;
      if (action.actionType === 'update_event' && action.eventId) {
        googleEvent = await updateGoogleEvent({
          userId: req.user._id,
          eventId: action.eventId,
          title: action.title,
          date: action.date,
          startTime: action.startTime,
          durationMinutes: action.durationMinutes,
          description: action.description,
          timezone: action.timezone,
        });
      } else {
        googleEvent = await createGoogleEvent({
          userId: req.user._id,
          title: action.title,
          date: action.date,
          startTime: action.startTime,
          durationMinutes: action.durationMinutes,
          description: action.description,
          timezone: action.timezone,
        });
      }

      action.googleEventLink = googleEvent.htmlLink || '';
      await action.save();

      res.json({ action });
    } catch (calErr) {
      // Revert back to pending if writing to Google Calendar failed
      action.status = 'pending';
      await action.save();

      const status =
        calErr.code === 'CALENDAR_RECONNECT_REQUIRED' ||
        calErr.code === 'CALENDAR_NOT_CONNECTED'
          ? 401
          : 500;
      return res.status(status).json({
        error: calErr.message,
        needsReconnect: calErr.code === 'CALENDAR_RECONNECT_REQUIRED',
      });
    }
  } catch (error) {
    next(error);
  }
});

// POST /api/calendar/pending/:id/cancel — cancel a pending event
router.post('/pending/:id/cancel', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid pending action ID.' });
    }

    const action = await PendingAction.findOneAndUpdate(
      { _id: id, userId: req.user._id, status: 'pending' },
      { status: 'cancelled' },
      { new: true }
    );

    if (!action) {
      return res
        .status(404)
        .json({ error: 'Pending action not found or already processed.' });
    }

    res.json({ action });
  } catch (error) {
    next(error);
  }
});

export default router;
