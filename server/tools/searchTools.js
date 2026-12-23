import { z } from 'zod';
import { searchImages, searchWeb } from '../services/serper.js';

const querySchema = z.object({
  query: z.string().trim().min(1, 'Search query cannot be empty').max(200),
});

export const searchWebDefinition = {
  type: 'function',
  function: {
    name: 'search_web',
    description:
      'Search the web for current information, news, facts, or documentation. Returns up to 5 results.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'The search query to look up on the web.',
        },
      },
      required: ['query'],
    },
  },
};

export const searchImagesDefinition = {
  type: 'function',
  function: {
    name: 'search_images',
    description:
      'Search for images on the web when the user asks to see pictures, photos, diagrams, or visual examples.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'The image search query.',
        },
      },
      required: ['query'],
    },
  },
};

export async function runSearchWeb(args, { userId }) {
  const parsed = querySchema.safeParse(args);
  if (!parsed.success) {
    return { modelResult: { ok: false, error: 'Invalid search query.' } };
  }

  try {
    const results = await searchWeb(parsed.data.query, userId);
    if (results.length === 0) {
      return {
        modelResult: { ok: true, results: [], note: 'No web results found.' },
        sources: [],
      };
    }

    return {
      modelResult: { ok: true, results },
      sources: results.map((r) => ({ title: r.title, link: r.link })),
    };
  } catch (err) {
    return {
      modelResult: { ok: false, error: err.message || 'Web search failed.' },
    };
  }
}

export async function runSearchImages(args, { userId }) {
  const parsed = querySchema.safeParse(args);
  if (!parsed.success) {
    return { modelResult: { ok: false, error: 'Invalid image search query.' } };
  }

  try {
    const images = await searchImages(parsed.data.query, userId);
    if (images.length === 0) {
      return {
        modelResult: { ok: true, count: 0, note: 'No images found.' },
        images: [],
      };
    }

    // Only send titles/count to the model to save tokens; full URLs go to the UI
    return {
      modelResult: {
        ok: true,
        count: images.length,
        titles: images.map((img) => img.title),
      },
      images,
    };
  } catch (err) {
    return {
      modelResult: { ok: false, error: err.message || 'Image search failed.' },
    };
  }
}
