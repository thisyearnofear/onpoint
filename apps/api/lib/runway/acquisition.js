/**
 * Campaign acquisition normalization for Runway funnel events.
 * Values are user-controlled, so only short lowercase slug-ish strings are
 * accepted. Canonical output keys are source/campaign/creative.
 */

const VALUE_RE = /^[a-z0-9][a-z0-9._-]*$/;

function clean(value, maxLength) {
  if (typeof value !== 'string') return undefined;
  const cleaned = value.trim().toLowerCase();
  if (!cleaned || cleaned.length > maxLength || !VALUE_RE.test(cleaned)) return undefined;
  return cleaned;
}

function firstValid(input, keys, maxLength) {
  for (const key of keys) {
    const value = clean(input[key], maxLength);
    if (value) return value;
  }
  return undefined;
}

function normalizeRunwayAcquisition(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const source = firstValid(input, ['source', 'src', 'utm_source'], 40);
  const campaign = firstValid(input, ['campaign', 'camp', 'utm_campaign'], 64);
  const creative = firstValid(input, ['creative', 'content', 'utm_content'], 64);
  const out = {
    ...(source ? { source } : {}),
    ...(campaign ? { campaign } : {}),
    ...(creative ? { creative } : {}),
  };
  return Object.keys(out).length ? out : null;
}

function acquisitionMetadata(acquisition) {
  const normalized = normalizeRunwayAcquisition(acquisition);
  if (!normalized) return {};
  return {
    ...(normalized.source ? { acquisitionSource: normalized.source } : {}),
    ...(normalized.campaign ? { acquisitionCampaign: normalized.campaign } : {}),
    ...(normalized.creative ? { acquisitionCreative: normalized.creative } : {}),
  };
}

module.exports = { normalizeRunwayAcquisition, acquisitionMetadata };
