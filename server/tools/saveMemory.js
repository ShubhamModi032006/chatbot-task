import { z } from 'zod';
import { Memory } from '../models/Memory.js';

const saveMemoryInputSchema = z.object({
  key: z.string().trim().min(1).max(60),
  value: z.string().trim().min(1).max(500),
});

// Reject anything that looks like a secret, credential, or payment card
const SECRET_KEY_PATTERN =
  /(password|passcode|pin|secret|api[_-]?key|token|auth|credit[_-]?card|card[_-]?number|cvv|ssn)/i;
const SECRET_VALUE_PATTERN =
  /(gsk_[A-Za-z0-9]{10,}|sk-[A-Za-z0-9]{10,}|Bearer\s+[A-Za-z0-9._-]+)/i;

export const saveMemoryDefinition = {
  type: 'function',
  function: {
    name: 'save_memory',
    description:
      'Save a lasting fact about the user (such as name, preferences, routine, or goals). Never save passwords, API keys, card numbers, or other secrets.',
    parameters: {
      type: 'object',
      properties: {
        key: {
          type: 'string',
          description:
            'Short lowercase label for the fact, e.g. "name", "favorite_language", "wake_up_time", "goal".',
        },
        value: {
          type: 'string',
          description: 'Concise value of the fact to remember.',
        },
      },
      required: ['key', 'value'],
    },
  },
};

export async function runSaveMemory(args, { userId }) {
  const parsed = saveMemoryInputSchema.safeParse(args);
  if (!parsed.success) {
    return { ok: false, error: 'Invalid memory key or value.' };
  }

  const key = parsed.data.key.toLowerCase().replace(/\s+/g, '_');
  const value = parsed.data.value;

  if (SECRET_KEY_PATTERN.test(key) || SECRET_VALUE_PATTERN.test(value)) {
    return {
      ok: false,
      error: 'Refused: sensitive secrets cannot be saved as memories.',
    };
  }

  const memory = await Memory.findOneAndUpdate(
    { userId, key },
    { value },
    { upsert: true, new: true, runValidators: true }
  );

  return {
    ok: true,
    memory: { key: memory.key, value: memory.value },
  };
}
