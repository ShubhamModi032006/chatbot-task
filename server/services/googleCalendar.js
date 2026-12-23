import { google } from 'googleapis';
import { User } from '../models/User.js';
import { decryptText } from '../utils/crypto.js';

export const CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.freebusy',
];

export function createOAuthClient() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI ||
    'http://localhost:5000/api/calendar/callback';

  if (!clientId || !clientSecret) {
    throw new Error(
      'GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is missing in server/.env'
    );
  }

  return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
}

export function getGoogleAuthUrl(state) {
  const oauth2Client = createOAuthClient();
  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: CALENDAR_SCOPES,
    state,
  });
}

function isTokenRevokedError(err) {
  const msg = String(err?.message || '').toLowerCase();
  const code = err?.code || err?.status || err?.response?.status;
  return (
    code === 401 ||
    msg.includes('invalid_grant') ||
    msg.includes('invalid_token') ||
    msg.includes('token has been expired or revoked')
  );
}

async function getCalendarClientForUser(userId) {
  const user = await User.findById(userId).select(
    '+googleRefreshTokenEnc timezone googleCalendarConnected googleCalendarNeedsReconnect'
  );

  if (!user || !user.googleRefreshTokenEnc) {
    const err = new Error(
      'Google Calendar is not connected. Please click "Connect Calendar" first.'
    );
    err.code = 'CALENDAR_NOT_CONNECTED';
    throw err;
  }

  let refreshToken;
  try {
    refreshToken = decryptText(user.googleRefreshTokenEnc);
  } catch {
    user.googleCalendarConnected = false;
    user.googleCalendarNeedsReconnect = true;
    await user.save();
    const err = new Error(
      'Calendar access needs to be reconnected. Please click "Reconnect Calendar".'
    );
    err.code = 'CALENDAR_RECONNECT_REQUIRED';
    throw err;
  }

  const oauth2Client = createOAuthClient();
  oauth2Client.setCredentials({ refresh_token: refreshToken });

  const calendar = google.calendar({ version: 'v3', auth: oauth2Client });
  return { calendar, user };
}

async function withCalendarErrorHandling(user, fn) {
  try {
    return await fn();
  } catch (err) {
    if (isTokenRevokedError(err)) {
      user.googleCalendarConnected = false;
      user.googleCalendarNeedsReconnect = true;
      await user.save();
      const reconnectErr = new Error(
        'Your Google Calendar access expired or was removed. Please click "Reconnect Calendar".'
      );
      reconnectErr.code = 'CALENDAR_RECONNECT_REQUIRED';
      throw reconnectErr;
    }
    throw err;
  }
}

function addMinutesToWallClock(dateStr, timeStr, durationMinutes) {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hour, minute] = timeStr.split(':').map(Number);
  const endMs =
    Date.UTC(year, month - 1, day, hour, minute) + durationMinutes * 60_000;
  const d = new Date(endMs);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(
    d.getUTCDate()
  )}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:00`;
}

/**
 * Lists upcoming/range events from the user's primary Google Calendar.
 */
export async function listEvents({ userId, startDate, endDate }) {
  const { calendar, user } = await getCalendarClientForUser(userId);
  const timeZone = user.timezone || 'UTC';

  const timeMin = new Date(`${startDate}T00:00:00Z`).toISOString();
  const timeMax = new Date(`${endDate}T23:59:59Z`).toISOString();

  return withCalendarErrorHandling(user, async () => {
    const res = await calendar.events.list({
      calendarId: 'primary',
      timeMin,
      timeMax,
      timeZone,
      singleEvents: true,
      orderBy: 'startTime',
      maxResults: 25,
    });

    const items = res.data.items || [];
    return items.map((ev) => ({
      id: ev.id,
      title: ev.summary || '(No title)',
      start: ev.start?.dateTime || ev.start?.date || '',
      end: ev.end?.dateTime || ev.end?.date || '',
      location: ev.location || '',
    }));
  });
}

/**
 * Checks busy blocks on the user's primary calendar for a date range.
 */
export async function checkFreeTime({ userId, startDate, endDate }) {
  const { calendar, user } = await getCalendarClientForUser(userId);
  const timeZone = user.timezone || 'UTC';

  const timeMin = new Date(`${startDate}T00:00:00Z`).toISOString();
  const timeMax = new Date(`${endDate}T23:59:59Z`).toISOString();

  return withCalendarErrorHandling(user, async () => {
    const res = await calendar.freebusy.query({
      requestBody: {
        timeMin,
        timeMax,
        timeZone,
        items: [{ id: 'primary' }],
      },
    });

    const busy = res.data.calendars?.primary?.busy || [];
    return { timeZone, busy };
  });
}

/**
 * Creates a real Google Calendar event (called ONLY after user confirms).
 */
export async function createGoogleEvent({
  userId,
  title,
  date,
  startTime,
  durationMinutes,
  description,
  timezone,
}) {
  const { calendar, user } = await getCalendarClientForUser(userId);
  const tz = timezone || user.timezone || 'UTC';
  const startDateTime = `${date}T${startTime}:00`;
  const endDateTime = addMinutesToWallClock(date, startTime, durationMinutes);

  return withCalendarErrorHandling(user, async () => {
    const res = await calendar.events.insert({
      calendarId: 'primary',
      requestBody: {
        summary: title,
        description: description || undefined,
        start: { dateTime: startDateTime, timeZone: tz },
        end: { dateTime: endDateTime, timeZone: tz },
      },
    });
    return res.data;
  });
}

/**
 * Updates an existing Google Calendar event (called ONLY after user confirms).
 */
export async function updateGoogleEvent({
  userId,
  eventId,
  title,
  date,
  startTime,
  durationMinutes,
  description,
  timezone,
}) {
  const { calendar, user } = await getCalendarClientForUser(userId);
  const tz = timezone || user.timezone || 'UTC';
  const startDateTime = `${date}T${startTime}:00`;
  const endDateTime = addMinutesToWallClock(date, startTime, durationMinutes);

  return withCalendarErrorHandling(user, async () => {
    const res = await calendar.events.patch({
      calendarId: 'primary',
      eventId,
      requestBody: {
        summary: title,
        description: description || undefined,
        start: { dateTime: startDateTime, timeZone: tz },
        end: { dateTime: endDateTime, timeZone: tz },
      },
    });
    return res.data;
  });
}
