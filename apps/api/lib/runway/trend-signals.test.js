import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chooseThemeFromSignals, rowsFromSignals } = require('./trend-signals');

describe('runway trend signal matching', () => {
  it('chooses the curated theme evidenced by X trends', () => {
    const pick = chooseThemeFromSignals({
      trendRows: [
        { rank: 2, trend: 'Y2K outfit', trendUrl: 'https://x.test/trend' },
        { rank: 18, trend: 'unrelated celebrity news' },
      ],
    });
    expect(pick.theme?.id).toBe('y2k-revival');
    expect(pick.score).toBeGreaterThan(0.7);
    expect(pick.evidence[0]).toMatchObject({ source: 'x', term: 'y2k outfit' });
  });

  it('uses TikTok captions and hashtags as evidence', () => {
    const rows = rowsFromSignals({
      postRows: [{
        postUrl: 'https://tiktok.test/post',
        caption: 'Three ways to style a football jersey without looking like you are going to the match',
        hashtags: ['jersey styling', 'outfitideas'],
        views: 200000,
        likes: 20000,
        comments: 300,
        shares: 1200,
      }],
    });
    expect(rows).toHaveLength(1);
    const pick = chooseThemeFromSignals({ postRows: [{
      postUrl: 'https://tiktok.test/post',
      caption: 'Three ways to style a football jersey without looking like you are going to the match',
      hashtags: ['jersey styling', 'outfitideas'],
      views: 200000,
      likes: 20000,
      comments: 300,
      shares: 1200,
    }] });
    expect(pick.theme?.id).toBe('jersey-styled');
    expect(pick.evidence[0].source).toBe('tiktok');
  });

  it('returns no theme when live signals do not support a fashion prompt', () => {
    const pick = chooseThemeFromSignals({
      trendRows: [
        { rank: 1, trend: 'election results' },
        { rank: 2, trend: 'transfer deadline' },
      ],
    });
    expect(pick.theme).toBeNull();
    expect(pick.evidence).toEqual([]);
  });

  it('never selects the freestyle fallback or excluded recent themes', () => {
    const pick = chooseThemeFromSignals({
      trendRows: [{ rank: 1, trend: 'freestyle y2k outfit' }],
      excludeIds: ['y2k-revival'],
    });
    expect(pick.theme?.id).not.toBe('freestyle');
    expect(pick.theme?.id).not.toBe('y2k-revival');
  });
});
