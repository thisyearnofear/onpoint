/**
 * Daily Mindcase trend bundle for Runway.
 *
 * One cached bundle per UTC day chooses among the curated Runway themes. The
 * bundle is intentionally small: three fixed-row paid pulls (X trends, fashion
 * TikTok posts and Google Shopping products), Redis-persisted so user traffic and process restarts do not
 * multiply spend. Without a key, or while the first pull is still running, the
 * caller receives an explicitly labelled fixture using the editorial rotation.
 */

const crypto = require('crypto');
const { getRedis } = require('../redis');
const logger = require('../logger');
const mindcase = require('../mindcase');
const { getTheme, themeOfDay, FREESTYLE_ID } = require('./themes');
const { chooseThemeFromSignals, productQueryForTheme } = require('./trend-signals');

const CACHE_TTL_SECONDS = 36 * 60 * 60;
const PRODUCT_TTL_SECONDS = 30 * 24 * 60 * 60;
const NEGATIVE_TTL_MS = 10 * 60 * 1000;
const mem = new Map();
const negativeMem = new Map();
const inflight = new Map();
const memProducts = new Map();

function utcDate(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}

function cacheKey(date) {
  return `runway:mindcase:daily:${date}`;
}

async function readyRedis(timeoutMs = 1500) {
  const redis = getRedis();
  if (!redis || redis.status === 'ready') return redis;
  if (!['wait', 'connecting', 'connect'].includes(redis.status)) return null;
  await new Promise((resolve) => {
    const timer = setTimeout(done, timeoutMs);
    function done() {
      clearTimeout(timer);
      redis.off('ready', done);
      redis.off('error', done);
      resolve();
    }
    redis.once('ready', done);
    redis.once('error', done);
  });
  return redis.status === 'ready' ? redis : null;
}

function fixtureBundle({ now = Date.now(), reason = 'mindcase_not_configured', error = null }) {
  const theme = themeOfDay(now);
  return {
    version: 1,
    date: utcDate(now),
    generatedAt: now,
    source: 'fixture',
    dataMode: 'fixture',
    fixtureReason: reason,
    error,
    themeId: theme.id,
    theme: { id: theme.id, name: theme.name, brief: theme.brief, tags: theme.tags },
    headline: 'Fixture mode — using the editorial theme rotation.',
    matchedTerm: null,
    evidence: [],
    scannedSignals: 0,
    apiCostUsd: 0,
    jobs: [],
    productQuery: null,
    products: [],
  };
}

async function readCache(date) {
  const key = cacheKey(date);
  const redis = await readyRedis();
  if (redis) {
    try {
      const raw = await redis.get(key);
      if (raw) return JSON.parse(raw);
    } catch {
      // fall through to memory
    }
  }
  const hit = mem.get(key);
  return hit && hit.expiresAt > Date.now() ? hit.value : null;
}

async function writeCache(date, bundle) {
  const key = cacheKey(date);
  const redis = await readyRedis();
  if (redis) {
    try {
      await redis.set(key, JSON.stringify(bundle), 'EX', CACHE_TTL_SECONDS);
      return;
    } catch {
      // fall through to memory
    }
  }
  mem.set(key, { value: bundle, expiresAt: Date.now() + CACHE_TTL_SECONDS * 1000 });
}

function safeHttpUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function displayPrice(row) {
  if (typeof row?.price === 'string' && row.price.trim()) return row.price.trim();
  const value = Number(row?.priceValue);
  if (!Number.isFinite(value)) return null;
  const currency = String(row?.currency || 'USD').toUpperCase();
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

function normalizeProducts(rows = [], query = '') {
  const products = [];
  const seen = new Set();
  for (const row of rows || []) {
    const title = String(row?.title || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    const productUrl = safeHttpUrl(row?.productUrl);
    const imageUrl = safeHttpUrl(row?.image);
    if (!title || !productUrl || !imageUrl) continue;
    const merchant = String(row?.merchant || '').replace(/\s+/g, ' ').trim().slice(0, 80) || null;
    const id = crypto.createHash('sha256').update(`${productUrl}|${merchant || ''}|${title}`).digest('hex').slice(0, 12);
    if (seen.has(id)) continue;
    seen.add(id);
    products.push({
      id,
      title,
      merchant,
      price: displayPrice(row),
      currency: row?.currency || null,
      imageUrl,
      productUrl,
      query,
      sourceApi: 'google/shopping',
      rating: Number.isFinite(Number(row?.rating)) ? Number(row.rating) : null,
      reviewCount: Number.isFinite(Number(row?.reviewCount)) ? Number(row.reviewCount) : null,
    });
    if (products.length >= 6) break;
  }
  return products;
}

function productCacheKey(id) {
  return `runway:mindcase:product:${id}`;
}

async function writeProducts(products = []) {
  const redis = await readyRedis();
  for (const product of products || []) {
    memProducts.set(product.id, { value: product, expiresAt: Date.now() + PRODUCT_TTL_SECONDS * 1000 });
    if (!redis) continue;
    try {
      await redis.set(productCacheKey(product.id), JSON.stringify(product), 'EX', PRODUCT_TTL_SECONDS);
    } catch {
      // memory copy already written
    }
  }
}

async function getProductById(id) {
  if (!/^[a-f0-9]{12}$/.test(String(id || ''))) return null;
  const redis = await readyRedis();
  if (redis) {
    try {
      const raw = await redis.get(productCacheKey(id));
      if (raw) return JSON.parse(raw);
    } catch {
      // fall through to memory
    }
  }
  const hit = memProducts.get(id);
  return hit && hit.expiresAt > Date.now() ? hit.value : null;
}

function idempotencyKey(date, api, now) {
  const slot = Math.floor(new Date(now).getUTCHours() / 6);
  return `runway-daily-${date}-${slot}-${api.replace(/\//g, '-')}`;
}

function evidenceHeadline(pick) {
  const first = pick.evidence?.[0];
  if (!first) return 'Live fashion signals are thin today — using the editorial rotation.';
  const source = first.source === 'x' ? 'X' : 'TikTok';
  return `“${first.term}” is moving on ${source} today.`;
}

function summarizeRun(api, result) {
  return {
    api,
    jobId: result?.job_id || null,
    rows: result?.row_count ?? result?.data?.length ?? 0,
    charged: result?.charged ?? null,
    usdCharged: result?.usd_charged ?? result?.usdCharged ?? null,
  };
}

async function buildLiveBundle(now = Date.now()) {
  const date = utcDate(now);
  const [trendsResult, postsResult] = await Promise.allSettled([
    mindcase.runApi('twitter/trends', { locations: ['Worldwide'], maxResults: 50 }, {
      waitTimeoutSeconds: 12,
      timeoutMs: 20_000,
      idempotencyKey: idempotencyKey(date, 'twitter/trends', now),
    }),
    mindcase.runApi('tiktok/posts', { searchQueries: 'fashion trend outfit', resultsPerPage: 12 }, {
      waitTimeoutSeconds: 45,
      timeoutMs: 60_000,
      idempotencyKey: idempotencyKey(date, 'tiktok/posts', now),
    }),
  ]);

  const errors = [];
  const trendRows = trendsResult.status === 'fulfilled' ? trendsResult.value.data || [] : [];
  const postRows = postsResult.status === 'fulfilled' ? postsResult.value.data || [] : [];
  if (trendsResult.status === 'rejected') errors.push({ api: 'twitter/trends', message: trendsResult.reason.message });
  if (postsResult.status === 'rejected') errors.push({ api: 'tiktok/posts', message: postsResult.reason.message });
  if (!trendRows.length && !postRows.length) {
    throw new Error(errors.map((e) => `${e.api}: ${e.message}`).join('; ') || 'Mindcase returned no usable trend rows');
  }

  const pick = chooseThemeFromSignals({ trendRows, postRows, excludeIds: [FREESTYLE_ID] });
  const fallback = themeOfDay(now);
  const theme = pick.theme || fallback;
  const jobs = [];
  if (trendsResult.status === 'fulfilled') jobs.push(summarizeRun('twitter/trends', trendsResult.value));
  if (postsResult.status === 'fulfilled') jobs.push(summarizeRun('tiktok/posts', postsResult.value));

  const productQuery = productQueryForTheme(theme);
  let products = [];
  try {
    const shopping = await mindcase.runApi('google/shopping', {
      queries: productQuery,
      country: 'us',
      language: 'en',
      maxResults: 6,
    }, {
      waitTimeoutSeconds: 18,
      timeoutMs: 28_000,
      idempotencyKey: idempotencyKey(date, 'google/shopping', now),
    });
    products = normalizeProducts(shopping.data || [], productQuery);
    jobs.push(summarizeRun('google/shopping', shopping));
  } catch (err) {
    errors.push({ api: 'google/shopping', message: err.message });
  }
  const apiCostUsd = jobs.reduce((sum, job) => sum + (Number(job.usdCharged) || 0), 0);

  return {
    version: 1,
    date,
    generatedAt: now,
    source: 'mindcase',
    dataMode: 'live',
    themeId: theme.id,
    theme: { id: theme.id, name: theme.name, brief: theme.brief, tags: theme.tags },
    headline: pick.theme ? evidenceHeadline(pick) : 'Live fashion signals are thin today — using the editorial rotation.',
    matchedTerm: pick.evidence?.[0]?.term || null,
    evidence: pick.evidence || [],
    scannedSignals: pick.scannedSignals || trendRows.length + postRows.length,
    usedEditorialFallback: !pick.theme,
    apiCostUsd: Number(apiCostUsd.toFixed(4)),
    jobs,
    errors,
    productQuery,
    products,
  };
}

function ensureBuild(date, now) {
  if (inflight.has(date)) return inflight.get(date);
  const negativeUntil = negativeMem.get(date) || 0;
  if (negativeUntil > Date.now()) {
    return Promise.resolve(null);
  }
  const promise = buildLiveBundle(now)
    .then(async (bundle) => {
      await writeCache(date, bundle);
      await writeProducts(bundle.products);
      negativeMem.delete(date);
      return bundle;
    })
    .catch((err) => {
      negativeMem.set(date, Date.now() + NEGATIVE_TTL_MS);
      logger.warn('runway mindcase daily bundle failed', { component: 'runway', error: err.message });
      return null;
    })
    .finally(() => inflight.delete(date));
  inflight.set(date, promise);
  return promise;
}

function timeout(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getCachedDailyTrendBundle({ now = Date.now() } = {}) {
  return readCache(utcDate(now));
}

/**
 * Return today's bundle, waiting at most maxWaitMs for a cold live build. The
 * build continues in the background; callers never block a game round on a
 * slow social-data scrape.
 */
async function getDailyTrendBundle({ now = Date.now(), maxWaitMs = 1200 } = {}) {
  const date = utcDate(now);
  const cached = await readCache(date);
  if (cached) return cached;
  if (!mindcase.isConfigured()) return fixtureBundle({ now });

  const build = ensureBuild(date, now);
  if (maxWaitMs <= 0) return fixtureBundle({ now, reason: 'live_refresh_in_progress' });
  const winner = await Promise.race([
    build,
    timeout(maxWaitMs).then(() => 'timeout'),
  ]);
  if (winner && winner !== 'timeout') return winner;
  return fixtureBundle({ now, reason: winner === 'timeout' ? 'live_refresh_in_progress' : 'live_refresh_failed' });
}

/** Start a background refresh without blocking server boot or a request. */
function warmDailyTrendBundle(now = Date.now()) {
  if (!mindcase.isConfigured()) return;
  const date = utcDate(now);
  void readCache(date).then((cached) => {
    if (!cached) void ensureBuild(date, now);
  });
}

function startWarmupLoop() {
  warmDailyTrendBundle();
  const timer = setInterval(() => warmDailyTrendBundle(), 6 * 60 * 60 * 1000);
  timer.unref?.();
  return timer;
}

module.exports = {
  fixtureBundle,
  buildLiveBundle,
  normalizeProducts,
  idempotencyKey,
  getProductById,
  getDailyTrendBundle,
  getCachedDailyTrendBundle,
  warmDailyTrendBundle,
  startWarmupLoop,
  utcDate,
};
