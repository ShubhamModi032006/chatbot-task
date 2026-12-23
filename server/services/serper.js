const SERPER_TIMEOUT_MS = 8000;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const DAILY_SEARCH_LIMIT = 40;

const searchCache = new Map();
const dailyUsage = new Map();

function getTodayKey(userId) {
  const day = new Date().toISOString().slice(0, 10);
  return `${userId}:${day}`;
}

function checkAndIncrementDailyLimit(userId) {
  const key = getTodayKey(userId);
  const count = dailyUsage.get(key) || 0;
  if (count >= DAILY_SEARCH_LIMIT) {
    throw new Error(
      `Daily search limit (${DAILY_SEARCH_LIMIT}) reached. Please try again tomorrow.`
    );
  }
  dailyUsage.set(key, count + 1);
}

function getCached(cacheKey) {
  const entry = searchCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    searchCache.delete(cacheKey);
    return null;
  }
  return entry.data;
}

function setCached(cacheKey, data) {
  searchCache.set(cacheKey, { data, expiresAt: Date.now() + CACHE_TTL_MS });
}

async function postSerper(endpoint, body) {
  const apiKey = process.env.SERPER_API_KEY;
  if (!apiKey) {
    throw new Error('SERPER_API_KEY is missing in server/.env');
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'X-API-KEY': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(SERPER_TIMEOUT_MS),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Serper API error (${response.status}): ${text || 'Request failed'}`);
  }

  return response.json();
}

/**
 * Searches the web via Serper and returns up to 5 concise results.
 */
export async function searchWeb(query, userId) {
  const normalized = query.trim().toLowerCase();
  const cacheKey = `web:${normalized}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  checkAndIncrementDailyLimit(userId);

  const data = await postSerper('https://google.serper.dev/search', {
    q: query.trim(),
    num: 5,
  });

  const results = (data.organic || []).slice(0, 5).map((item) => ({
    title: item.title || 'Untitled',
    link: item.link || '',
    snippet: item.snippet || '',
  })).filter((r) => r.link);

  setCached(cacheKey, results);
  return results;
}

/**
 * Searches images via Serper with safe search enabled and returns up to 6 results.
 */
export async function searchImages(query, userId) {
  const normalized = query.trim().toLowerCase();
  const cacheKey = `images:${normalized}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  checkAndIncrementDailyLimit(userId);

  const data = await postSerper('https://google.serper.dev/images', {
    q: query.trim(),
    num: 6,
    safe: 'active',
  });

  const results = (data.images || [])
    .slice(0, 6)
    .map((item) => ({
      title: item.title || 'Image',
      thumbnailUrl: item.thumbnailUrl || item.imageUrl || '',
      imageUrl: item.imageUrl || item.thumbnailUrl || '',
      sourceUrl: item.link || item.imageUrl || '',
    }))
    .filter((img) => img.sourceUrl && (img.thumbnailUrl || img.imageUrl));

  setCached(cacheKey, results);
  return results;
}
