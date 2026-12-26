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
export const BREAK_THE_FEED_KEY = "";

export const BREAK_THE_FEED_BADGE_SRC = "https://api.mindcase.co/badge.js";

export interface MindcaseBadgeWindow {
  mindcase?: {
    badge?: boolean;
    start?: () => void;
    finish?: () => void;
  };
}

/** Fire the contest "main action started" event, if the badge is loaded. */
export function mindcaseStart() {
  if (typeof window === "undefined") return;
  (window as MindcaseBadgeWindow).mindcase?.start?.();
}

/** Fire the contest "result received" event, if the badge is loaded. */
export function mindcaseFinish() {
  if (typeof window === "undefined") return;
  (window as MindcaseBadgeWindow).mindcase?.finish?.();
}
