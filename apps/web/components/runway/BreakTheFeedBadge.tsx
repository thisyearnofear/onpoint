"use client";

import Script from "next/script";
import { BREAK_THE_FEED_BADGE_SRC, BREAK_THE_FEED_KEY } from "@/lib/break-the-feed";

/**
 * Loads the Mindcase Break the Feed badge on the Runway main-action surfaces
 * (/runway, /runway/play, /runway/r/[roundId]). The badge renders its own
 * fixed bottom-right iframe and exposes window.mindcase.start/finish, which
 * the round state machine calls when a round starts and a verdict lands.
 *
 * Renders nothing until the entry key is filled in — see lib/break-the-feed.ts.
 */
export function BreakTheFeedBadge() {
  if (!BREAK_THE_FEED_KEY) return null;
  return <Script src={BREAK_THE_FEED_BADGE_SRC} data-key={BREAK_THE_FEED_KEY} strategy="afterInteractive" />;
}
