import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const router = require('./ai-virtual-tryon');
const geminiTryon = require('../lib/gemini-tryon');
const sandbase = require('../lib/sandbase');

const VALID_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function clothsyJson(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: async () => payload,
  };
}

describe('ai-virtual-tryon contract', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    process.env = originalEnv;
  });

  it('strictly parses JSON body-analysis responses', () => {
    const result = router.__test.parseBodyAnalysisResponse(
      JSON.stringify({
        currentLook: ['navy tee with a relaxed fit'],
        bodyType: 'athletic',
        measurements: {
          shoulders: 'large',
          chest: 'medium',
          waist: 'medium',
          hips: 'small',
        },
        fitRecommendations: ['Use structured shoulders to keep balance.'],
        styleRecommendations: ['Choose warmer contrast near the face.'],
        personalization: ['The navy top works with the current palette.'],
        score: 8.4,
        confidence: 0.72,
      }),
    );

    expect(result).toMatchObject({
      bodyType: 'athletic',
      measurements: {
        shoulders: 'large',
        chest: 'medium',
        waist: 'medium',
        hips: 'small',
      },
      fitRecommendations: ['Use structured shoulders to keep balance.'],
      score: 8,
      confidence: 0.72,
    });
  });

  it('falls back when the model response is malformed', () => {
    const result = router.__test.parseBodyAnalysisResponse(`
CURRENT LOOK:
- navy tee with a relaxed fit and light denim
BODY ANALYSIS:
Body Type: athletic
Shoulders: large
Chest: medium
Waist: medium
Hips: small
FIT RECOMMENDATIONS:
- Keep the shoulder seam clean for better proportion
STYLE RECOMMENDATIONS:
- Add a structured outer layer for sharper lines
PERSONALIZATION:
- The current blue palette is wearable and cohesive
`);

    expect(result.bodyType).toBe('athletic');
    expect(result.measurements.shoulders).toBe('large');
    expect(result.fitRecommendations[0]).toContain('shoulder');
    expect(result.styleRecommendations[0]).toContain('structured');
  });

  it('falls back to Venice image generation when Replicate is unavailable', async () => {
    process.env.REPLICATE_API_TOKEN = 'replicate-test-token';
    process.env.VENICE_API_KEY = 'venice-test-token';

    global.fetch
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        json: async () => ({ error: 'unavailable' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ images: ['base64-webp-image'] }),
      });

    const result = await router.__test.buildGeneratedOutfitImageResponse({
      provider: 'auto',
      data: {
        photoData: 'data:image/jpeg;base64,person',
        items: [
          {
            name: 'Home kit',
            description: 'red football shirt',
            imageUrl: 'https://cdn.example.com/kit.webp',
          },
        ],
      },
    });

    expect(result).toMatchObject({
      generatedImage: 'base64-webp-image',
      provider: 'venice-image',
      imageConditioned: false,
      fallbackReason: 'replicate_unavailable',
      errorClass: 'Error',
    });
    expect(result.latencyMs).toEqual(expect.any(Number));
  });

  it('returns Replicate URL output as an image-conditioned try-on', async () => {
    process.env.REPLICATE_API_TOKEN = 'replicate-test-token';

    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        status: 'succeeded',
        output: 'https://replicate.delivery/result.webp',
      }),
    });

    const result = await router.__test.buildGeneratedOutfitImageResponse({
      provider: 'auto',
      data: {
        photoData: 'data:image/jpeg;base64,person',
        items: [
          {
            name: 'Away kit',
            description: 'white football shirt',
            imageUrl: 'https://cdn.example.com/away-kit.webp',
          },
        ],
      },
    });

    expect(result).toMatchObject({
      generatedImage: 'https://replicate.delivery/result.webp',
      provider: 'replicate-idm-vton',
      imageConditioned: true,
      fallbackReason: null,
      errorClass: null,
    });
    expect(result.latencyMs).toEqual(expect.any(Number));
  });

  it('uses YouCam Apparel VTO first when configured (paid tier)', async () => {
    process.env.YOUCAM_API_KEY = 'youcam-test-key';

    global.fetch
      // 1. File API init for the person photo (data URI upload path)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          status: 200,
          data: {
            files: [
              {
                file_id: 'src-file-id',
                requests: [{ method: 'PUT', url: 'https://s3.example.com/upload-src' }],
              },
            ],
          },
        }),
      })
      // 2. Presigned PUT of the person photo bytes
      .mockResolvedValueOnce({ ok: true })
      // 3. cloth-v4 task creation (garment passed through as public URL)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ status: 200, data: { task_id: 'youcam-task-123' } }),
      })
      // 4. Task poll → success with render URL
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          status: 200,
          data: {
            task_status: 'success',
            results: { url: 'https://youcam.example.com/render.jpg' },
          },
        }),
      });

    const result = await router.__test.buildGeneratedOutfitImageResponse({
      provider: 'auto',
      data: {
        photoData: 'data:image/jpeg;base64,person',
        items: [
          {
            name: 'Ankara set',
            description: 'ankara print two-piece',
            imageUrl: 'https://cdn.example.com/ankara.webp',
          },
        ],
      },
    });

    expect(result).toMatchObject({
      generatedImage: 'https://youcam.example.com/render.jpg',
      provider: 'youcam-cloth-v4',
      imageConditioned: true,
      fallbackReason: null,
      errorClass: null,
      youcamTaskId: 'youcam-task-123',
    });
    expect(result.latencyMs).toEqual(expect.any(Number));
  });

  it('falls back to Replicate when YouCam rejects the API key', async () => {
    process.env.YOUCAM_API_KEY = 'youcam-bad-key';
    process.env.REPLICATE_API_TOKEN = 'replicate-test-token';

    global.fetch
      // YouCam File API init → 401 invalid key
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ status: 401, error: 'Invalid API key', error_code: 'InvalidAccessToken' }),
      })
      // Replicate prediction succeeds
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          status: 'succeeded',
          output: 'https://replicate.delivery/result.webp',
        }),
      });

    const result = await router.__test.buildGeneratedOutfitImageResponse({
      provider: 'auto',
      data: {
        photoData: 'data:image/jpeg;base64,person',
        items: [
          {
            name: 'Home kit',
            description: 'red football shirt',
            imageUrl: 'https://cdn.example.com/kit.webp',
          },
        ],
      },
    });

    expect(result).toMatchObject({
      generatedImage: 'https://replicate.delivery/result.webp',
      provider: 'replicate-idm-vton',
      imageConditioned: true,
      fallbackReason: 'youcam_unavailable',
    });
  });

  it('uses the Gemini image stage when YouCam and Replicate are unavailable', async () => {
    process.env.GEMINI_API_KEY = 'gemini-test-key';

    geminiTryon.__test.setClient({
      models: {
        generateContent: vi.fn().mockResolvedValue({
          candidates: [
            { content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'Z2VtLXJlbmRlcg==' } }] } },
          ],
        }),
      },
    });

    // Garment image fetch (person is a data URI)
    global.fetch.mockResolvedValueOnce({
      ok: true,
      headers: { get: () => 'image/webp' },
      arrayBuffer: async () => Buffer.from('garment-bytes'),
    });

    try {
      const result = await router.__test.buildGeneratedOutfitImageResponse({
        provider: 'auto',
        data: {
          photoData: 'data:image/jpeg;base64,person',
          items: [
            {
              name: 'Home kit',
              description: 'red football shirt',
              imageUrl: 'https://cdn.example.com/kit.webp',
            },
          ],
        },
      });

      expect(result).toMatchObject({
        generatedImage: 'data:image/png;base64,Z2VtLXJlbmRlcg==',
        provider: 'gemini-image',
        imageConditioned: true,
        fallbackReason: 'replicate_not_configured',
        errorClass: null,
      });
    } finally {
      geminiTryon.__test.reset();
    }
  });

  it('falls through to Venice when the Gemini stage throws', async () => {
    process.env.GEMINI_API_KEY = 'gemini-test-key';
    process.env.VENICE_API_KEY = 'venice-test-token';

    geminiTryon.__test.setClient({
      models: {
        generateContent: vi.fn().mockRejectedValue(new Error('gemini rate limited')),
      },
    });

    global.fetch
      // Garment image fetch for the Gemini stage
      .mockResolvedValueOnce({
        ok: true,
        headers: { get: () => 'image/webp' },
        arrayBuffer: async () => Buffer.from('garment-bytes'),
      })
      // Venice text-to-image fallback
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ images: ['base64-webp-image'] }),
      });

    try {
      const result = await router.__test.buildGeneratedOutfitImageResponse({
        provider: 'auto',
        data: {
          photoData: 'data:image/jpeg;base64,person',
          items: [
            {
              name: 'Home kit',
              description: 'red football shirt',
              imageUrl: 'https://cdn.example.com/kit.webp',
            },
          ],
        },
      });

      expect(result).toMatchObject({
        generatedImage: 'base64-webp-image',
        provider: 'venice-image',
        imageConditioned: false,
        fallbackReason: 'gemini_unavailable',
      });
    } finally {
      geminiTryon.__test.reset();
    }
  });

  it('includes provider configuration and consent in the free render cache key', () => {
    const data = {
      photoData: VALID_PNG,
      tryOnConsent: true,
      items: [{ name: 'Linen shirt', imageUrl: VALID_PNG }],
    };
    delete process.env.CLOTHSY_API_KEY;
    const withoutClothsy = router.__test.freeRenderCacheKey(data);
    process.env.CLOTHSY_API_KEY = 'clothsy-test-key';
    const withClothsy = router.__test.freeRenderCacheKey(data);
    const withoutConsent = router.__test.freeRenderCacheKey({ ...data, tryOnConsent: false });

    expect(withClothsy).not.toBe(withoutClothsy);
    expect(withoutConsent).not.toBe(withClothsy);
  });

  it('uses Clothsy for the free tier when configured and consent is explicit', async () => {
    process.env.CLOTHSY_API_KEY = 'clothsy-test-key';

    global.fetch
      .mockResolvedValueOnce(clothsyJson({ id: 'img_person' }, 201))
      .mockResolvedValueOnce(clothsyJson({ id: 'img_garment' }, 201))
      .mockResolvedValueOnce(clothsyJson({ id: 'tryon-free-1', status: 'pending' }, 202))
      .mockResolvedValueOnce(clothsyJson({ id: 'tryon-free-1', status: 'success', resultUrl: 'https://clothsy.example/render.jpg' }));

    const result = await router.__test.buildGeneratedOutfitImageResponse({
      provider: 'auto',
      tier: 'free',
      data: {
        photoData: VALID_PNG,
        tryOnConsent: true,
        items: [
          {
            name: 'Linen shirt',
            description: 'stone linen shirt',
            imageUrl: VALID_PNG,
          },
        ],
      },
    });

    expect(result).toMatchObject({
      generatedImage: 'https://clothsy.example/render.jpg',
      provider: 'clothsy-ai',
      imageConditioned: true,
      fallbackReason: null,
      errorClass: null,
      clothsyTryonId: 'tryon-free-1',
    });
    expect(global.fetch).toHaveBeenCalledTimes(4);
    expect(JSON.parse(global.fetch.mock.calls[2][1].body)).toMatchObject({
      personImageId: 'img_person',
      garmentImageId: 'img_garment',
      title: 'Linen shirt',
      consent: true,
    });
  });

  it('keeps a completed Clothsy image when optional styling is unavailable', async () => {
    process.env.CLOTHSY_API_KEY = 'clothsy-test-key';
    vi.spyOn(sandbase, 'client').mockReturnValue(null);
    vi.spyOn(router.engine.clothsyTryon, 'tryOn').mockResolvedValue({
      renderUrl: 'https://clothsy.example/result.jpg',
      tryonId: 'done',
    });

    const result = await router.__test.buildGeneratedOutfitImageResponse({
      provider: 'sandbase',
      tier: 'free',
      data: {
        personDescription: 'Adult sample',
        photoData: VALID_PNG,
        tryOnConsent: true,
        items: [{ name: 'Shirt', imageUrl: VALID_PNG }],
      },
    });

    expect(result).toMatchObject({
      provider: 'clothsy-ai',
      generatedImage: 'https://clothsy.example/result.jpg',
      clothsyTryonId: 'done',
      fallbackReason: null,
    });
    expect(result.stylingTips[0]).toMatch(/Compare the rendered garment/);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('does not send the photo to Clothsy without explicit consent and preserves the Venice path', async () => {
    process.env.CLOTHSY_API_KEY = 'clothsy-test-key';
    process.env.VENICE_API_KEY = 'venice-test-token';

    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ images: ['base64-webp-image'] }),
    });

    const result = await router.__test.buildGeneratedOutfitImageResponse({
      provider: 'auto',
      tier: 'free',
      data: {
        photoData: VALID_PNG,
        items: [
          {
            name: 'Linen shirt',
            description: 'stone linen shirt',
            imageUrl: VALID_PNG,
          },
        ],
      },
    });

    expect(result).toMatchObject({
      generatedImage: 'base64-webp-image',
      provider: 'venice-image',
      imageConditioned: false,
      fallbackReason: 'clothsy_consent_required',
    });
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch.mock.calls[0][0]).toBe('https://api.venice.ai/api/v1/image/generate');
  });

  it('falls back to Venice when Clothsy rejects the garment', async () => {
    process.env.CLOTHSY_API_KEY = 'clothsy-test-key';
    process.env.VENICE_API_KEY = 'venice-test-token';

    global.fetch
      .mockResolvedValueOnce(clothsyJson({ id: 'img_person' }, 201))
      .mockResolvedValueOnce(clothsyJson({ id: 'img_garment' }, 201))
      .mockResolvedValueOnce(clothsyJson({ error: 'garment unavailable', code: 'GARMENT_REJECTED' }, 422))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ images: ['base64-webp-image'] }),
      });

    const result = await router.__test.buildGeneratedOutfitImageResponse({
      provider: 'auto',
      tier: 'free',
      data: {
        photoData: VALID_PNG,
        tryOnConsent: true,
        items: [
          {
            name: 'Unsupported garment',
            description: 'not try-on compatible',
            imageUrl: VALID_PNG,
          },
        ],
      },
    });

    expect(result).toMatchObject({
      generatedImage: 'base64-webp-image',
      provider: 'venice-image',
      imageConditioned: false,
      fallbackReason: 'clothsy_unavailable',
      errorClass: 'ClothsyTryOnError',
    });
  });

  it('does not let Clothsy displace the existing paid provider chain', async () => {
    process.env.CLOTHSY_API_KEY = 'clothsy-test-key';
    process.env.VENICE_API_KEY = 'venice-test-token';

    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ images: ['base64-webp-image'] }),
    });

    const result = await router.__test.buildGeneratedOutfitImageResponse({
      provider: 'auto',
      tier: 'paid',
      data: {
        photoData: VALID_PNG,
        tryOnConsent: true,
        items: [
          {
            name: 'Linen shirt',
            description: 'stone linen shirt',
            imageUrl: VALID_PNG,
          },
        ],
      },
    });

    expect(result).toMatchObject({
      provider: 'venice-image',
      fallbackReason: 'replicate_not_configured',
    });
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch.mock.calls[0][0]).toBe('https://api.venice.ai/api/v1/image/generate');
  });
});
