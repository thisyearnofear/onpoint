/**
 * Runway retention metrics (ops/retention.md, ADR 0023).
 *
 * Pure computation over funnel events already filtered to source 'runway'
 * AND metadata.surface === 'web'. Events are [{ eventType, createdAt, metadata }].
 * UTC days are used throughout for cohort math.
 */

const DAY_MS = 86400000;

const toMs = (v) => (v instanceof Date ? v.getTime() : typeof v === 'number' ? v : Date.parse(v));
const utcDay = (ms) => Math.floor(ms / DAY_MS);

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const safeKey = (value) => (value && !UNSAFE_KEYS.has(value) ? value : 'unknown');
const metadataKey = (value) => (typeof value === 'string' && value ? safeKey(value) : null);

function acquisitionFromMetadata(metadata) {
  const source = metadataKey(metadata.acquisitionSource);
  const campaign = metadataKey(metadata.acquisitionCampaign);
  const creative = metadataKey(metadata.acquisitionCreative);
  return source || campaign || creative ? { source, campaign, creative } : null;
}

function sourceNode() {
  return { landingViews: 0, landingPlayers: 0, landingToStartRate: null, starts: 0, verdicts: 0, shares: 0, players: 0, repeatPlayers: 0, repeatRate: null, campaigns: {} };
}

function campaignNode() {
  return { landingViews: 0, landingPlayers: 0, landingToStartRate: null, starts: 0, verdicts: 0, shares: 0, players: 0, repeatPlayers: 0, repeatRate: null, creatives: {} };
}

function creativeNode() {
  return { landingViews: 0, landingPlayers: 0, landingToStartRate: null, starts: 0, verdicts: 0, shares: 0, players: 0, repeatPlayers: 0, repeatRate: null };
}

