/**
 * Minimal server-side Mindcase client.
 *
 * The key is read only inside the API process. Callers pass strict row caps;
 * higher-level modules are responsible for caching so user traffic cannot fan
 * out into unbounded paid runs.
 */

const crypto = require('crypto');

const DEFAULT_BASE = 'https://api.mindcase.co';
const FINAL_FAILURES = new Set(['failed', 'cancelled', 'rejected_balance']);

class MindcaseError extends Error {
  constructor(message, { code = 'mindcase_error', status = null, retryable = false, details = null } = {}) {
    super(message);
    this.name = 'MindcaseError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
    this.details = details;
  }
}

function apiKey() {
  return process.env.MINDCASE_API_KEY || null;
}

function isConfigured() {
  return Boolean(apiKey());
}

function baseUrl() {
  return (process.env.MINDCASE_API_BASE || DEFAULT_BASE).replace(/\/$/, '');
}

function parseJson(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function errorFromBody(body, fallback) {
  const err = body?.error;
  if (typeof err === 'string') return { message: err, code: 'mindcase_error', retryable: false, details: null };
  return {
    message: err?.message || fallback,
    code: err?.code || 'mindcase_error',
    retryable: err?.retryable === true,
    details: err?.details || null,
  };
}

async function request(path, { method = 'GET', body, timeoutMs = 10_000, idempotencyKey } = {}) {
  const key = apiKey();
  if (!key) {
    throw new MindcaseError('MINDCASE_API_KEY is not configured', { code: 'mindcase_not_configured' });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(`${baseUrl()}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new MindcaseError(`Mindcase request timed out after ${timeoutMs}ms`, {
        code: 'mindcase_timeout',
        retryable: true,
      });
    }
    throw new MindcaseError(`Mindcase request failed: ${err.message}`, {
      code: 'mindcase_network',
      retryable: true,
    });
  } finally {
    clearTimeout(timer);
  }

  const data = parseJson(await res.text().catch(() => ''));
  if (!res.ok) {
    const shaped = errorFromBody(data, `Mindcase HTTP ${res.status}`);
    throw new MindcaseError(shaped.message, {
      code: shaped.code,
      status: res.status,
      retryable: shaped.retryable,
      details: shaped.details,
    });
  }
  return data;
}

function failureMessage(body, fallback) {
  if (typeof body?.error === 'string' && body.error) return body.error;
  return body?.error?.message || fallback;
}

/**
 * Run one catalog API and return the completed job body. `wait=true` is used
 * first; if the server returns a still-running job, poll the results endpoint
 * until the same overall deadline. Rows are capped by the caller's params.
 */
async function runApi(apiId, params, {
  waitTimeoutSeconds = 20,
  timeoutMs = 30_000,
  pollMs = 1500,
  idempotencyKey = crypto.randomUUID(),
} = {}) {
  if (!/^[a-z0-9-]+\/[a-z0-9/-]+$/i.test(apiId)) {
    throw new MindcaseError(`Invalid Mindcase API id: ${apiId}`, { code: 'mindcase_invalid_api_id' });
  }

  const started = Date.now();
  let initial;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const elapsedBefore = Date.now() - started;
      initial = await request(
        `/v1/data/${apiId}/run?wait=true&wait_timeout=${encodeURIComponent(waitTimeoutSeconds)}`,
        {
          method: 'POST',
          body: { params },
          timeoutMs: Math.max(1000, Math.min(timeoutMs - elapsedBefore, waitTimeoutSeconds * 1000 + 5000)),
          idempotencyKey,
        },
      );
      break;
    } catch (err) {
      const elapsed = Date.now() - started;
      if (!err?.retryable || attempt === 4 || elapsed >= timeoutMs) throw err;
      await new Promise((resolve) => setTimeout(resolve, Math.min(500 * (2 ** attempt), 3000)));
    }
  }

  if (!initial?.job_id) {
    throw new MindcaseError(failureMessage(initial, 'Mindcase did not return a job id'), {
      code: initial?.error_code || 'mindcase_no_job',
      retryable: initial?.retryable === true,
    });
  }
  if (initial.status === 'completed') return initial;
  if (FINAL_FAILURES.has(initial.status)) {
    throw new MindcaseError(failureMessage(initial, `Mindcase job ${initial.status}`), {
      code: initial.error_code || `mindcase_${initial.status}`,
      retryable: initial.retryable === true,
    });
  }

  while (Date.now() - started < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, pollMs));
    const job = await request(`/v1/jobs/${encodeURIComponent(initial.job_id)}/results`, {
      timeoutMs: Math.max(1000, timeoutMs - (Date.now() - started)),
    });
    if (job?.status === 'completed') return job;
    if (FINAL_FAILURES.has(job?.status)) {
      throw new MindcaseError(failureMessage(job, `Mindcase job ${job.status}`), {
        code: job.error_code || `mindcase_${job.status}`,
        retryable: job.retryable === true,
      });
    }
  }

  throw new MindcaseError(`Mindcase job ${initial.job_id} did not complete within ${timeoutMs}ms`, {
    code: 'mindcase_job_timeout',
    retryable: true,
  });
}

module.exports = {
  MindcaseError,
  isConfigured,
  request,
  runApi,
};
