/**
 * Clothsy AI try-on provider — additive render provider for the consumer
 * fitting room.
 *
 * Clothsy accepts either public direct HTTPS image URLs or image ids uploaded
 * through POST /images. OnPoint shopper photos normally arrive as data URIs,
 * and catalog imagery is often webp or behind redirects, so this adapter
 * normalises both inputs to JPEG and uploads them. Uploads are free and valid
 * for 24 hours; the try-on itself is created asynchronously and polled.
 *
 * Env:
 *   CLOTHSY_API_KEY          (required — server-only bearer key)
 *   CLOTHSY_API_BASE_URL     (default https://api.clothsyai.fabricvton.com/api/v1)
 *   CLOTHSY_TIMEOUT_MS       (default 75000)
 *   CLOTHSY_POLL_INTERVAL_MS (default 2500)
 *   CLOTHSY_KILL_SWITCH      (truthy disables the provider)
 */

const crypto = require('crypto');
const dns = require('dns');
const net = require('net');
const sharp = require('sharp');
const logger = require('./logger');

const DEFAULT_BASE_URL = 'https://api.clothsyai.fabricvton.com/api/v1';
const DEFAULT_TIMEOUT_MS = 75_000;
const DEFAULT_POLL_INTERVAL_MS = 2_500;
const MAX_SOURCE_BYTES = 10 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503]);

function truthy(value) {
  return /^(1|true|yes|on)$/i.test(String(value || ''));
}

function isConfigured() {
  return Boolean(process.env.CLOTHSY_API_KEY) && !truthy(process.env.CLOTHSY_KILL_SWITCH);
}

function baseUrl() {
  return (process.env.CLOTHSY_API_BASE_URL || DEFAULT_BASE_URL).replace(/\/$/, '');
}

function clothsyError(message, { status = 502, code = 'CLOTHSY_REQUEST_FAILED', context } = {}) {
  const error = new Error(message);
  error.name = 'ClothsyTryOnError';
  error.status = status;
  error.code = code;
  if (context) error.context = context;
  return error;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function retryDelayMs(response, attempt) {
  const retryAfter = Number(response?.headers?.get?.('retry-after'));
  if (Number.isFinite(retryAfter) && retryAfter >= 0) return retryAfter * 1000;
  return Math.min(4_000, 500 * 2 ** attempt);
}

async function responseJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function clothsyRequest(path, {
  method = 'GET',
  body,
  form,
  headers = {},
  retries = 2,
  fetchImpl = fetch,
  sleepImpl = sleep,
} = {}) {
  const key = process.env.CLOTHSY_API_KEY;
  if (!key) {
    throw clothsyError('CLOTHSY_API_KEY is not configured', { status: 500, code: 'CLOTHSY_NOT_CONFIGURED' });
  }

  let lastError = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    let response = null;
    try {
      response = await fetchImpl(`${baseUrl()}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${key}`,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...headers,
        },
        body: form || (body ? JSON.stringify(body) : undefined),
      });
    } catch (error) {
      lastError = clothsyError(`Clothsy network error: ${error.message}`, {
        status: 502,
        code: 'CLOTHSY_NETWORK_ERROR',
      });
      if (attempt < retries) {
        await sleepImpl(Math.min(4_000, 500 * 2 ** attempt));
        continue;
      }
      throw lastError;
    }

    const payload = await responseJson(response);
    if (response.ok) return payload;

    const apiCode = payload?.code || null;
    const detail = payload?.error || payload?.message || `HTTP ${response.status}`;
    lastError = clothsyError(`Clothsy ${method} ${path} failed: ${detail}`, {
      status: response.status,
      code: apiCode || 'CLOTHSY_REQUEST_FAILED',
      context: { providerStatus: response.status, apiCode },
    });

    if (RETRYABLE_STATUSES.has(response.status) && attempt < retries) {
      await sleepImpl(retryDelayMs(response, attempt));
      continue;
    }
    throw lastError;
  }

  throw lastError || clothsyError('Clothsy request failed');
}

function isPrivateIpLiteral(host) {
  const normalized = host.replace(/^\[|\]$/g, '');
  if (net.isIP(normalized) === 4) {
    const [a, b] = normalized.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (net.isIP(normalized) === 6) {
    const lower = normalized.toLowerCase();
    if (lower.startsWith('::ffff:')) {
      const mapped = lower.slice('::ffff:'.length);
      if (net.isIP(mapped) === 4) return isPrivateIpLiteral(mapped);
    }
    return lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:');
  }
  return false;
}

async function assertPubliclyResolvableHost(url, label, lookupImpl) {
  let addresses;
  try {
    addresses = await lookupImpl(url.hostname, { all: true, verbatim: true });
  } catch (error) {
    throw clothsyError(`could not resolve ${label} image host: ${error.message}`, { status: 502, code: 'IMAGE_DOWNLOAD_FAILED' });
  }
  const list = Array.isArray(addresses) ? addresses : [addresses];
  if (!list.length || list.some((entry) => !entry?.address || isPrivateIpLiteral(entry.address))) {
    throw clothsyError(`${label} image URL must resolve to a public address`, { status: 400, code: 'CLOTHSY_BAD_INPUT' });
  }
}

function assertPublicHttpsUrl(value, label) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw clothsyError(`${label} image must be a data URI or HTTPS URL`, { status: 400, code: 'CLOTHSY_BAD_INPUT' });
  }
  if (url.protocol !== 'https:' || url.port) {
    throw clothsyError(`${label} image URL must be HTTPS on the default port`, { status: 400, code: 'CLOTHSY_BAD_INPUT' });
  }
  const host = url.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || isPrivateIpLiteral(host)) {
    throw clothsyError(`${label} image URL must be public`, { status: 400, code: 'CLOTHSY_BAD_INPUT' });
  }
  return url;
}

