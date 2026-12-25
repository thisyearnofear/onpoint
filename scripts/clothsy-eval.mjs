#!/usr/bin/env node

/**
 * Credit-aware Clothsy evaluation harness for the exact consumer fitting-room
 * request path. Default mode is a dry run: it validates the fixed manifest and
 * prints planned requests without making any try-on call. `--live` is the only
 * mode that can spend provider credits, and it is capped per invocation.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const DEFAULT_EVAL_SET = path.join(repoRoot, 'docs/hackthefashion/evaluation-set.json');
const DEFAULT_LEDGER = path.join(repoRoot, 'docs/hackthefashion/evidence-ledger.json');
const DEFAULT_TARGET = 'https://onpoint.trustfall.xyz/api/ai/virtual-tryon';
const REQUEST_TIMEOUT_MS = 150_000;
const MAX_CREDITS_PER_INVOCATION = 10;

function usage() {
  return `Usage: node scripts/clothsy-eval.mjs [options]

Default is a dry run: no try-on request is made and no credit can be spent.

Options:
  --live                 Execute the selected evaluation cases against the target.
  --case=<key[,key]>     Select case keys. Required for live requests.
  --target=<url>         Consumer proxy endpoint (default: ${DEFAULT_TARGET}).
  --max-credits=<n>      Max estimated uncached Clothsy credits this invocation may spend
                         (default: 1, hard cap: ${MAX_CREDITS_PER_INVOCATION}).
  --max-requests=<n>     Max provider-rendering requests this invocation may make, including
                         cache hits and fallbacks (default: same as --max-credits).
  --eval-set=<path>      Evaluation set JSON (default: ${DEFAULT_EVAL_SET}).
  --ledger=<path>        Evidence ledger JSON (default: ${DEFAULT_LEDGER}).
  --help                 Show this message.

Examples:
  node scripts/clothsy-eval.mjs
  node scripts/clothsy-eval.mjs --case=model2-dress
`;
}

function parseArgs(argv) {
  const args = {
    live: false,
    cases: null,
    target: DEFAULT_TARGET,
    maxCredits: 1,
    maxRequests: null,
    evalSet: DEFAULT_EVAL_SET,
    ledger: DEFAULT_LEDGER,
    help: false,
  };

  for (const arg of argv) {
    if (arg === '--live') args.live = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg.startsWith('--case=')) {
      args.cases = arg.slice('--case='.length).split(',').map((value) => value.trim()).filter(Boolean);
    } else if (arg.startsWith('--target=')) args.target = arg.slice('--target='.length);
    else if (arg.startsWith('--max-credits=')) args.maxCredits = Number(arg.slice('--max-credits='.length));
    else if (arg.startsWith('--max-requests=')) args.maxRequests = Number(arg.slice('--max-requests='.length));
    else if (arg.startsWith('--eval-set=')) args.evalSet = path.resolve(arg.slice('--eval-set='.length));
    else if (arg.startsWith('--ledger=')) args.ledger = path.resolve(arg.slice('--ledger='.length));
    else throw new Error(`Unknown argument: ${arg}`);
  }

  if (!Number.isInteger(args.maxCredits) || args.maxCredits < 1) {
    throw new Error('--max-credits must be a positive integer');
  }
  if (args.maxCredits > MAX_CREDITS_PER_INVOCATION) {
    throw new Error(`--max-credits is capped at ${MAX_CREDITS_PER_INVOCATION} per invocation`);
  }
  if (args.maxRequests === null) args.maxRequests = args.maxCredits;
  if (!Number.isInteger(args.maxRequests) || args.maxRequests < 1 || args.maxRequests > 20) {
    throw new Error('--max-requests must be an integer between 1 and 20');
  }
  return args;
}

async function readJson(file) {
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

function assertHttpsUrl(value, label, errors) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') errors.push(`${label} must use HTTPS: ${value}`);
  } catch {
    errors.push(`${label} is not a valid URL: ${value}`);
  }
}

function expandCases(evaluationSet, selectedKeys) {
  const errors = [];
  const selected = selectedKeys?.length
    ? evaluationSet.cases.filter((testCase) => selectedKeys.includes(testCase.key))
    : evaluationSet.cases;

  for (const key of selectedKeys || []) {
    if (!evaluationSet.cases.some((testCase) => testCase.key === key)) {
      errors.push(`unknown evaluation case: ${key}`);
    }
  }

  const cases = selected.map((testCase) => {
    const sample = evaluationSet.samples[testCase.sample];
    const garment = evaluationSet.garments[testCase.garment];
    if (!sample) errors.push(`${testCase.key}: missing sample ${testCase.sample}`);
    if (!garment) errors.push(`${testCase.key}: missing garment ${testCase.garment}`);
    if (!sample || !garment) return null;

    assertHttpsUrl(sample.url, `${testCase.key} sample url`, errors);
    assertHttpsUrl(garment.imageUrl, `${testCase.key} garment image url`, errors);
    if (!garment.listingId || !garment.title || !garment.curatorSlug || !garment.brand) {
      errors.push(`${testCase.key}: garment must carry curatorSlug, listingId, title, and brand`);
    }

    return {
      ...testCase,
      sampleKey: testCase.sample,
      garmentKey: testCase.garment,
      sample,
      garment,
    };
  }).filter(Boolean);

  return { cases, errors };
}

function requestPayload(testCase, evaluationSet) {
  return {
    type: 'generate-outfit-image',
    data: {
      items: [
        {
          name: testCase.garment.title,
          description: `${testCase.garment.brand} · retail link: ${testCase.garment.retailDomain}`,
          imageUrl: testCase.garment.imageUrl,
        },
      ],
      photoData: testCase.sample.url,
      personDescription: evaluationSet.personDescription,
      tryOnConsent: true,
    },
  };
}

async function postEvaluationCase(target, payload) {
  const startedAt = Date.now();
  try {
    const response = await fetch(target, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const text = await response.text();
    let body = null;
    try {
      body = JSON.parse(text);
    } catch {
      body = { parseError: true, bodyPreview: text.slice(0, 500) };
    }
    return {
      ok: response.ok,
      httpStatus: response.status,
      body,
      elapsedMs: Date.now() - startedAt,
      transportError: null,
    };
  } catch (error) {
    return {
      ok: false,
      httpStatus: null,
      body: null,
      elapsedMs: Date.now() - startedAt,
      transportError: error instanceof Error ? error.message : String(error),
    };
  }
}

function entryFor(testCase, target, response) {
  const body = response.body || {};
  const provider = body.provider || null;
  const cached = body.cached === true;
  const clothsyCreditSpentEstimate = cached ? 0 : provider === 'clothsy-ai' ? 1 : null;
  const validRender = provider === 'clothsy-ai' && body.imageConditioned === true &&
    typeof body.generatedImage === 'string' && body.generatedImage.length > 0;
  const status = response.transportError
    ? 'transport_error'
    : !response.ok
      ? 'http_error'
      : !validRender
        ? 'fallback_or_invalid_render'
        : cached ? 'cache_hit' : 'success';
  const recordedAt = new Date().toISOString();

  return {
    id: `${testCase.key}:${recordedAt}`,
    recordedAt,
    target,
    caseKey: testCase.key,
    purpose: testCase.purpose,
    sample: {
      key: testCase.sampleKey,
      label: testCase.sample.label,
      url: testCase.sample.url,
      consentBasis: testCase.sample.consentBasis,
    },
    garment: {
      key: testCase.garmentKey,
      curatorSlug: testCase.garment.curatorSlug,
      listingId: testCase.garment.listingId,
      title: testCase.garment.title,
      imageUrl: testCase.garment.imageUrl,
      brand: testCase.garment.brand,
      retailDomain: testCase.garment.retailDomain,
      category: testCase.garment.category,
      rubricFocus: testCase.garment.rubricFocus,
    },
    request: {
      mode: 'consumer-proxy-generate-outfit-image',
      tryOnConsent: true,
      photoInput: 'public-sample-url',
      garmentInput: 'public-garment-url',
    },
    response: {
      status,
      httpStatus: response.httpStatus,
      transportError: response.transportError,
      elapsedMs: response.elapsedMs,
      provider,
      cached,
      imageConditioned: body.imageConditioned ?? null,
      fallbackReason: body.fallbackReason ?? null,
      upstreamLatencyMs: body.latencyMs ?? null,
      errorClass: body.errorClass ?? null,
      apiError: body.error || null,
      generatedImage: body.generatedImage || null,
      clothsyTryonId: body.clothsyTryonId || null,
    },
    creditAccounting: {
      clothsyCreditSpentEstimate,
      basis: 'One estimated credit per uncached Clothsy response; cache hits cost zero. Null means uncertain: reconcile before retrying.',
    },
    visualReview: {
      reviewed: false,
      garmentIdentity: null,
      placement: null,
      personPreservation: null,
      artifacting: null,
      commerceUsefulness: null,
      notes: '',
    },
  };
}

async function saveLedger(ledgerPath, ledger) {
  ledger.budget.creditsSpentRecorded = ledger.entries.reduce(
    (sum, entry) => sum + (entry.creditAccounting?.clothsyCreditSpentEstimate || 0),
    0,
  );
  ledger.updatedAt = new Date().toISOString();
  const temp = `${ledgerPath}.${process.pid}.tmp`;
  await fs.writeFile(temp, `${JSON.stringify(ledger, null, 2)}\n`, { flag: 'wx' });
  await fs.rename(temp, ledgerPath);
}

function remainingAttempts(ledger) {
  const { clothsyAllocation, plannedJudgeAndContingencyReserve, selfImposedPreSubmissionCap } = ledger.budget || {};
  if (![clothsyAllocation, plannedJudgeAndContingencyReserve, selfImposedPreSubmissionCap]
    .every((n) => Number.isSafeInteger(n) && n >= 0) || !Array.isArray(ledger.entries)) {
    throw new Error('Expected a ledger with entries, allocation, evaluation cap and reserve.');
  }
  const limit = Math.min(selfImposedPreSubmissionCap, clothsyAllocation - plannedJudgeAndContingencyReserve);
  return Math.max(0, limit - ledger.entries.length);
}

function printPlan(cases, evaluationSet, ledger) {
  console.log('DRY RUN — no try-on requests made; zero Clothsy credits spent.');
  console.log(`Evaluation cases selected: ${cases.length}`);
  for (const testCase of cases) {
    console.log(`- ${testCase.key}: ${testCase.sample.label} × ${testCase.garment.title}`);
    console.log(`  purpose: ${testCase.purpose}`);
    console.log(`  focus: ${testCase.garment.rubricFocus}`);
    console.log(`  person: ${testCase.sample.url}`);
    console.log(`  garment: ${testCase.garment.imageUrl}`);
  }
  console.log(`Remaining evaluation attempts in local ledger: ${remainingAttempts(ledger)} (not a provider balance).`);
  console.log(`Visual rubric dimensions: ${Object.keys(evaluationSet.visualRubric || {}).join(', ')}`);
  console.log('Live requests require explicit approval and a named case. Reconcile the provider balance before each batch.');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(usage());
    return;
  }

  const evaluationSet = await readJson(args.evalSet);
  const { cases, errors } = expandCases(evaluationSet, args.cases);
  if (errors.length) {
    for (const error of errors) console.error(`evaluation-set error: ${error}`);
    process.exitCode = 1;
    return;
  }
  if (!cases.length) {
    console.error('No evaluation cases selected.');
    process.exitCode = 1;
    return;
  }

  if (!args.live) {
    printPlan(cases, evaluationSet, await readJson(args.ledger));
    return;
  }

  if (!args.cases?.length) throw new Error('Live evaluation requires an explicit --case=<key>.');
  // Reserve before sending: a timeout or interrupted CLI may still cost a credit.
  const lock = `${args.ledger}.lock`;
  const handle = await fs.open(lock, 'wx');
  try {
    const ledger = await readJson(args.ledger);
    const requested = Math.min(cases.length, args.maxRequests);
    if (requested > remainingAttempts(ledger)) {
      throw new Error(`Requested ${requested} attempts but only ${remainingAttempts(ledger)} remain in the evaluation budget.`);
    }
    if (ledger.entries.some((entry) => entry.creditAccounting?.clothsyCreditSpentEstimate == null)) {
      throw new Error('Reconcile the uncertain credit entry in the ledger before another live request.');
    }
    await runLive(args, cases, evaluationSet, ledger);
  } finally {
    await handle.close();
    await fs.unlink(lock);
  }
}

async function runLive(args, cases, evaluationSet, ledger) {
  console.log(`LIVE evaluation against ${args.target}`);
  console.log(`Estimated Clothsy credit cap for this invocation: ${args.maxCredits}`);
  console.log(`Provider-rendering request cap for this invocation: ${args.maxRequests}`);
  const entries = [];
  let spent = 0;
  let stoppedByCap = false;

  for (const testCase of cases) {
    if (spent >= args.maxCredits || entries.length >= args.maxRequests) {
      stoppedByCap = true;
      break;
    }
    console.log(`running ${testCase.key}…`);
    const payload = requestPayload(testCase, evaluationSet);
    ledger.entries.push({
      caseKey: testCase.key,
      recordedAt: new Date().toISOString(),
      target: args.target,
      response: { status: 'pending' },
      creditAccounting: { clothsyCreditSpentEstimate: null, basis: 'Request reserved; reconcile if interrupted.' },
    });
    await saveLedger(args.ledger, ledger);
    const response = await postEvaluationCase(args.target, payload);
    const entry = entryFor(testCase, args.target, response);
    ledger.entries[ledger.entries.length - 1] = entry;
    await saveLedger(args.ledger, ledger);
    entries.push(entry);
    spent += entry.creditAccounting.clothsyCreditSpentEstimate ?? 0;
    console.log(
      `  ${entry.response.status}: http=${entry.response.httpStatus ?? 'n/a'} provider=${entry.response.provider ?? 'none'} cached=${entry.response.cached} upstreamLatencyMs=${entry.response.upstreamLatencyMs ?? 'n/a'} estimatedCreditDelta=${entry.creditAccounting.clothsyCreditSpentEstimate}`,
    );
    if (!['success', 'cache_hit'].includes(entry.response.status)) break;
  }

  console.log(`Recorded ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'} in ${args.ledger}`);
  console.log(`Ledger estimated credits spent recorded: ${ledger.budget.creditsSpentRecorded}`);
  if (stoppedByCap) {
    console.log('Stopped before the remaining selected cases because an invocation cap was reached. Cached entries do not count toward the Clothsy credit cap, but every request counts toward the request cap.');
  }

  const failures = entries.filter((entry) => !['success', 'cache_hit'].includes(entry.response.status));
  if (failures.length) {
    console.log(`Non-Clothsy-success entries recorded: ${failures.map((entry) => entry.caseKey).join(', ')}`);
    process.exitCode = 2;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
