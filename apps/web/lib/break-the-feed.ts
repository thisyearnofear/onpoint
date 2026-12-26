/**
 * Break the Feed (Mindcase contest) badge integration config.
 *
 * The badge is how Mindcase counts verified users for the contest:
 * a small fixed "Built with Mindcase" iframe in the bottom-right corner,
 * plus `window.mindcase.start()` / `window.mindcase.finish()` calls when a
 * person starts the main action and gets their result. Only users counted
 * after the badge is live count toward the leaderboard, so this key must be
 * filled in as soon as the entry is submitted (the key is issued after the
 * X sign-in at https://mindcase.co/break-the-feed).
 *
 * The key is not a secret — it ships in the page source of every entry.
 * An empty key disables the integration entirely (no script, no events).
 */
export const BREAK_THE_FEED_KEY = "52430954e72041529a40e0108a1062b6";

export const BREAK_THE_FEED_BADGE_SRC = "https://api.mindcase.co/badge.js";

export interface MindcaseBadgeWindow {
  mindcase?: {
    badge?: boolean;
    start?: () => void;
    finish?: () => void;
  };
}

/**
 * Event queueing: a player can start a round within seconds of first paint,
 * before the badge script (loaded afterInteractive) has finished executing.
 * An event fired into the void means that player never counts — Mindcase
 * requires BOTH start and finish. Calls are therefore queued when the API
 * isn't up yet and flushed, in order (start always before finish), by a
 * short poller once window.mindcase appears.
 */
let pendingStart = false;
let pendingFinish = false;
let flushTimer: ReturnType<typeof setInterval> | null = null;
let flushAttempts = 0;

const MAX_FLUSH_ATTEMPTS = 60; // ~15s at 250ms — beyond that the script failed to load

function mindcaseApi() {
  if (typeof window === "undefined") return undefined;
  return (window as MindcaseBadgeWindow).mindcase;
}

function flushMindcaseQueue() {
  const api = mindcaseApi();
  if (!api?.start || !api?.finish) return false;
  if (pendingStart) {
    api.start();
    pendingStart = false;
  }
  if (pendingFinish) {
    api.finish();
    pendingFinish = false;
  }
  return true;
}

function ensureFlushPoller() {
  if (flushTimer || typeof window === "undefined") return;
  flushTimer = setInterval(() => {
    flushAttempts += 1;
    const apiPresent = flushMindcaseQueue();
    if (apiPresent || flushAttempts >= MAX_FLUSH_ATTEMPTS || (!pendingStart && !pendingFinish)) {
      if (flushTimer) clearInterval(flushTimer);
      flushTimer = null;
      flushAttempts = 0;
    }
  }, 250);
}

/** Fire the contest "main action started" event; queued if the badge isn't loaded yet. */
export function mindcaseStart() {
  if (typeof window === "undefined") return;
  const api = mindcaseApi();
  if (api?.start) {
    api.start();
  } else {
    pendingStart = true;
    ensureFlushPoller();
  }
}

/** Fire the contest "result received" event; queued if the badge isn't loaded yet. */
export function mindcaseFinish() {
  if (typeof window === "undefined") return;
  const api = mindcaseApi();
  if (api?.finish) {
    // Ordering guarantee: if a start is still queued, flush it first so the
    // pair always arrives start-then-finish.
    if (pendingStart) flushMindcaseQueue();
    api.finish();
  } else {
    pendingFinish = true;
    ensureFlushPoller();
  }
}

/** Test hook — reset module queue state between tests. */
export function resetMindcaseQueueForTests() {
  pendingStart = false;
  pendingFinish = false;
  if (flushTimer) clearInterval(flushTimer);
  flushTimer = null;
  flushAttempts = 0;
}
