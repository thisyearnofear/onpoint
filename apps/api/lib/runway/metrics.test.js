import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { computeRunwayMetrics } = require('./metrics');

// Fixed "now": 2026-11-10T12:00:00Z (UTC day 20786)
const NOW = Date.parse('2026-11-10T12:00:00Z');
const day = (iso) => Date.parse(`${iso}T09:00:00Z`);

const ev = (eventType, at, metadata = {}) => ({ eventType, createdAt: at, metadata });

describe('computeRunwayMetrics', () => {
  it('counts rounds by distinct roundId and matches submissions', () => {
    const events = [
      ev('runway_start', day('2026-11-09'), { roundId: 'r1', playerHash: 'p1', trendDataMode: 'live' }),
      ev('runway_start', day('2026-11-09'), { roundId: 'r1', playerHash: 'p1' }), // dup round id
      ev('runway_start', day('2026-11-09'), { roundId: 'r2', playerHash: 'p2' }),
      ev('runway_submit', day('2026-11-09'), { roundId: 'r1', playerHash: 'p1' }),
      ev('runway_verdict', day('2026-11-09'), { roundId: 'r1', playerHash: 'p1' }),
    ];
    const m = computeRunwayMetrics(events, { now: NOW, days: 14 });
    expect(m.startedRounds).toBe(2);
    expect(m.submittedRounds).toBe(1);
    expect(m.submissionRate).toBeCloseTo(0.5);
    expect(m.verdicts).toBe(1);
    expect(m.players).toBe(2);
    expect(m.activatedPlayers).toBe(1);
    expect(m.activationRate).toBeCloseTo(0.5);
    expect(m.cohortWindowCaveat).toBe(true);
    expect(m.trendModeRounds).toEqual({ live: 1, fixture: 0, unknown: 1 });
  });

  it('returns null rates on empty input', () => {
    const m = computeRunwayMetrics([], { now: NOW, days: 14 });
    expect(m.startedRounds).toBe(0);
    expect(m.submissionRate).toBeNull();
    expect(m.activationRate).toBeNull();
    expect(m.secondRoundRate).toBeNull();
    expect(m.shareRate).toBeNull();
    expect(m.d1Return).toEqual({ rate: null, cohort: 0, returned: 0 });
    expect(m.shareToPlayer).toEqual({ referredStarts: 0, referredActivations: 0, shares: 0, rate: null, activationRate: null });
    expect(m.eventsWithoutPlayerHash).toBe(0);
  });

  it('computes second-round rate over distinct round ids per player', () => {
    const events = [
      ev('runway_start', day('2026-11-08'), { roundId: 'a', playerHash: 'p1' }),
      ev('runway_start', day('2026-11-09'), { roundId: 'b', playerHash: 'p1' }), // p1 second round
      ev('runway_start', day('2026-11-09'), { roundId: 'b', playerHash: 'p1' }), // dup, still 2
      ev('runway_start', day('2026-11-09'), { roundId: 'c', playerHash: 'p2' }),
    ];
    const m = computeRunwayMetrics(events, { now: NOW, days: 14 });
    expect(m.players).toBe(2);
    expect(m.secondRoundRate).toBeCloseTo(0.5);
  });

  it('computes D1 and D7 return from first-seen cohort day', () => {
    // p1 first seen D=11-01, returns D+1 (11-02): d1 yes; also inside D+1..D+7: d7 yes
    // p2 first seen D=11-02, next start 11-09: d1 no (nothing on 11-03), d7 yes (inside +1..+7)
    // p3 first seen today — excluded from both cohorts
    const events = [
      ev('runway_start', day('2026-11-01'), { roundId: 'a', playerHash: 'p1' }),
      ev('runway_start', day('2026-11-02'), { roundId: 'b', playerHash: 'p1' }),
      ev('runway_start', day('2026-11-02'), { roundId: 'c', playerHash: 'p2' }),
      ev('runway_start', day('2026-11-09'), { roundId: 'd', playerHash: 'p2' }),
      ev('runway_start', day('2026-11-10'), { roundId: 'e', playerHash: 'p3' }),
    ];
    const m = computeRunwayMetrics(events, { now: NOW, days: 30 });
    expect(m.d1Return).toEqual({ rate: 0.5, cohort: 2, returned: 1 });
    expect(m.d7Return).toEqual({ rate: 1, cohort: 2, returned: 2 });
  });

  it('weeklyActivePlayers counts starts in the trailing 7 days', () => {
    const events = [
      ev('runway_start', day('2026-11-02'), { roundId: 'a', playerHash: 'old' }), // 8 days back — outside
      ev('runway_start', day('2026-11-04'), { roundId: 'b', playerHash: 'p1' }),
      ev('runway_start', day('2026-11-09'), { roundId: 'c', playerHash: 'p2' }),
    ];
    const m = computeRunwayMetrics(events, { now: NOW, days: 30 });
    expect(m.weeklyActivePlayers).toBe(2);
    expect(m.players).toBe(3);
  });

  it('shares: channel counts, rate vs verdicts, shareToPlayer with new players only', () => {
    const events = [
      ev('runway_start', day('2026-11-08'), { roundId: 'a', playerHash: 'p1' }),
      ev('runway_verdict', day('2026-11-08'), { roundId: 'a', playerHash: 'p1' }),
      ev('runway_verdict', day('2026-11-08'), { roundId: 'a', playerHash: 'p1' }),
      ev('runway_share', day('2026-11-08'), { roundId: 'a', channel: 'instagram', playerHash: 'p1' }),
      ev('runway_share', day('2026-11-08'), { roundId: 'a', channel: 'x', playerHash: 'p1' }),
      // new player arrives via ref → referredStart; repeats not counted
      ev('runway_start', day('2026-11-09'), { roundId: 'b', playerHash: 'p2', ref: 'a' }),
      ev('runway_verdict', day('2026-11-09'), { roundId: 'b', playerHash: 'p2' }),
      ev('runway_start', day('2026-11-09'), { roundId: 'c', playerHash: 'p2', ref: 'a' }),
      // start with ref but no playerHash — excluded from referredStarts
      ev('runway_start', day('2026-11-09'), { roundId: 'd', ref: 'a' }),
      ev('runway_fix', day('2026-11-09'), { roundId: 'b' }),
      ev('runway_product_click', day('2026-11-09'), { roundId: 'b', productId: '0123456789ab' }),
    ];
    const m = computeRunwayMetrics(events, { now: NOW, days: 14 });
    expect(m.shares).toBe(2);
    expect(m.shareRate).toBeCloseTo(2 / 3); // 2 shares / 3 verdicts
    expect(m.shareChannels).toEqual({ instagram: 1, x: 1 });
    expect(m.shareToPlayer).toEqual({ referredStarts: 1, referredActivations: 1, shares: 2, rate: 0.5, activationRate: 1 });
    expect(m.fixEvents).toBe(1);
    expect(m.productClicks).toBe(1);
    expect(m.eventsWithoutPlayerHash).toBe(3);
  });

  it('tracks sampleRounds and submissionRateExcludingSamples', () => {
    const events = [
      ev('runway_start', day('2026-11-09'), { roundId: 'r1', playerHash: 'p1' }),
      ev('runway_start', day('2026-11-09'), { roundId: 'r2', playerHash: 'p1' }),
      ev('runway_submit', day('2026-11-09'), { roundId: 'r1', playerHash: 'p1', sample: true }),
      ev('runway_submit', day('2026-11-09'), { roundId: 'r2', playerHash: 'p1' }),
    ];
    const m = computeRunwayMetrics(events, { now: NOW, days: 14 });
    expect(m.sampleRounds).toBe(1);
    expect(m.submittedRounds).toBe(2);
    expect(m.submissionRate).toBe(1);
    expect(m.submissionRateExcludingSamples).toBe(1); // r2 submitted, r1 excluded
  });

  it('groups starts, verdicts and shares by acquisition source, campaign and creative', () => {
    const events = [
      ev('runway_start', day('2026-11-09'), { roundId: 'r1', playerHash: 'p1', acquisitionSource: 'tiktok', acquisitionCampaign: 'breakthefeed', acquisitionCreative: 'pilot-a' }),
      ev('runway_verdict', day('2026-11-09'), { roundId: 'r1', playerHash: 'p1' }),
      ev('runway_share', day('2026-11-09'), { roundId: 'r1', channel: 'copy', playerHash: 'p1' }),
      ev('runway_start', day('2026-11-09'), { roundId: 'r2', playerHash: 'p2', acquisitionSource: 'tiktok', acquisitionCampaign: 'breakthefeed', acquisitionCreative: 'pilot-b' }),
      ev('runway_verdict', day('2026-11-09'), { roundId: 'r2', playerHash: 'p2' }),
      ev('runway_start', day('2026-11-09'), { roundId: 'r3', playerHash: 'p3' }),
      ev('runway_verdict', day('2026-11-09'), { roundId: 'r3', playerHash: 'p3' }),
    ];
    const m = computeRunwayMetrics(events, { now: NOW, days: 14 });
    expect(m.acquisition.attributedStarts).toBe(2);
    expect(m.acquisition.unattributedStarts).toBe(1);
    expect(m.acquisition.sources.tiktok).toMatchObject({ starts: 2, verdicts: 2, shares: 1, players: 2, repeatPlayers: 0, repeatRate: 0 });
    expect(m.acquisition.sources.tiktok.campaigns.breakthefeed).toMatchObject({ starts: 2, verdicts: 2, shares: 1 });
    expect(m.acquisition.sources.tiktok.campaigns.breakthefeed.creatives['pilot-a']).toEqual({ landingViews: 0, landingPlayers: 0, landingToStartRate: null, starts: 1, verdicts: 1, shares: 1, players: 1, repeatPlayers: 0, repeatRate: 0 });
    expect(m.acquisition.sources.tiktok.campaigns.breakthefeed.creatives['pilot-b']).toEqual({ landingViews: 0, landingPlayers: 0, landingToStartRate: null, starts: 1, verdicts: 1, shares: 0, players: 1, repeatPlayers: 0, repeatRate: 0 });
  });

  it('counts repeat players within an acquisition campaign by distinct rounds', () => {
    const events = [
      ev('runway_start', day('2026-11-09'), { roundId: 'r1', playerHash: 'p1', acquisitionSource: 'tiktok', acquisitionCampaign: 'breakthefeed' }),
      ev('runway_start', day('2026-11-09'), { roundId: 'r2', playerHash: 'p1', acquisitionSource: 'tiktok', acquisitionCampaign: 'breakthefeed' }),
      ev('runway_start', day('2026-11-09'), { roundId: 'r3', playerHash: 'p2', acquisitionSource: 'tiktok', acquisitionCampaign: 'breakthefeed' }),
    ];
    const m = computeRunwayMetrics(events, { now: NOW, days: 14 });
    expect(m.acquisition.sources.tiktok).toMatchObject({ starts: 3, players: 2, repeatPlayers: 1, repeatRate: 0.5 });
    expect(m.acquisition.sources.tiktok.campaigns.breakthefeed).toMatchObject({ starts: 3, players: 2, repeatPlayers: 1, repeatRate: 0.5 });
  });

  it('counts duplicate starts once and does not attribute downstream events without a start in the window', () => {
    const events = [
      ev('runway_start', day('2026-11-09'), { roundId: 'r1', playerHash: 'p1', acquisitionSource: 'tiktok' }),
      ev('runway_start', day('2026-11-09'), { roundId: 'r1', playerHash: 'p1', acquisitionSource: 'tiktok' }),
      ev('runway_start', day('2026-11-09'), { roundId: 'organic', playerHash: 'p3' }),
      ev('runway_start', day('2026-11-09'), { roundId: 'organic', playerHash: 'p3' }),
      ev('runway_verdict', day('2026-11-09'), { roundId: 'outside-window', playerHash: 'p2' }),
    ];
    const m = computeRunwayMetrics(events, { now: NOW, days: 14 });
    expect(m.acquisition.attributedStarts).toBe(1);
    expect(m.acquisition.unattributedStarts).toBe(1);
    expect(m.acquisition.sources.tiktok.starts).toBe(1);
    expect(m.acquisition.sources.tiktok.verdicts).toBe(0);
  });


  it('measures landing-to-start conversion in causal order and by acquisition node', () => {
    const events = [
      ev('runway_landing', day('2026-11-09'), { playerHash: 'p1', acquisitionSource: 'tiktok', acquisitionCampaign: 'breakthefeed', acquisitionCreative: 'pilot-a' }),
      ev('runway_start', day('2026-11-09') + 1000, { roundId: 'r1', playerHash: 'p1', acquisitionSource: 'tiktok', acquisitionCampaign: 'breakthefeed', acquisitionCreative: 'pilot-a' }),
      ev('runway_start', day('2026-11-09') + 2000, { roundId: 'r-before', playerHash: 'p2', acquisitionSource: 'tiktok', acquisitionCampaign: 'breakthefeed', acquisitionCreative: 'pilot-a' }),
      ev('runway_landing', day('2026-11-09') + 3000, { playerHash: 'p2', acquisitionSource: 'tiktok', acquisitionCampaign: 'breakthefeed', acquisitionCreative: 'pilot-a' }),
      ev('runway_landing', day('2026-11-09') + 4000, { playerHash: 'p3' }),
    ];
    const m = computeRunwayMetrics(events, { now: NOW, days: 14 });
    expect(m.landing).toEqual({ views: 3, players: 3, startedPlayers: 1, startRate: 1 / 3 });
    expect(m.acquisition.attributedLandings).toBe(2);
    expect(m.acquisition.unattributedLandings).toBe(1);
    const creative = m.acquisition.sources.tiktok.campaigns.breakthefeed.creatives['pilot-a'];
    expect(creative).toMatchObject({ landingViews: 2, landingPlayers: 2, landingToStartRate: 0.5, starts: 2 });
  });

  it('accepts ISO strings and ms timestamps interchangeably', () => {
    const events = [
      ev('runway_start', '2026-11-09T09:00:00Z', { roundId: 'a', playerHash: 'p1' }),
      ev('runway_start', day('2026-11-09'), { roundId: 'b', playerHash: 'p1' }),
    ];
    const m = computeRunwayMetrics(events, { now: NOW, days: 14 });
    expect(m.startedRounds).toBe(2);
    expect(m.secondRoundRate).toBe(1);
  });

  it('ignores malformed createdAt rows', () => {
    const events = [
      { eventType: 'runway_start', createdAt: 'not-a-date', metadata: { roundId: 'x', playerHash: 'p' } },
      ev('runway_start', day('2026-11-09'), { roundId: 'a', playerHash: 'p' }),
    ];
    const m = computeRunwayMetrics(events, { now: NOW, days: 14 });
    expect(m.startedRounds).toBe(1);
  });
});
