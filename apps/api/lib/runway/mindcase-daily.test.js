import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const mindcase = require('../mindcase');
const daily = require('./mindcase-daily');

const origRunApi = mindcase.runApi;
const savedKey = process.env.MINDCASE_API_KEY;
const savedRedisUrl = process.env.REDIS_URL;

beforeEach(() => {
  delete process.env.REDIS_URL;
});

afterEach(() => {
  mindcase.runApi = origRunApi;
  if (savedKey === undefined) delete process.env.MINDCASE_API_KEY;
  else process.env.MINDCASE_API_KEY = savedKey;
  if (savedRedisUrl === undefined) delete process.env.REDIS_URL;
  else process.env.REDIS_URL = savedRedisUrl;
});

describe('runway mindcase daily bundle', () => {
  it('labels the no-key path as fixture data on the editorial rotation', async () => {
    delete process.env.MINDCASE_API_KEY;
    const bundle = await daily.getDailyTrendBundle({ now: Date.UTC(2026, 0, 3), maxWaitMs: 0 });
    expect(bundle.source).toBe('fixture');
    expect(bundle.dataMode).toBe('fixture');
    expect(bundle.fixtureReason).toBe('mindcase_not_configured');
    expect(bundle.theme.id).toBeTruthy();
    expect(bundle.headline).toContain('Fixture mode');
  });

  it('builds a live bundle from fixed-row X and TikTok pulls', async () => {
    const calls = [];
    const optionsByApi = {};
    mindcase.runApi = async (api, params, opts) => {
      calls.push([api, params]);
      optionsByApi[api] = opts;
      if (api === 'twitter/trends') {
        return {
          job_id: 'job-trends',
          status: 'completed',
          row_count: 1,
          charged: true,
          usd_charged: 0.001,
          data: [{ rank: 1, trend: 'airport outfit', trendUrl: 'https://x.test/trend' }],
        };
      }
      if (api === 'google/shopping') {
        return {
          job_id: 'job-shopping',
          status: 'completed',
          row_count: 1,
          charged: true,
          usd_charged: 0.003,
          data: [{
            title: 'Boutique travel matching set',
            merchant: 'Example Shop',
            price: '$48.00',
            priceValue: 48,
            currency: 'USD',
            image: 'https://cdn.example.com/set.webp',
            productUrl: 'https://shop.example.com/products/travel-set',
          }],
        };
      }
      return {
        job_id: 'job-posts',
        status: 'completed',
        row_count: 1,
        charged: true,
        usd_charged: 0.002,
        data: [{ caption: 'comfy airport fit ideas', views: 5000, likes: 500, postUrl: 'https://tiktok.test/p' }],
      };
    };

    const bundle = await daily.buildLiveBundle(Date.UTC(2026, 0, 3));
    expect(calls).toEqual([
      ['twitter/trends', { locations: ['Worldwide'], maxResults: 50 }],
      ['tiktok/posts', { searchQueries: 'fashion trend outfit', resultsPerPage: 12 }],
      ['google/shopping', { queries: 'travel matching set', country: 'us', language: 'en', maxResults: 6 }],
    ]);
    expect(optionsByApi['twitter/trends'].idempotencyKey).toBe('runway-daily-2026-01-03-0-twitter-trends');
    expect(optionsByApi['tiktok/posts'].idempotencyKey).toBe('runway-daily-2026-01-03-0-tiktok-posts');
    expect(optionsByApi['google/shopping'].idempotencyKey).toBe('runway-daily-2026-01-03-0-google-shopping');
    expect(optionsByApi['tiktok/posts'].timeoutMs).toBeGreaterThanOrEqual(55_000);
    expect(bundle.source).toBe('mindcase');
    expect(bundle.dataMode).toBe('live');
    expect(bundle.themeId).toBe('airport-fit');
    expect(bundle.matchedTerm).toBeTruthy();
    expect(bundle.apiCostUsd).toBe(0.006);
    expect(bundle.jobs.map((j) => j.api)).toEqual(['twitter/trends', 'tiktok/posts', 'google/shopping']);
    expect(bundle.products).toHaveLength(1);
    expect(bundle.products[0]).toMatchObject({ merchant: 'Example Shop', price: '$48.00', sourceApi: 'google/shopping' });
  });

  it('falls back to the editorial theme when live rows carry no fashion evidence', async () => {
    mindcase.runApi = async (api) => ({
      job_id: `job-${api}`,
      status: 'completed',
      row_count: 1,
      data: api === 'twitter/trends'
        ? [{ rank: 1, trend: 'unrelated sports result' }]
        : [{ caption: 'a cooking video', views: 10 }],
    });
    const bundle = await daily.buildLiveBundle(Date.UTC(2026, 0, 3));
    expect(bundle.source).toBe('mindcase');
    expect(bundle.usedEditorialFallback).toBe(true);
    expect(bundle.headline).toContain('editorial rotation');
  });

  it('normalizes only https product rows with stable twelve-character ids', () => {
    const products = daily.normalizeProducts([
      {
        title: 'Secure product',
        merchant: 'Shop',
        priceValue: 25,
        currency: 'USD',
        image: 'https://cdn.example.com/p.webp',
        productUrl: 'https://shop.example.com/p',
      },
      {
        title: 'Insecure product',
        image: 'http://cdn.example.com/p.webp',
        productUrl: 'https://shop.example.com/insecure',
      },
    ], 'test query');
    expect(products).toHaveLength(1);
    expect(products[0].id).toMatch(/^[a-f0-9]{12}$/);
    expect(products[0].price).toBe('$25.00');
  });
});
