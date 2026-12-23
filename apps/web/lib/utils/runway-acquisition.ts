/**
 * Client helpers for campaign attribution on the Runway funnel.
 * `/runway?src=tiktok&camp=breakthefeed` is captured for the browser tab and
 * sent with the round-start request so bio traffic can be separated from
 * organic product sharing. Values are deliberately small, lowercase slugs.
 */

export interface RunwayAcquisition {
  source?: string;
  campaign?: string;
  creative?: string;
}

interface SearchParamReader {
  get(name: string): string | null;
}

const STORAGE_KEY = "onpoint_runway_acquisition";
const VALUE_RE = /^[a-z0-9][a-z0-9._-]*$/;

function cleanValue(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = value.trim().toLowerCase();
  if (!cleaned || cleaned.length > maxLength || !VALUE_RE.test(cleaned)) return undefined;
  return cleaned;
}

function firstValid(input: Record<string, unknown>, keys: string[], maxLength: number): string | undefined {
  for (const key of keys) {
    const value = cleanValue(input[key], maxLength);
    if (value) return value;
  }
  return undefined;
}

/** Normalize alias spelling (`src`/`utm_source`) into the API's canonical shape. */
export function normalizeRunwayAcquisition(input: Record<string, unknown> | null | undefined): RunwayAcquisition | null {
  if (!input || typeof input !== "object") return null;
  const source = firstValid(input, ["source", "src", "utm_source"], 40);
  const campaign = firstValid(input, ["campaign", "camp", "utm_campaign"], 64);
  const creative = firstValid(input, ["creative", "content", "utm_content"], 64);
  const out: RunwayAcquisition = {
    ...(source ? { source } : {}),
    ...(campaign ? { campaign } : {}),
    ...(creative ? { creative } : {}),
  };
  return Object.keys(out).length ? out : null;
}

export function acquisitionFromSearchParams(params: SearchParamReader | null | undefined): RunwayAcquisition | null {
  if (!params) return null;
  return normalizeRunwayAcquisition({
    source: params.get("src") || params.get("utm_source") || undefined,
    campaign: params.get("camp") || params.get("utm_campaign") || undefined,
    creative: params.get("creative") || params.get("utm_content") || undefined,
  });
}

export function storeRunwayAcquisition(acquisition: RunwayAcquisition): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ ...acquisition, capturedAt: Date.now() }));
  } catch {
    /* attribution must never block play */
  }
}

/** Persist acquisition from a landing URL for the rest of this browser tab. */
export function captureRunwayAcquisition(params: SearchParamReader | null | undefined): RunwayAcquisition | null {
  const acquisition = acquisitionFromSearchParams(params);
  if (acquisition) storeRunwayAcquisition(acquisition);
  return acquisition;
}

export function readStoredRunwayAcquisition(): RunwayAcquisition | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return normalizeRunwayAcquisition(JSON.parse(raw) as Record<string, unknown>);
  } catch {
    return null;
  }
}