function parseDataUri(value, label) {
  const match = /^data:(image\/(?:jpeg|jpg|png|webp|heic|heif));base64,(.+)$/is.exec(String(value || ''));
  if (!match) {
    throw clothsyError(`${label} image must be a JPEG, PNG, WebP, or HEIC data URI`, { status: 400, code: 'CLOTHSY_BAD_INPUT' });
  }
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length || buffer.length > MAX_SOURCE_BYTES) {
    throw clothsyError(`${label} image is empty or too large`, { status: 413, code: 'IMAGE_TOO_LARGE' });
  }
  return { buffer, mime: match[1].toLowerCase() };
}

async function fetchImageBuffer(url, label, fetchImpl, lookupImpl = dns.promises.lookup) {
  await assertPubliclyResolvableHost(url, label, lookupImpl);
  let response;
  try {
    response = await fetchImpl(url.toString(), { redirect: 'manual', signal: AbortSignal.timeout(15_000) });
  } catch (error) {
    throw clothsyError(`failed to fetch ${label} image: ${error.message}`, { status: 502, code: 'IMAGE_DOWNLOAD_FAILED' });
  }
  if (!response.ok) {
    throw clothsyError(`failed to fetch ${label} image (${response.status})`, { status: 502, code: 'IMAGE_DOWNLOAD_FAILED' });
  }
  const mime = response.headers?.get?.('content-type')?.split(';')[0]?.toLowerCase() || '';
  if (!/^image\/(jpeg|jpg|png|webp|heic|heif)$/.test(mime)) {
    throw clothsyError(`${label} image must be JPEG, PNG, WebP, or HEIC`, { status: 400, code: 'UNSUPPORTED_IMAGE' });
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length || buffer.length > MAX_SOURCE_BYTES) {
    throw clothsyError(`${label} image is empty or too large`, { status: 413, code: 'IMAGE_TOO_LARGE' });
  }
  return { buffer, mime };
}

async function normalizeToJpeg(buffer, label, mime = '') {
  try {
    let input = buffer;
    if (/^image\/(heic|heif)$/i.test(mime)) {
      const convert = require('heic-convert');
      input = Buffer.from(await convert({ buffer, format: 'JPEG', quality: 0.9 }));
    }
    let output = await sharp(input)
      .rotate()
      .flatten({ background: '#f4f1ec' })
      .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();

    if (output.length > MAX_UPLOAD_BYTES) {
      output = await sharp(input)
        .rotate()
        .flatten({ background: '#f4f1ec' })
        .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 72, mozjpeg: true })
        .toBuffer();
    }
    if (output.length > MAX_UPLOAD_BYTES) {
      throw clothsyError(`${label} image remains larger than 4 MB after resizing`, { status: 413, code: 'IMAGE_TOO_LARGE' });
    }
    return output;
  } catch (error) {
    if (error.name === 'ClothsyTryOnError') throw error;
    throw clothsyError(`could not decode ${label} image`, { status: 400, code: 'UNSUPPORTED_IMAGE' });
  }
}

async function prepareImage(input, label, fetchImpl = fetch, lookupImpl = dns.promises.lookup) {
  if (typeof input !== 'string' || !input) {
    throw clothsyError(`${label} image is required`, { status: 400, code: 'CLOTHSY_BAD_INPUT' });
  }
  const source = input.startsWith('data:image/')
    ? parseDataUri(input, label)
    : await fetchImageBuffer(assertPublicHttpsUrl(input, label), label, fetchImpl, lookupImpl);
  return normalizeToJpeg(source.buffer, label, source.mime);
}

async function uploadImage(buffer, fileName, options = {}) {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: 'image/jpeg' }), fileName);
  const payload = await clothsyRequest('/images', {
    method: 'POST',
    form,
    retries: 2,
    ...options,
  });
  if (!payload?.id || !String(payload.id).startsWith('img_')) {
    throw clothsyError('Clothsy upload response missing image id', { status: 502, code: 'CLOTHSY_BAD_RESPONSE' });
  }
  return payload;
}

