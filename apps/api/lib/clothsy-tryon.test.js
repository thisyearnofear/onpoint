import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
const clothsy = require('./clothsy-tryon');

const ENV_KEYS = [
  'CLOTHSY_API_KEY',
  'CLOTHSY_API_BASE_URL',
  'CLOTHSY_TIMEOUT_MS',
  'CLOTHSY_POLL_INTERVAL_MS',
  'CLOTHSY_KILL_SWITCH',
];

function jsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: async () => payload,
  };
}

async function imageDataUrl(color) {
  const buf = await sharp({
    create: { width: 24, height: 32, channels: 3, background: color },
  }).jpeg().toBuffer();
  return `data:image/jpeg;base64,${buf.toString('base64')}`;
}

async function imageBuffer(color) {
  return sharp({
    create: { width: 24, height: 32, channels: 3, background: color },
  }).jpeg().toBuffer();
}

describe('clothsy-tryon', () => {
  const originalEnv = { ...process.env };
  let person;
  let garment;

  beforeEach(async () => {
    process.env = { ...originalEnv };
    ENV_KEYS.forEach((key) => delete process.env[key]);
    process.env.CLOTHSY_API_KEY = 'clothsy-test-key';
    person = person || await imageDataUrl('#336699');
    garment = garment || await imageDataUrl('#993366');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = originalEnv;
  });

  it('requires explicit consent before any network call', async () => {
    const fetchImpl = vi.fn();
    await expect(clothsy.runClothsyTryOn({
      personImage: person,
      garmentImage: garment,
      consent: false,
      fetchImpl,
      sleepImpl: async () => {},
    })).rejects.toMatchObject({ code: 'CONSENT_REQUIRED', status: 403 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('uploads normalized inputs, creates an idempotent try-on, polls, and returns the render', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ id: 'img_person' }, 201))
      .mockResolvedValueOnce(jsonResponse({ id: 'img_garment' }, 201))
      .mockResolvedValueOnce(jsonResponse({ id: 'tryon-1', status: 'pending', pollUrl: '/api/v1/tryons/tryon-1' }, 202))
      .mockResolvedValueOnce(jsonResponse({ id: 'tryon-1', status: 'pending', resultUrl: null }))
      .mockResolvedValueOnce(jsonResponse({ id: 'tryon-1', status: 'success', resultUrl: 'https://clothsy.example/render.jpg' }));

    const result = await clothsy.runClothsyTryOn({
      personImage: person,
      garmentImage: garment,
      title: 'A linen shirt with a very long title that should be preserved within the API limit',
      consent: true,
      idempotencyKey: 'tryon-test-key-1',
      fetchImpl,
      sleepImpl: async () => {},
    });

    expect(result).toMatchObject({
      renderUrl: 'https://clothsy.example/render.jpg',
      tryonId: 'tryon-1',
      personImageId: 'img_person',
      garmentImageId: 'img_garment',
    });
    expect(result.latencyMs).toEqual(expect.any(Number));
    expect(fetchImpl).toHaveBeenCalledTimes(5);

    const personUpload = fetchImpl.mock.calls[0];
    expect(personUpload[0]).toBe('https://api.clothsyai.fabricvton.com/api/v1/images');
    expect(personUpload[1].method).toBe('POST');
    expect(personUpload[1].headers.Authorization).toBe('Bearer clothsy-test-key');
    expect(personUpload[1].body).toBeInstanceOf(FormData);
    expect(personUpload[1].body.get('file')).toBeInstanceOf(Blob);
    expect(personUpload[1].body.get('file').type).toBe('image/jpeg');

    const createCall = fetchImpl.mock.calls[2];
    expect(createCall[0]).toBe('https://api.clothsyai.fabricvton.com/api/v1/tryons');
    expect(createCall[1].method).toBe('POST');
    expect(createCall[1].headers['Idempotency-Key']).toBe('tryon-test-key-1');
    expect(createCall[1].headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(createCall[1].body)).toEqual({
      personImageId: 'img_person',
      garmentImageId: 'img_garment',
      title: 'A linen shirt with a very long title that should be preserved within the API limit',
      consent: true,
    });

    expect(fetchImpl.mock.calls[3][0]).toBe('https://api.clothsyai.fabricvton.com/api/v1/tryons/tryon-1');
    expect(fetchImpl.mock.calls[4][0]).toBe('https://api.clothsyai.fabricvton.com/api/v1/tryons/tryon-1');
  });

  it('retries a retryable create failure with the same idempotency key', async () => {
    const seenKeys = [];
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ id: 'img_person' }, 201))
      .mockResolvedValueOnce(jsonResponse({ id: 'img_garment' }, 201))
      .mockImplementationOnce(async (url, init) => {
        seenKeys.push(init.headers['Idempotency-Key']);
        return jsonResponse({ error: 'unavailable', code: 'UNAVAILABLE' }, 503);
      })
      .mockImplementationOnce(async (url, init) => {
        seenKeys.push(init.headers['Idempotency-Key']);
        return jsonResponse({ id: 'tryon-2', status: 'pending' }, 202);
      })
      .mockResolvedValueOnce(jsonResponse({ id: 'tryon-2', status: 'success', resultUrl: 'https://clothsy.example/render.jpg' }));

    const result = await clothsy.runClothsyTryOn({
      personImage: person,
      garmentImage: garment,
      consent: true,
      idempotencyKey: 'same-key-for-retry',
      fetchImpl,
      sleepImpl: async () => {},
    });

    expect(result.tryonId).toBe('tryon-2');
    expect(seenKeys).toEqual(['same-key-for-retry', 'same-key-for-retry']);
  });

  it('does not retry permanent image rejection', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ id: 'img_person' }, 201))
      .mockResolvedValueOnce(jsonResponse({ id: 'img_garment' }, 201))
      .mockResolvedValueOnce(jsonResponse({ error: 'This item is not available for virtual try-on.', code: 'GARMENT_REJECTED' }, 422));

    await expect(clothsy.runClothsyTryOn({
      personImage: person,
      garmentImage: garment,
      consent: true,
      idempotencyKey: 'permanent-failure',
      fetchImpl,
      sleepImpl: async () => {},
    })).rejects.toMatchObject({ code: 'GARMENT_REJECTED', status: 422 });

    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('treats a polled failed status as provider failure', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ id: 'img_person' }, 201))
      .mockResolvedValueOnce(jsonResponse({ id: 'img_garment' }, 201))
      .mockResolvedValueOnce(jsonResponse({ id: 'tryon-3', status: 'pending' }, 202))
      .mockResolvedValueOnce(jsonResponse({ id: 'tryon-3', status: 'failed', resultUrl: null, message: 'safety check failed' }));

    await expect(clothsy.runClothsyTryOn({
      personImage: person,
      garmentImage: garment,
      consent: true,
      idempotencyKey: 'polled-failure',
      fetchImpl,
      sleepImpl: async () => {},
    })).rejects.toMatchObject({ code: 'CLOTHSY_TRYON_FAILED', status: 422 });
  });

  it('fetches and normalizes a public HTTPS garment URL before upload', async () => {
    const garmentBytes = await imageBuffer('#225522');
    const lookupImpl = vi.fn(async () => [{ address: '93.184.216.34', family: 4 }]);
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => 'image/jpeg' },
        arrayBuffer: async () => garmentBytes.buffer.slice(garmentBytes.byteOffset, garmentBytes.byteOffset + garmentBytes.byteLength),
      })
      .mockResolvedValueOnce(jsonResponse({ id: 'img_person' }, 201))
      .mockResolvedValueOnce(jsonResponse({ id: 'img_garment' }, 201))
      .mockResolvedValueOnce(jsonResponse({ id: 'tryon-4', status: 'pending' }, 202))
      .mockResolvedValueOnce(jsonResponse({ id: 'tryon-4', status: 'success', resultUrl: 'https://clothsy.example/render.jpg' }));

    const result = await clothsy.runClothsyTryOn({
      personImage: person,
      garmentImage: 'https://cdn.example.com/garment.webp',
      consent: true,
      idempotencyKey: 'url-garment-key',
      fetchImpl,
      lookupImpl,
      sleepImpl: async () => {},
    });

    expect(result.tryonId).toBe('tryon-4');
    expect(lookupImpl).toHaveBeenCalledWith('cdn.example.com', { all: true, verbatim: true });
    expect(fetchImpl.mock.calls[0][0]).toBe('https://cdn.example.com/garment.webp');
    expect(fetchImpl.mock.calls[0][1].redirect).toBe('manual');
    expect(fetchImpl.mock.calls[1][0]).toContain('/images');
  });

  it('rejects a public-looking URL whose host resolves privately before fetching', async () => {
    const fetchImpl = vi.fn();
    await expect(clothsy.runClothsyTryOn({
      personImage: person,
      garmentImage: 'https://cdn.example.com/garment.jpg',
      consent: true,
      lookupImpl: async () => [{ address: '192.168.1.10', family: 4 }],
      fetchImpl,
      sleepImpl: async () => {},
    })).rejects.toMatchObject({ code: 'CLOTHSY_BAD_INPUT', status: 400 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('rejects non-public or non-default-port image URLs', () => {
    expect(() => clothsy.__test.assertPublicHttpsUrl('http://cdn.example.com/a.jpg', 'garment')).toThrow();
    expect(() => clothsy.__test.assertPublicHttpsUrl('https://cdn.example.com:8443/a.jpg', 'garment')).toThrow();
    expect(() => clothsy.__test.assertPublicHttpsUrl('https://localhost/a.jpg', 'garment')).toThrow();
    expect(() => clothsy.__test.assertPublicHttpsUrl('https://192.168.1.10/a.jpg', 'garment')).toThrow();
    expect(() => clothsy.__test.assertPublicHttpsUrl('https://[::1]/a.jpg', 'garment')).toThrow();
  });

  it('normalizes inputs to JPEG under the Clothsy upload cap', async () => {
    const raw = await imageBuffer('#111111');
    const out = await clothsy.__test.normalizeToJpeg(raw, 'person');
    expect(out.length).toBeLessThan(4 * 1024 * 1024);
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe('jpeg');
  });

  it('flattens transparent PNG inputs onto a light background before JPEG upload', async () => {
    const transparentPng = await sharp({
      create: { width: 24, height: 32, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    }).png().toBuffer();
    const out = await clothsy.__test.normalizeToJpeg(transparentPng, 'person', 'image/png');
    const stats = await sharp(out).stats();
    expect(stats.channels[0].mean).toBeGreaterThan(200);
    expect(stats.channels[1].mean).toBeGreaterThan(200);
    expect(stats.channels[2].mean).toBeGreaterThan(200);
  });

  it('derives a stable idempotency key from normalized inputs and title', async () => {
    const personBuffer = await imageBuffer('#111111');
    const garmentBuffer = await imageBuffer('#222222');
    const otherGarment = await imageBuffer('#333333');
    const key = clothsy.__test.derivedIdempotencyKey(personBuffer, garmentBuffer, 'Linen shirt');
    expect(key).toMatch(/^op-[a-f0-9]{64}$/);
    expect(clothsy.__test.derivedIdempotencyKey(personBuffer, garmentBuffer, 'Linen shirt')).toBe(key);
    expect(clothsy.__test.derivedIdempotencyKey(personBuffer, garmentBuffer, 'Other shirt')).not.toBe(key);
    expect(clothsy.__test.derivedIdempotencyKey(personBuffer, otherGarment, 'Linen shirt')).not.toBe(key);
  });
});
