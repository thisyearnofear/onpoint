#!/usr/bin/env node
/**
 * runway-tiktok-report.mjs — one-command Break the Feed pilot checkpoint.
 *
 * Combines free Monid TikTok stats/comments with production Runway acquisition
 * metrics. The Monid calls use the zero-cost /free/tiktok endpoints; they still
 * count toward Monid's shared free rate limits, so use this at checkpoints rather
 * than in a polling loop.
 *
 * Usage:
 *   node scripts/runway-tiktok-report.mjs
 *   node scripts/runway-tiktok-report.mjs --video <tiktok-url> --creative comment-game
 *   node scripts/runway-tiktok-report.mjs --json
 *
 * Options:
 *   --video      TikTok video URL (default: pilot D live post)
 *   --source     Runway acquisition source (default: tiktok)
 *   --campaign   Runway campaign (default: breakthefeed)
 *   --creative   Runway creative (default: comment-game)
 *   --days       Runway metrics window in days (default: 1)
 *   --json       Print machine-readable JSON instead of the text report
 *
 * Env:
 *   SERVICE_API_KEY   optional; when present the metrics API is queried directly
 *   API_BASE          default https://api.onpoint.famile.xyz
 *   ONPOINT_SSH_HOST  default snel-bot; used to read the service key server-side
 *   MONID_BIN         default monid
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const DEFAULT_VIDEO = 'https://www.tiktok.com/@papajimjam/video/7722629806440877332';
const API_BASE = (process.env.API_BASE || 'https://api.onpoint.famile.xyz').replace(/\/$/, '');
const MONID_BIN = process.env.MONID_BIN || 'monid';
const SSH_HOST = process.env.ONPOINT_SSH_HOST || 'snel-bot';

function usage() {
  console.log(`usage: node scripts/runway-tiktok-report.mjs [--video <url>] [--source tiktok] [--campaign breakthefeed] [--creative comment-game] [--days 1] [--json]`);
}

function parseArgs(argv) {
  const opts = {
    video: DEFAULT_VIDEO,
    source: 'tiktok',
    campaign: 'breakthefeed',
    creative: 'comment-game',
    days: 1,
    json: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') {
      continue;
    } else if (arg === '--json') {
      opts.json = true;
    } else if (arg === '--help' || arg === '-h') {
      usage();
      process.exit(0);
    } else if (['--video', '--source', '--campaign', '--creative', '--days'].includes(arg)) {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error(`missing value for ${arg}`);
      opts[arg.slice(2)] = value;
      i += 1;
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  opts.days = Number.parseInt(opts.days, 10);
  if (!Number.isInteger(opts.days) || opts.days < 1 || opts.days > 90) {
    throw new Error('--days must be an integer from 1 to 90');
  }
  return opts;
}

function shq(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

async function runJsonCommand(file, args, what) {
  try {
    const { stdout } = await execFileAsync(file, args, {
      timeout: 45_000,
      maxBuffer: 8 * 1024 * 1024,
    });
    return JSON.parse(stdout);
  } catch (error) {
    if (error.stdout) {
      try {
        const parsed = JSON.parse(error.stdout);
        const providerError = parsed.output?.error
          || parsed.providerResponse?.error?.error
          || parsed.providerResponse?.error
          || parsed.error;
        if (providerError) {
          const err = new Error(`${what}: ${providerError.message || providerError.code || 'provider error'}`);
          err.providerError = providerError;
          err.run = parsed;
          throw err;
        }
      } catch (parseOrRethrow) {
        if (parseOrRethrow.providerError) throw parseOrRethrow;
      }
    }
    const detail = error.stderr?.trim() || error.message;
    throw new Error(`${what}: ${detail}`);
  }
}

async function runMonid(endpoint, input) {
  const args = [
    'run',
    '-p', 'sft',
    '-e', endpoint,
    '-i', JSON.stringify(input),
    '-j',
  ];
  const run = await runJsonCommand(MONID_BIN, args, `monid ${endpoint}`);
  return run.output;
}

async function fetchMetricsDirect(days, serviceKey) {
  const response = await fetch(`${API_BASE}/api/runway/metrics?days=${days}`, {
    headers: { 'x-service-key': serviceKey },
  });
  if (!response.ok) throw new Error(`runway metrics: HTTP ${response.status}`);
  return response.json();
}

async function fetchMetricsOverSsh(days) {
  const url = `${API_BASE}/api/runway/metrics?days=${days}`;
  const remote = `key=$(grep "^SERVICE_API_KEY=" /opt/onpoint/shared/api/.env | head -1 | cut -d= -f2-); curl -fsS -H "x-service-key: $key" ${shq(url)}`;
  const { stdout } = await execFileAsync('ssh', ['-o', 'ConnectTimeout=8', SSH_HOST, remote], {
    timeout: 25_000,
    maxBuffer: 8 * 1024 * 1024,
  });
  return JSON.parse(stdout);
}

async function fetchMetrics(days) {
  if (process.env.SERVICE_API_KEY) return fetchMetricsDirect(days, process.env.SERVICE_API_KEY);
  return fetchMetricsOverSsh(days);
}

const EMPTY_FUNNEL = {
  landingViews: 0,
  landingPlayers: 0,
  landingToStartRate: null,
  starts: 0,
  verdicts: 0,
  shares: 0,
  players: 0,
  repeatPlayers: 0,
  repeatRate: 0,
};

function pickAcquisition(metrics, source, campaign, creative) {
  const sourceNode = metrics?.acquisition?.sources?.[source] || { ...EMPTY_FUNNEL, campaigns: {} };
  const campaignNode = sourceNode?.campaigns?.[campaign] || { ...EMPTY_FUNNEL, creatives: {} };
  const creativeNode = campaignNode?.creatives?.[creative] || { ...EMPTY_FUNNEL };
  return { source: sourceNode, campaign: campaignNode, creative: creativeNode };
}

function normalizeHandle(value) {
  return String(value || '').replace(/^@/, '').trim().toLowerCase();
}

function wordCount(text) {
  return String(text || '').trim().split(/\s+/).filter(Boolean).length;
}

function hasLink(text) {
  return /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|xyz|shop|store|link)\b)/i.test(String(text || ''));
}

function classifyComments(comments, authorHandle) {
  const creatorHandle = normalizeHandle(authorHandle);
  return (Array.isArray(comments) ? comments : []).map((comment, index) => {
    const isCreator = normalizeHandle(comment.author) === creatorHandle;
    const words = wordCount(comment.text);
    const linkFree = !hasLink(comment.text);
    const validFitCandidate = !isCreator && words === 5 && linkFree;
    return {
      index: index + 1,
      id: comment.id,
      author: comment.author,
      postedAt: comment.postedAt,
      likes: comment.likes ?? 0,
      replies: comment.replies ?? 0,
      text: comment.text,
      isCreator,
      words,
      linkFree,
      validFitCandidate,
    };
  });
}

function pct(value) {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${(value * 100).toFixed(1)}%`;
}

function num(value) {
  return Number.isFinite(value) ? value : 0;
}

function hoursSince(iso) {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return null;
  return Math.max(0, (Date.now() - time) / 3_600_000);
}

function summarizeDecision({ video, creativeMetrics, audienceComments, validCandidates }) {
  const views = num(video?.views);
  const landings = num(creativeMetrics?.landingViews);
  const starts = num(creativeMetrics?.starts);
  const verdicts = num(creativeMetrics?.verdicts);
  const shares = num(creativeMetrics?.shares);

  if (validCandidates.length > 0) {
    return `review ${validCandidates.length} valid fit candidate${validCandidates.length === 1 ? '' : 's'} and approve Miranda replies before posting them`;
  }
  if (audienceComments.length > 0) {
    return 'audience comments exist, but none currently pass the five-word/non-link heuristic; inspect them before changing creative';
  }
  if (landings > 0 && starts === 0) {
    return 'TikTok landings are arriving without starts; inspect first-use friction on /runway';
  }
  if (starts > 0 && verdicts === 0) {
    return 'rounds are starting without verdicts; inspect photo/sample submission friction or provider failures';
  }
  if (verdicts > 0 && shares === 0) {
    return 'verdicts are completing without shares; improve the verdict artifact/share payoff';
  }
  if (views >= 200 && audienceComments.length === 0 && landings === 0) {
    return 'views are not converting into comments or measured landings yet; do not scale this creative unchanged';
  }
  return 'insufficient signal; keep monitoring rather than scaling or rewriting yet';
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));

  const [video, commentsResult, metrics] = await Promise.all([
    runMonid('/free/tiktok/video', { video: opts.video }),
    runMonid('/free/tiktok/comments', { video: opts.video }).catch((error) => {
      if (error.providerError?.code === 'not_found') return { comments: [] };
      throw error;
    }),
    fetchMetrics(opts.days),
  ]);

  const comments = classifyComments(commentsResult?.comments, video?.author?.handle);
  const audienceComments = comments.filter((comment) => !comment.isCreator);
  const validCandidates = audienceComments.filter((comment) => comment.validFitCandidate);
  const acquisition = pickAcquisition(metrics, opts.source, opts.campaign, opts.creative);
  const decision = summarizeDecision({
    video,
    creativeMetrics: acquisition.creative,
    audienceComments,
    validCandidates,
  });

  const report = {
    generatedAt: new Date().toISOString(),
    video: {
      url: opts.video,
      id: video?.id,
      postedAt: video?.postedAt,
      ageHours: hoursSince(video?.postedAt),
      views: num(video?.views),
      likes: num(video?.likes),
      comments: num(video?.comments),
      shares: num(video?.shares),
    },
    comments: {
      totalReturned: comments.length,
      creatorComments: comments.length - audienceComments.length,
      audienceComments: audienceComments.length,
      validFitCandidates: validCandidates.length,
      entries: comments,
    },
    runway: {
      windowDays: opts.days,
      overall: {
        landing: {
          views: metrics?.landing?.views ?? (Number.isFinite(metrics?.landing) ? metrics.landing : 0),
          players: metrics?.landing?.players ?? 0,
          startedPlayers: metrics?.landing?.startedPlayers ?? 0,
          startRate: metrics?.landing?.startRate ?? null,
        },
        startedRounds: metrics?.startedRounds ?? 0,
        submittedRounds: metrics?.submittedRounds ?? 0,
        verdicts: metrics?.verdicts ?? 0,
        players: metrics?.players ?? 0,
        shares: metrics?.shares ?? 0,
        productClicks: metrics?.productClicks ?? 0,
      },
      acquisitionTotals: {
        attributedLandings: metrics?.acquisition?.attributedLandings ?? 0,
        unattributedLandings: metrics?.acquisition?.unattributedLandings ?? 0,
        attributedStarts: metrics?.acquisition?.attributedStarts ?? 0,
        unattributedStarts: metrics?.acquisition?.unattributedStarts ?? 0,
      },
      selection: {
        source: opts.source,
        campaign: opts.campaign,
        creative: opts.creative,
        metrics: acquisition.creative,
      },
    },
    decision,
  };

  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  const age = report.video.ageHours === null ? 'unknown age' : `${report.video.ageHours.toFixed(1)}h old`;
  const engagement = report.video.views > 0
    ? (report.video.likes + report.video.comments + report.video.shares) / report.video.views
    : null;
  const audienceEngagement = report.video.views > 0
    ? (report.video.likes + audienceComments.length + report.video.shares) / report.video.views
    : null;
  const creativeMetrics = acquisition.creative;
  const landingsPerK = report.video.views > 0
    ? (num(creativeMetrics.landingViews) / report.video.views) * 1000
    : null;

  console.log(`\nRunway TikTok checkpoint — ${report.generatedAt}`);
  console.log(`Video: ${opts.video}`);
  console.log(`Posted: ${video?.postedAt || 'unknown'} (${age})`);
  console.log('\nTikTok');
  console.log(`  views ${report.video.views} · likes ${report.video.likes} · comments ${report.video.comments} · shares ${report.video.shares}`);
  console.log(`  visible engagement ${pct(engagement)} · audience-only approximation ${pct(audienceEngagement)}`);
  console.log(`  returned comments ${comments.length}: ${comments.length - audienceComments.length} creator / ${audienceComments.length} audience / ${validCandidates.length} valid fit candidates`);

  if (comments.length > 0) {
    console.log('\nComments');
    for (const comment of comments.slice(0, 20)) {
      const labels = [
        comment.isCreator ? 'creator' : 'audience',
        `${comment.words} words`,
        comment.linkFree ? 'no link' : 'link',
        comment.validFitCandidate ? 'valid candidate' : 'not scorable',
      ].join(' · ');
      console.log(`  ${comment.index}. @${comment.author} — ${labels}`);
      console.log(`     ${comment.text}`);
    }
  }

  console.log(`\nRunway acquisition — ${opts.source}/${opts.campaign}/${opts.creative} (${opts.days}d)`);
  console.log(`  landings ${num(creativeMetrics.landingViews)} · landing players ${num(creativeMetrics.landingPlayers)} · starts ${num(creativeMetrics.starts)} · verdicts ${num(creativeMetrics.verdicts)} · shares ${num(creativeMetrics.shares)}`);
  console.log(`  landing→start ${pct(creativeMetrics.landingToStartRate)} · repeat rate ${pct(creativeMetrics.repeatRate)} · landings/1k TikTok views ${landingsPerK === null ? '—' : landingsPerK.toFixed(1)}`);
  console.log(`  acquisition totals: attributed landings ${report.runway.acquisitionTotals.attributedLandings}, unattributed landings ${report.runway.acquisitionTotals.unattributedLandings}, attributed starts ${report.runway.acquisitionTotals.attributedStarts}, unattributed starts ${report.runway.acquisitionTotals.unattributedStarts}`);
  console.log('\nRunway overall production funnel');
  console.log(`  landing views ${report.runway.overall.landing.views} · landing players ${report.runway.overall.landing.players} · landing→start ${pct(report.runway.overall.landing.startRate)} · starts ${report.runway.overall.startedRounds} · submissions ${report.runway.overall.submittedRounds} · verdicts ${report.runway.overall.verdicts} · players ${report.runway.overall.players} · shares ${report.runway.overall.shares} · product clicks ${report.runway.overall.productClicks}`);
  console.log(`\nNext read: ${decision}`);
  console.log('Note: Monid calls are free but rate-limited; use this at checkpoints, not as a polling loop.');
}

main().catch((error) => {
  console.error(`\n✗ ${error.message}`);
  process.exit(1);
});
