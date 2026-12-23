import { saveMemoryDefinition, runSaveMemory } from './saveMemory.js';
import {
  searchWebDefinition,
  searchImagesDefinition,
  runSearchWeb,
  runSearchImages,
} from './searchTools.js';
import {
  listEventsDefinition,
  checkFreeTimeDefinition,
  createEventDefinition,
  updateEventDefinition,
  runListEvents,
  runCheckFreeTime,
  runCreateEvent,
  runUpdateEvent,
} from './calendarTools.js';

/**
 * Tool definitions sent to Groq.
 */
export function getToolDefinitions() {
  return [
    saveMemoryDefinition,
    searchWebDefinition,
    searchImagesDefinition,
    listEventsDefinition,
    checkFreeTimeDefinition,
    createEventDefinition,
    updateEventDefinition,
  ];
}

const TOOL_HANDLERS = {
  save_memory: async (args, ctx) => ({
    modelResult: await runSaveMemory(args, ctx),
  }),
  search_web: runSearchWeb,
  search_images: runSearchImages,
  list_events: runListEvents,
  check_free_time: runCheckFreeTime,
  create_event: runCreateEvent,
  update_event: runUpdateEvent,
};

/**
 * Executes a named tool with context from the authenticated Express request.
 */
export async function executeTool(name, rawArgs, context) {
  const handler = TOOL_HANDLERS[name];
  if (!handler) {
    return { modelResult: { ok: false, error: `Unknown tool: ${name}` } };
  }

  let args = {};
  try {
    args =
      typeof rawArgs === 'string' && rawArgs.trim()
        ? JSON.parse(rawArgs)
        : rawArgs || {};
  } catch {
    return { modelResult: { ok: false, error: 'Invalid JSON arguments for tool.' } };
  }

  return handler(args, context);
}