function validIdempotencyKey(key) {
  return typeof key === 'string' && /^[A-Za-z0-9_-]{8,128}$/.test(key);
}

function derivedIdempotencyKey(personBuffer, garmentBuffer, title) {
  const hash = crypto.createHash('sha256');
  hash.update(personBuffer);
  hash.update('\0');
  hash.update(garmentBuffer);
  hash.update('\0');
  hash.update(String(title || ''));
  return `op-${hash.digest('hex').slice(0, 64)}`;
}

/**
 * Run one Clothsy try-on and wait for the finished render.
 *
 * @param {object} opts
 * @param {string} opts.personImage data URI or public HTTPS image URL
 * @param {string} opts.garmentImage data URI or public HTTPS image URL
 * @param {string} [opts.title] garment title, truncated to Clothsy's 120-char cap
 * @param {boolean} opts.consent must be exactly true
 * @param {string} [opts.idempotencyKey]
 * @returns {Promise<{renderUrl:string, tryonId:string, latencyMs:number, personImageId:string, garmentImageId:string}>}
 */
async function runClothsyTryOn({
  personImage,
  garmentImage,
  title,
  consent,
  idempotencyKey,
  timeoutMs = Number(process.env.CLOTHSY_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS,
  pollIntervalMs = Number(process.env.CLOTHSY_POLL_INTERVAL_MS) || DEFAULT_POLL_INTERVAL_MS,
  fetchImpl = fetch,
  lookupImpl = dns.promises.lookup,
  sleepImpl = sleep,
} = {}) {
  const startedAt = Date.now();
  if (!isConfigured()) {
    throw clothsyError('Clothsy is not configured', { status: 500, code: 'CLOTHSY_NOT_CONFIGURED' });
  }
  if (consent !== true) {
    throw clothsyError('Clothsy requires explicit adult-photo consent', { status: 403, code: 'CONSENT_REQUIRED' });
  }

  if (idempotencyKey && !validIdempotencyKey(idempotencyKey)) {
    throw clothsyError('Clothsy idempotency key must be 8–128 letters, digits, underscores, or hyphens', { status: 400, code: 'MISSING_IDEMPOTENCY_KEY' });
  }

  const [personBuffer, garmentBuffer] = await Promise.all([
    prepareImage(personImage, 'person', fetchImpl, lookupImpl),
    prepareImage(garmentImage, 'garment', fetchImpl, lookupImpl),
  ]);

  const [personUpload, garmentUpload] = await Promise.all([
    uploadImage(personBuffer, 'person.jpg', { fetchImpl, sleepImpl }),
    uploadImage(garmentBuffer, 'garment.jpg', { fetchImpl, sleepImpl }),
  ]);

  const key = idempotencyKey || derivedIdempotencyKey(personBuffer, garmentBuffer, title);
  const created = await clothsyRequest('/tryons', {
    method: 'POST',
    headers: { 'Idempotency-Key': key },
    body: {
      personImageId: personUpload.id,
      garmentImageId: garmentUpload.id,
      ...(title ? { title: String(title).slice(0, 120) } : {}),
      consent: true,
    },
    retries: 2,
    fetchImpl,
    sleepImpl,
  });

  const tryonId = created?.id;
  if (!tryonId) {
    throw clothsyError('Clothsy create response missing try-on id', { status: 502, code: 'CLOTHSY_BAD_RESPONSE' });
  }

  while (Date.now() - startedAt < timeoutMs) {
    const current = await clothsyRequest(`/tryons/${encodeURIComponent(tryonId)}`, {
      method: 'GET',
      retries: 1,
      fetchImpl,
      sleepImpl,
    });

    if (current?.status === 'success' && current.resultUrl) {
      return {
        renderUrl: current.resultUrl,
        tryonId,
        latencyMs: Date.now() - startedAt,
        personImageId: personUpload.id,
        garmentImageId: garmentUpload.id,
      };
    }
    if (current?.status === 'failed') {
      throw clothsyError(current.message || 'Clothsy try-on failed', {
        status: 422,
        code: 'CLOTHSY_TRYON_FAILED',
        context: { tryonId },
      });
    }

    await sleepImpl(pollIntervalMs);
  }

  throw clothsyError('Clothsy try-on timed out', {
    status: 504,
    code: 'CLOTHSY_TIMEOUT',
    context: { tryonId },
  });
}

async function tryOn(args) {
  const result = await runClothsyTryOn(args);
  logger.info('Clothsy try-on render complete', {
    component: 'clothsy-tryon',
    tryonId: result.tryonId,
    latencyMs: result.latencyMs,
  });
  return result;
}

module.exports = {
  isConfigured,
  runClothsyTryOn,
  tryOn,
};
module.exports.__test = {
  assertPublicHttpsUrl,
  assertPubliclyResolvableHost,
  derivedIdempotencyKey,
  normalizeToJpeg,
  parseDataUri,
  prepareImage,
  uploadImage,
  validIdempotencyKey,
};
