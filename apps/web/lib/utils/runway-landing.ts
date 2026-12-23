import { runwaySessionPlayerId } from "./runway";
import type { RunwayAcquisition } from "./runway-acquisition";

const TRACK_PREFIX = "onpoint_runway_landing:";
const sentKeys = new Set<string>();

function trackKey(acquisition: RunwayAcquisition | null): string {
  const parts = acquisition
    ? [acquisition.source, acquisition.campaign, acquisition.creative].map((value) => value || "unknown")
    : ["organic"];
  return `${TRACK_PREFIX}${parts.join(":")}`;
}

export function trackRunwayLanding(acquisition: RunwayAcquisition | null): boolean {
  if (typeof window === "undefined") return false;
  const key = trackKey(acquisition);
  if (sentKeys.has(key)) return false;
  sentKeys.add(key);
  let storageAlreadySent = false;
  try {
    storageAlreadySent = Boolean(sessionStorage.getItem(key));
    if (!storageAlreadySent) sessionStorage.setItem(key, String(Date.now()));
  } catch {
    storageAlreadySent = false;
  }
  if (storageAlreadySent) return false;
  const body = JSON.stringify({
    playerId: runwaySessionPlayerId(),
    ...(acquisition ? { acquisition } : {}),
  });
  void fetch("/api/runway/landing", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => undefined);
  return true;
}
