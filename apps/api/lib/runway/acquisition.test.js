import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { normalizeRunwayAcquisition, acquisitionMetadata } = require('./acquisition');

describe('runway acquisition normalization', () => {
  it('normalizes canonical and utm alias values', () => {
    expect(normalizeRunwayAcquisition({ source: 'TikTok', campaign: 'BreakTheFeed', creative: 'Pilot-A' })).toEqual({
      source: 'tiktok',
      campaign: 'breakthefeed',
      creative: 'pilot-a',
    });
    expect(normalizeRunwayAcquisition({ src: 'tiktok', camp: 'breakthefeed', utm_content: 'pilot-a' })).toEqual({
      source: 'tiktok',
      campaign: 'breakthefeed',
      creative: 'pilot-a',
    });
    expect(normalizeRunwayAcquisition({ utm_source: 'tiktok', utm_campaign: 'breakthefeed' })).toEqual({
      source: 'tiktok',
      campaign: 'breakthefeed',
    });
    expect(normalizeRunwayAcquisition({ source: '', src: 'tiktok' })).toEqual({ source: 'tiktok' });
  });

  it('rejects malformed or oversized user-controlled values', () => {
    expect(normalizeRunwayAcquisition({ source: 'tiktok ads', campaign: 'x'.repeat(65) })).toBeNull();
    expect(normalizeRunwayAcquisition({ source: "tiktok';drop", campaign: 'breakthefeed' })).toEqual({ campaign: 'breakthefeed' });
    expect(normalizeRunwayAcquisition('tiktok')).toBeNull();
    expect(normalizeRunwayAcquisition(['tiktok'])).toBeNull();
  });

  it('emits flattened funnel metadata only for present fields', () => {
    expect(acquisitionMetadata({ src: 'tiktok', camp: 'breakthefeed' })).toEqual({
      acquisitionSource: 'tiktok',
      acquisitionCampaign: 'breakthefeed',
    });
    expect(acquisitionMetadata(null)).toEqual({});
  });
});
