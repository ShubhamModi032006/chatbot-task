import { z } from 'zod';
import { PendingAction } from '../models/PendingAction.js';
import { checkFreeTime, listEvents } from '../services/googleCalendar.js';

const rangeSchema = z.object({
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'startDate must be YYYY-MM-DD'),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'endDate must be YYYY-MM-DD'),
});

const createEventSchema = z.object({
  title: z.string().trim().min(1).max(200),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD'),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'startTime must be HH:MM (24-hour)'),
  durationMinutes: z.coerce.number().int().min(5).max(1440).default(60),
  description: z.string().trim().max(1000).optional(),
});

const updateEventSchema = createEventSchema.extend({
  eventId: z.string().trim().min(1, 'eventId is required'),
});

export const listEventsDefinition = {
  type: 'function',
  function: {
    name: 'list_events',
    description:
      'List events on the user Google Calendar between startDate and endDate (YYYY-MM-DD).',
    parameters: {
      type: 'object',
      properties: {
        startDate: { type: 'string', description: 'Start date YYYY-MM-DD' },
        endDate: { type: 'string', description: 'End date YYYY-MM-DD' },
      },
      required: ['startDate', 'endDate'],
    },
  },
};

export const checkFreeTimeDefinition = {
  type: 'function',
  function: {
    name: 'check_free_time',
    description:
      'Check busy times on the user Google Calendar between startDate and endDate (YYYY-MM-DD) to find free slots.',
    parameters: {
      type: 'object',
      properties: {
        startDate: { type: 'string', description: 'Start date YYYY-MM-DD' },
        endDate: { type: 'string', description: 'End date YYYY-MM-DD' },
      },
      required: ['startDate', 'endDate'],
    },
  },
};

export const createEventDefinition = {
  type: 'function',
  function: {
    name: 'create_event',
    description:
      'Prepare a new calendar event for the user to confirm. Does NOT write to Google Calendar until the user clicks Confirm.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Event title' },
        date: { type: 'string', description: 'Date in YYYY-MM-DD' },
        startTime: { type: 'string', description: 'Start time in 24h HH:MM' },
        durationMinutes: {
          type: 'number',
          description: 'Duration in minutes (e.g. 60)',
        },
        description: { type: 'string', description: 'Optional description' },
      },
      required: ['title', 'date', 'startTime', 'durationMinutes'],
    },
  },
};

export const updateEventDefinition = {
  type: 'function',
  function: {
    name: 'update_event',
    description:
      'Prepare an update to an existing Google Calendar event for the user to confirm. Does NOT write until the user clicks Confirm.',
    parameters: {
      type: 'object',
      properties: {
        eventId: { type: 'string', description: 'Existing Google Calendar event ID' },
        title: { type: 'string', description: 'Updated title' },
        date: { type: 'string', description: 'Updated date YYYY-MM-DD' },
        startTime: { type: 'string', description: 'Updated start time HH:MM' },
        durationMinutes: { type: 'number', description: 'Duration in minutes' },
        description: { type: 'string', description: 'Optional description' },
      },
      required: ['eventId', 'title', 'date', 'startTime', 'durationMinutes'],
    },
  },
};

export async function runListEvents(args, { userId }) {
  const parsed = rangeSchema.safeParse(args);
  if (!parsed.success) {
    return { modelResult: { ok: false, error: parsed.error.errors[0].message } };
  }

  try {
    const events = await listEvents({ userId, ...parsed.data });
    return { modelResult: { ok: true, events } };
  } catch (err) {
    return {
      modelResult: { ok: false, error: err.message },
      needsReconnect: err.code === 'CALENDAR_RECONNECT_REQUIRED',
    };
  }
}

export async function runCheckFreeTime(args, { userId }) {
  const parsed = rangeSchema.safeParse(args);
  if (!parsed.success) {
    return { modelResult: { ok: false, error: parsed.error.errors[0].message } };
  }

  try {
    const data = await checkFreeTime({ userId, ...parsed.data });
    return { modelResult: { ok: true, ...data } };
  } catch (err) {
    return {
      modelResult: { ok: false, error: err.message },
      needsReconnect: err.code === 'CALENDAR_RECONNECT_REQUIRED',
    };
  }
}

export async function runCreateEvent(args, { userId, chatId, timezone }) {
  const parsed = createEventSchema.safeParse(args);
  if (!parsed.success) {
    return { modelResult: { ok: false, error: parsed.error.errors[0].message } };
  }

  const pendingAction = await PendingAction.create({
    userId,
    chatId,
    actionType: 'create_event',
    status: 'pending',
    ...parsed.data,
    timezone: timezone || 'UTC',
  });

  return {
    modelResult: {
      ok: true,
      pendingConfirmation: true,
      message:
        'A confirmation card has been shown to the user. Wait for them to click Confirm.',
    },
    pendingAction,
  };
}

export async function runUpdateEvent(args, { userId, chatId, timezone }) {
  const parsed = updateEventSchema.safeParse(args);
  if (!parsed.success) {
    return { modelResult: { ok: false, error: parsed.error.errors[0].message } };
  }

  const pendingAction = await PendingAction.create({
    userId,
    chatId,
    actionType: 'update_event',
    status: 'pending',
    ...parsed.data,
    timezone: timezone || 'UTC',
  });

  return {
    modelResult: {
      ok: true,
      pendingConfirmation: true,
      message:
        'An update confirmation card has been shown to the user. Wait for them to click Confirm.',
    },
    pendingAction,
  };
}
