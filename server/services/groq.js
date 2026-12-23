import Groq from 'groq-sdk';

let groqClient = null;

/**
 * Lazily initializes and returns the Groq SDK client using GROQ_API_KEY.
 */
export function getGroqClient() {
  if (!process.env.GROQ_API_KEY) {
    throw new Error('GROQ_API_KEY is missing in server/.env');
  }

  if (!groqClient) {
    groqClient = new Groq({ apiKey: process.env.GROQ_API_KEY });
  }

  return groqClient;
}

/**
 * Streams a chat completion from Groq using the configured GROQ_MODEL.
 */
export async function streamChatCompletion({ messages, tools, signal }) {
  const groq = getGroqClient();
  const model = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';

  const payload = {
    model,
    messages,
    stream: true,
  };

  if (tools && tools.length > 0) {
    payload.tools = tools;
    payload.tool_choice = 'auto';
  }

  return groq.chat.completions.create(payload, { signal });
}

/**
 * Summarizes older chat messages concisely to keep token usage low.
 */
export async function summarizeMessages({ existingSummary, messagesToSummarize }) {
  const groq = getGroqClient();
  const model = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';

  const transcript = messagesToSummarize
    .map((m) => `${m.role}: ${m.content.slice(0, 400)}`)
    .join('\n');

  const prompt = existingSummary
    ? `Previous summary:\n${existingSummary}\n\nNewer messages:\n${transcript}\n\nUpdate the summary in 3-5 short bullet points keeping key facts and decisions.`
    : `Summarize these messages in 3-5 short bullet points keeping key facts and decisions:\n\n${transcript}`;

  const response = await groq.chat.completions.create({
    model,
    messages: [
      {
        role: 'system',
        content: 'You write brief, factual conversation summaries.',
      },
      { role: 'user', content: prompt },
    ],
    max_tokens: 220,
    temperature: 0.2,
  });

  return response.choices?.[0]?.message?.content?.trim() || existingSummary || '';
}

/**
 * Classifies whether a user message requires web search, image search, or normal chat.
 */
export async function classifyUserIntent({ userMessage }) {
  const groq = getGroqClient();
  const model = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';

  try {
    const response = await groq.chat.completions.create({
      model,
      messages: [
        {
          role: 'system',
          content:
            'Decide if the user message needs a live web search, an image search, calendar tools, or normal chat. ' +
            'Reply ONLY with JSON: {"action":"chat"|"search_web"|"search_images"|"calendar","query":"concise search query if search"}. ' +
            'Use "calendar" when the user asks about their schedule, events, free time, planning their week/study, or creating/updating calendar events. ' +
            'Use "search_images" when the user asks for pictures, photos, images, or visual examples. ' +
            'Use "search_web" when the user asks for current events, latest news/versions, live facts, or explicitly asks to search. ' +
            'Use "chat" for everything else.',
        },
        { role: 'user', content: userMessage.slice(0, 500) },
      ],
      max_tokens: 80,
      temperature: 0,
    });

    const raw = response.choices?.[0]?.message?.content?.trim() || '';
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return { action: 'chat', query: '' };

    const parsed = JSON.parse(match[0]);
    if (
      parsed.action === 'search_web' ||
      parsed.action === 'search_images' ||
      parsed.action === 'calendar'
    ) {
      return {
        action: parsed.action,
        query: String(parsed.query || userMessage).slice(0, 200),
      };
    }
    return { action: 'chat', query: '' };
  } catch {
    return { action: 'chat', query: '' };
  }
}

/**
 * Converts Groq API errors (especially 429 rate limits) into friendly messages.
 */
export function getFriendlyGroqError(error) {
  if (error?.status === 429 || error?.error?.code === 'rate_limit_exceeded') {
    return 'The AI is getting too many requests right now (rate limit reached). Please wait a few seconds and try again.';
  }

  if (error?.status === 401) {
    return 'Invalid Groq API key. Please check GROQ_API_KEY in server/.env.';
  }

  return error?.message || 'Failed to get a response from the AI.';
}
