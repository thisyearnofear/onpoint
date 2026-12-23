import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const savedDbUrl = process.env.NEON_DATABASE_URL;
const savedRedisUrl = process.env.REDIS_URL;

const mindcaseDaily = require('./mindcase-daily');
const { getTheme } = require('./themes');
const fix = require('./fix');

const origGetDaily = mindcaseDaily.getDailyTrendBundle;

const PRODUCT = {
  id: '0123456789ab',
  title: 'Boutique travel matching set',
  merchant: 'Example Shop',
  price: '$48.00',
  imageUrl: 'https://cdn.example.com/set.webp',
  productUrl: 'https://shop.example.com/products/travel-set',
  query: 'travel matching set',
};

beforeEach(() => {
  delete process.env.NEON_DATABASE_URL;
  delete process.env.REDIS_URL;
});

afterEach(() => {
  mindcaseDaily.getDailyTrendBundle = origGetDaily;
  if (savedDbUrl === undefined) delete process.env.NEON_DATABASE_URL;
  else process.env.NEON_DATABASE_URL = savedDbUrl;
  if (savedRedisUrl === undefined) delete process.env.REDIS_URL;
  else process.env.REDIS_URL = savedRedisUrl;
});

describe('runway fix product fallback', () => {
  it('uses the cached Mindcase product rail for the matching daily theme', async () => {
    mindcaseDaily.getDailyTrendBundle = async () => ({
      source: 'mindcase',
      dataMode: 'live',
      themeId: 'airport-fit',
      products: [PRODUCT],
    });
    const out = await fix.findFix({
      theme: getTheme('airport-fit'),
      fixTags: ['travel'],
      channel: 'direct',
      personaKey: 'miranda',
      roundId: 'abcdef012345',
    });
    expect(out).toMatchObject({
      kind: 'product',
      title: PRODUCT.title,
      merchant: 'Example Shop',
      price: '$48.00',
      productId: PRODUCT.id,
    });
    expect(out.url).toBe(`/api/runway/products/${PRODUCT.id}/click?from=runway&theme=airport-fit&judge=miranda&roundId=abcdef012345`);
  });

  it('does not reuse the daily product rail for an unrelated replay theme', async () => {
    mindcaseDaily.getDailyTrendBundle = async () => ({
      source: 'mindcase',
      dataMode: 'live',
      themeId: 'airport-fit',
      products: [PRODUCT],
    });
    const out = await fix.findFix({
      theme: getTheme('villain-era'),
      fixTags: ['leather'],
      channel: 'direct',
      personaKey: 'miranda',
    });
    expect(out?.kind).not.toBe('product');
  });
});
