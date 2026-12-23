import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const mindcase = require('./mindcase');

const savedKey = process.env.MINDCASE_API_KEY;
const savedBase = process.env.MINDCASE_API_BASE;
const originalFetch = global.fetch;

function jsonResponse(body, { status = 200, headers = {} } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers,
    text: async () => JSON.stringify(body),
  };
}

beforeEach(() => {
  process.env.MINDCASE_API_KEY = 'mk_test';
  delete process.env.MINDCASE_API_BASE;
});

afterEach(() => {
  global.fetch = originalFetch;
  vi.restoreAllMocks();
  if (savedKey === undefined) delete process.env.MINDCASE_API_KEY;
  else process.env.MINDCASE_API_KEY = savedKey;
  if (savedBase === undefined) delete process.env.MINDCASE_API_BASE;
  else process.env.MINDCASE_API_BASE = savedBase;
});

describe('mindcase client', () => {
  it('posts a run with bearer auth, params and the idempotency key', async () => {
    global.fetch = vi.fn(async () => jsonResponse({ job_id: 'job1', status: 'completed', data: [] }));
    const out = await mindcase.runApi('google/shopping', { queries: 'baby tee' }, { idempotencyKey: 'runway-test-key' });
    expect(out.job_id).toBe('job1');
    const [url, init] = global.fetch.mock.calls[0];
    expect(url).toBe('https://api.mindcase.co/v1/data/google/shopping/run?wait=true&wait_timeout=20');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer mk_test');
    expect(init.headers['Idempotency-Key']).toBe('runway-test-key');
    expect(JSON.parse(init.body)).toEqual({ params: { queries: 'baby tee' } });
  });

  it('retries a dropped run request with the same idempotency key', async () => {
    let calls = 0;
    global.fetch = vi.fn(async () => {
      calls++;
      if (calls === 1) throw new Error('socket reset');
      return jsonResponse({ job_id: 'job-retry', status: 'completed', data: [] });
    });
    const out = await mindcase.runApi('twitter/trends', { maxResults: 50 }, { idempotencyKey: 'same-key', timeoutMs: 5000 });
    expect(out.job_id).toBe('job-retry');
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(global.fetch.mock.calls[0][1].headers['Idempotency-Key']).toBe('same-key');
    expect(global.fetch.mock.calls[1][1].headers['Idempotency-Key']).toBe('same-key');
  });

  it('polls the results endpoint when the wait response is still running', async () => {
    const responses = [
      { job_id: 'job2', status: 'running' },
      { job_id: 'job2', status: 'completed', row_count: 2, data: [{ a: 1 }, { a: 2 }] },
    ];
    global.fetch = vi.fn(async () => jsonResponse(responses.shift()));
    const out = await mindcase.runApi('twitter/trends', { maxResults: 50 }, { pollMs: 1, timeoutMs: 1000 });
    expect(out.row_count).toBe(2);
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(global.fetch.mock.calls[1][0]).toBe('https://api.mindcase.co/v1/jobs/job2/results');
  });

  it('fails closed for a terminal job status without charging ahead silently', async () => {
    global.fetch = vi.fn(async () => jsonResponse({ job_id: 'job3', status: 'failed', error: 'scrape failed', error_code: 'upstream_failed', retryable: true }));
    await expect(mindcase.runApi('tiktok/posts', {}, { pollMs: 1 })).rejects.toMatchObject({
      code: 'upstream_failed',
      retryable: true,
    });
  });

  it('surfaces nested API errors from non-2xx responses', async () => {
    global.fetch = vi.fn(async () => jsonResponse({ error: { message: 'insufficient balance', code: 'insufficient_balance' } }, { status: 402 }));
    await expect(mindcase.request('/v1/jobs')).rejects.toMatchObject({
      message: 'insufficient balance',
      code: 'insufficient_balance',
      status: 402,
    });
  });

  it('rejects malformed API ids before sending a request', async () => {
    global.fetch = vi.fn();
    await expect(mindcase.runApi('../bad', {})).rejects.toMatchObject({ code: 'mindcase_invalid_api_id' });
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