function computeRunwayMetrics(events, { now = Date.now(), days = 14 } = {}) {
  const to = now;
  const from = to - days * DAY_MS;
  const evs = (events || [])
    .map((e) => ({ type: e.eventType, at: toMs(e.createdAt), md: e.metadata || {} }))
    .filter((e) => Number.isFinite(e.at))
    .sort((a, b) => a.at - b.at);

  const landings = evs.filter((e) => e.type === 'runway_landing');
  const starts = evs.filter((e) => e.type === 'runway_start');
  const submits = evs.filter((e) => e.type === 'runway_submit');
  const verdicts = evs.filter((e) => e.type === 'runway_verdict');
  const shares = evs.filter((e) => e.type === 'runway_share');
  const fixEvents = evs.filter((e) => e.type === 'runway_fix').length;
  const productClicks = evs.filter((e) => e.type === 'runway_product_click').length;
  const eventsWithoutPlayerHash = evs.filter((e) => !e.md.playerHash).length;

  // Rounds matched by distinct roundId (same round id counted once per side).
  const startRoundIds = new Set(starts.map((e) => e.md.roundId).filter(Boolean));
  const submitRoundIds = new Set(submits.map((e) => e.md.roundId).filter(Boolean));
  const sampleSubmitRoundIds = new Set(
    submits.filter((e) => e.md.sample).map((e) => e.md.roundId).filter(Boolean));
  const sampleRounds = sampleSubmitRoundIds.size;
  const nonSampleStarts = new Set(
    starts.filter((e) => e.md.roundId && !sampleSubmitRoundIds.has(e.md.roundId)).map((e) => e.md.roundId));
  const nonSampleSubmits = new Set([...submitRoundIds].filter((r) => !sampleSubmitRoundIds.has(r)));
  const submissionRateExcludingSamples = nonSampleStarts.size
    ? nonSampleSubmits.size / nonSampleStarts.size : null;
  const submissionRate = startRoundIds.size ? submitRoundIds.size / startRoundIds.size : null;

  // Acquisition funnel. Starts carry the attribution; verdicts and shares are
  // joined back through their round id so downstream events do not need to
  // trust or repeat client-supplied campaign fields.
  const acquisition = { attributedLandings: 0, unattributedLandings: 0, attributedStarts: 0, unattributedStarts: 0, sources: {} };
  const acquisitionNodesByRound = new Map();
  const acquisitionSeenRounds = new Set();
  const playerRoundsByNode = new Map();
  const firstStartAtByNode = new Map();
  const firstLandingAtByNode = new Map();
  const nodePlayerRounds = (node) => {
    if (!playerRoundsByNode.has(node)) playerRoundsByNode.set(node, new Map());
    return playerRoundsByNode.get(node);
  };
  const nodesFor = (acq) => {
    const sourceKey = safeKey(acq.source);
    if (!acquisition.sources[sourceKey]) acquisition.sources[sourceKey] = sourceNode();
    const source = acquisition.sources[sourceKey];
    const campaignKey = safeKey(acq.campaign);
    if (!source.campaigns[campaignKey]) source.campaigns[campaignKey] = campaignNode();
    const campaign = source.campaigns[campaignKey];
    const creativeKey = safeKey(acq.creative);
    if (!campaign.creatives[creativeKey]) campaign.creatives[creativeKey] = creativeNode();
    const nodes = [source, campaign, campaign.creatives[creativeKey]];
    for (const node of nodes) nodePlayerRounds(node);
    return nodes;
  };
  const bumpAcquisition = (roundId, field) => {
    const nodes = acquisitionNodesByRound.get(roundId);
    if (!nodes) return;
    for (const node of nodes) node[field]++;
  };
  for (const e of landings) {
    const acq = acquisitionFromMetadata(e.md);
    if (!acq) {
      acquisition.unattributedLandings++;
      continue;
    }
    const nodes = nodesFor(acq);
    acquisition.attributedLandings++;
    for (const node of nodes) {
      node.landingViews++;
      nodePlayerRounds(node);
      if (!e.md.playerHash) continue;
      if (!firstLandingAtByNode.has(node)) firstLandingAtByNode.set(node, new Map());
      const firstLandings = firstLandingAtByNode.get(node);
      if (!firstLandings.has(e.md.playerHash) || e.at < firstLandings.get(e.md.playerHash)) firstLandings.set(e.md.playerHash, e.at);
    }
  }
  for (const e of starts) {
    if (!e.md.roundId || acquisitionSeenRounds.has(e.md.roundId)) continue;
    acquisitionSeenRounds.add(e.md.roundId);
    const acq = acquisitionFromMetadata(e.md);
    if (!acq) {
      acquisition.unattributedStarts++;
      continue;
    }
    const nodes = nodesFor(acq);
    acquisitionNodesByRound.set(e.md.roundId, nodes);
    acquisition.attributedStarts++;
    for (const node of nodes) {
      node.starts++;
      if (e.md.playerHash) {
        const playerRounds = nodePlayerRounds(node);
        if (!playerRounds.has(e.md.playerHash)) playerRounds.set(e.md.playerHash, new Set());
        playerRounds.get(e.md.playerHash).add(e.md.roundId);
        if (!firstStartAtByNode.has(node)) firstStartAtByNode.set(node, new Map());
        const firstStarts = firstStartAtByNode.get(node);
        if (!firstStarts.has(e.md.playerHash) || e.at < firstStarts.get(e.md.playerHash)) firstStarts.set(e.md.playerHash, e.at);
      }
    }
  }
  for (const [node, playerRounds] of playerRoundsByNode) {
    node.players = playerRounds.size;
    node.repeatPlayers = [...playerRounds.values()].filter((roundIds) => roundIds.size >= 2).length;
    node.repeatRate = node.players ? node.repeatPlayers / node.players : null;
    const firstLandings = firstLandingAtByNode.get(node) || new Map();
    const firstStarts = firstStartAtByNode.get(node) || new Map();
    const startedAfterLanding = [...firstLandings].filter(([player, landingAt]) => (firstStarts.get(player) || 0) >= landingAt).length;
    node.landingPlayers = firstLandings.size;
    node.landingToStartRate = firstLandings.size ? startedAfterLanding / firstLandings.size : null;
  }
  for (const e of verdicts) bumpAcquisition(e.md.roundId, 'verdicts');
  for (const e of shares) bumpAcquisition(e.md.roundId, 'shares');

  const trendModeByRound = new Map();
  for (const e of starts) {
    if (!e.md.roundId || trendModeByRound.has(e.md.roundId)) continue;
    const mode = e.md.trendDataMode === 'live' ? 'live' : e.md.trendDataMode === 'fixture' ? 'fixture' : 'unknown';
    trendModeByRound.set(e.md.roundId, mode);
  }
  const trendModeRoundIds = { live: new Set(), fixture: new Set(), unknown: new Set() };
  for (const [roundId, mode] of trendModeByRound) trendModeRoundIds[mode].add(roundId);

  const firstLandingAtByPlayer = new Map();
  for (const e of landings) {
    if (!e.md.playerHash) continue;
    if (!firstLandingAtByPlayer.has(e.md.playerHash) || e.at < firstLandingAtByPlayer.get(e.md.playerHash)) firstLandingAtByPlayer.set(e.md.playerHash, e.at);
  }
  const firstStartAtByPlayer = new Map();
  for (const e of starts) {
    if (!e.md.playerHash) continue;
    if (!firstStartAtByPlayer.has(e.md.playerHash) || e.at < firstStartAtByPlayer.get(e.md.playerHash)) firstStartAtByPlayer.set(e.md.playerHash, e.at);
  }
  const landingPlayerHashes = new Set(firstLandingAtByPlayer.keys());
  const startedAfterLandingPlayers = [...firstLandingAtByPlayer].filter(([player, landingAt]) => (firstStartAtByPlayer.get(player) || 0) >= landingAt).length;

  // Player-based metrics — only events carrying playerHash.
  const pStarts = starts.filter((e) => e.md.playerHash);
  const pVerdicts = verdicts.filter((e) => e.md.playerHash);
  const players = new Set(pStarts.map((e) => e.md.playerHash)).size;
  const activatedPlayers = new Set(pVerdicts.map((e) => e.md.playerHash)).size;

  const startsPerPlayer = new Map();
  for (const e of pStarts) {
    const set = startsPerPlayer.get(e.md.playerHash) || new Set();
    set.add(e.md.roundId);
    startsPerPlayer.set(e.md.playerHash, set);
  }
  const repeatPlayers = [...startsPerPlayer.values()].filter((s) => s.size >= 2).length;
  const secondRoundRate = players ? repeatPlayers / players : null;

  const weekCut = utcDay(to) - 7;
  const weeklyActivePlayers = new Set(
    pStarts.filter((e) => utcDay(e.at) > weekCut && utcDay(e.at) <= utcDay(to)).map((e) => e.md.playerHash),
  ).size;

  // D1 / D7 return — first-seen within the fetched window (windowed cohort).
  const firstDay = new Map();
  const daysWithStart = new Map();
  for (const e of pStarts) {
    const d = utcDay(e.at);
    if (!firstDay.has(e.md.playerHash) || d < firstDay.get(e.md.playerHash)) firstDay.set(e.md.playerHash, d);
    const set = daysWithStart.get(e.md.playerHash) || new Set();
    set.add(d);
    daysWithStart.set(e.md.playerHash, set);
  }
  const today = utcDay(to);
  const cohortRate = (lagDays) => {
    let cohort = 0;
    let returned = 0;
    for (const [p, d0] of firstDay) {
      if (lagDays === 1 ? d0 > today - 1 : d0 > today - 7) continue;
      cohort++;
      const ds = daysWithStart.get(p);
      const hit = lagDays === 1 ? ds.has(d0 + 1) : [...ds].some((d) => d >= d0 + 1 && d <= d0 + 7);
      if (hit) returned++;
    }
    return { rate: cohort ? returned / cohort : null, cohort, returned };
  };

  const shareChannels = {};
  for (const e of shares) {
    const ch = e.md.channel || 'other';
    shareChannels[ch] = (shareChannels[ch] || 0) + 1;
  }

  // Share-to-player: starts tagged with a verified ref whose player is new.
  const seenBefore = new Set();
  const firstReferredStartAt = new Map();
  let referredStarts = 0;
  for (const e of pStarts) {
    if (e.md.ref && !seenBefore.has(e.md.playerHash)) {
      referredStarts++;
      firstReferredStartAt.set(e.md.playerHash, e.at);
    }
    seenBefore.add(e.md.playerHash);
  }
  let referredActivations = 0;
  for (const [player, startAt] of firstReferredStartAt) {
    if (pVerdicts.some((e) => e.md.playerHash === player && e.at >= startAt)) referredActivations++;
  }

  return {
    window: { from: new Date(from).toISOString(), to: new Date(to).toISOString(), days },
    landing: {
      views: landings.length,
      players: landingPlayerHashes.size,
      startedPlayers: startedAfterLandingPlayers,
      startRate: landingPlayerHashes.size ? startedAfterLandingPlayers / landingPlayerHashes.size : null,
    },
    startedRounds: startRoundIds.size,
    submittedRounds: submitRoundIds.size,
    submissionRate,
    verdicts: verdicts.length,
    players,
    activatedPlayers,
    activationRate: players ? activatedPlayers / players : null,
    secondRoundRate,
    weeklyActivePlayers,
    d1Return: cohortRate(1),
    d7Return: cohortRate(7),
    cohortWindowCaveat: true,
    shares: shares.length,
    shareRate: verdicts.length ? shares.length / verdicts.length : null,
    shareChannels,
    acquisition,
    shareToPlayer: {
      referredStarts,
      referredActivations,
      shares: shares.length,
      rate: shares.length ? referredStarts / shares.length : null,
      activationRate: referredStarts ? referredActivations / referredStarts : null,
    },
    fixEvents,
    productClicks,
    trendModeRounds: {
      live: trendModeRoundIds.live.size,
      fixture: trendModeRoundIds.fixture.size,
      unknown: trendModeRoundIds.unknown.size,
    },
    sampleRounds,
    submissionRateExcludingSamples,
    eventsWithoutPlayerHash,
  };
}

module.exports = { computeRunwayMetrics };
