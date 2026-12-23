/**
 * Runway "the fix" (ADR 0022 §1.4). Picks one live OnPoint look, listing,
 * or Mindcase-sourced real product that would have scored higher.
 *
 * Order: live looks tagged like (theme.tags ∪ fixTags) → live physical
 * listings tagged likewise → the cached daily Mindcase product rail (real
 * retail product, outbound through a measured click) → style-board outfit
 * matched on the same tags (inspiration, not inventory) → most recent live
 * look. Returns null on unavailability — never throws into the game.
 */

const logger = require('../logger');
const { getSql } = require('../db');
const { keyToUrl, listingImageUrl } = require('../r2');
const { newShareId } = require('../share-attribution');
const { logFunnelEvent } = require('../funnel');
const { webBaseUrl } = require('../agent-commerce');
const { pickStyleFix } = require('./style-board');
const mindcaseDaily = require('./mindcase-daily');

const API_PUBLIC_BASE = (process.env.PUBLIC_BASE_URL || 'https://api.onpoint.famile.xyz').replace(/\/$/, '');
const FIX_TOKEN_STOP = new Set(['casual', 'fashion', 'outfit', 'style', 'streetwear', 'event']);

function recordShare(metadata) {
  // Mirrors recordLookEvent in routes/agent-looks.js so summarizeShareFunnel
  // counts the share (event_type 'look_share', metadata.shareId non-null).
  logFunnelEvent(null, {
    eventType: 'look_share',
    source: 'runway',
    visitorHash: 'runway',
    metadata,
  });
}

function productTokens(values) {
  return [...new Set((values || [])
    .flatMap((value) => String(value || '').toLowerCase().split(/[^a-z0-9]+/))
    .filter((token) => token.length >= 4 && !FIX_TOKEN_STOP.has(token)))];
}

function pickMindcaseProduct(products, { theme, want }) {
  if (!Array.isArray(products) || !products.length) return null;
  const tokens = productTokens([theme?.id, theme?.name, ...(want || [])]);
  if (!tokens.length) return null;
  return products.find((product) => {
    const title = ` ${String(product.title || '').toLowerCase()} `;
    return tokens.some((token) => title.includes(token));
  }) || null;
}

async function findMindcaseProductFix({ theme, want, channel, personaKey, roundId }) {
  try {
    const bundle = await mindcaseDaily.getDailyTrendBundle({ maxWaitMs: 0 });
    if (!bundle?.products?.length) return null;
    // The rail is theme-specific. Do not reuse it for explicit/replay themes
    // unless the product title itself overlaps the requested vocabulary.
    const product = bundle.themeId === theme?.id
      ? bundle.products[0]
      : pickMindcaseProduct(bundle.products, { theme, want });
    if (!product) return null;
    const qs = new URLSearchParams({
      from: 'runway',
      theme: theme?.id || '',
      judge: personaKey || '',
      ...(roundId ? { roundId } : {}),
    });
    const path = `/api/runway/products/${product.id}/click?${qs.toString()}`;
    return {
      kind: 'product',
      title: product.title,
      merchant: product.merchant,
      price: product.price,
      imageUrl: product.imageUrl,
      url: channel === 'direct' ? path : `${API_PUBLIC_BASE}${path}`,
      productId: product.id,
    };
  } catch (err) {
    logger.warn('runway mindcase product fix failed', { component: 'runway', error: err.message });
    return null;
  }
}

async function findFix({ theme, fixTags, channel = 'imessage', personaKey, roundId }) {
  const want = [...new Set([...(theme?.tags || []), ...(fixTags || [])])];
  const shareId = newShareId();
  const web = webBaseUrl();
  const track = `&from=runway&theme=${theme?.id || ''}&judge=${personaKey || ''}`;

  let sql = null;
  try {
    sql = getSql();
  } catch {
    sql = null;
  }

  if (sql && want.length) {
    try {
      const looks = await sql`
        SELECT slug, title, cover_image_key
        FROM agent_looks
        WHERE status = 'live' AND tags && ${want}
        ORDER BY updated_at DESC
        LIMIT 1
      `;
      if (looks.length) {
        const look = looks[0];
        const url = `${web}/look/${look.slug}?sid=${shareId}&utm_source=${channel}${track}`;
        recordShare({ lookSlug: look.slug, shareId, channel, actor: 'runway' });
        return {
          kind: 'look',
          title: look.title || look.slug,
          imageUrl: keyToUrl(`looks/${look.slug}/collage-latest.webp`) || keyToUrl(look.cover_image_key),
          url,
          shareId,
        };
      }

      const listings = await sql`
        SELECT l.id, l.curator_slug, l.title, l.photo_keys, k.official_image_key
        FROM listings l
        INNER JOIN curators c ON l.curator_slug = c.slug
        LEFT JOIN kit_skus k ON l.sku_id = k.id
        WHERE l.status = 'live'
          AND l.inventory_type = 'physical'
          AND l.tags && ${want}
        ORDER BY l.created_at DESC
        LIMIT 1
      `;
      if (listings.length) {
        const l = listings[0];
        // ?item= so the storefront opens on this listing — without it the fix
        // lands on an unfiltered shelf and "Get it" is a wrong promise.
        const url = `${web}/s/${l.curator_slug}?item=${l.id}&sid=${shareId}&utm_source=${channel}${track}`;
        recordShare({ lookSlug: null, shareId, channel, actor: 'runway', listingId: l.id });
        return {
          kind: 'listing',
          title: l.title || 'A live listing',
          imageUrl: listingImageUrl({ photoKeys: l.photo_keys, officialImageKey: l.official_image_key }),
          url,
          shareId,
        };
      }
    } catch (err) {
      logger.warn('runway inventory fix lookup failed', { component: 'runway', error: err.message });
    }
  }

  const productFix = await findMindcaseProductFix({ theme, want, channel, personaKey, roundId });
  if (productFix) return productFix;

  try {
    // No live match: fall back to a theme-matched style-board outfit before
    // the generic most-recent-look fallback. Inspiration, not inventory.
    const outfit = pickStyleFix({ theme, fixTags });
    if (outfit) {
      // Web surface uses relative URLs — always hits the same origin the
      // player is on, immune to WEB_BASE_URL pointing at a stale domain.
      const onWeb = channel === 'direct';
      const url = onWeb
        ? `/?tab=outfits&pick=${outfit.id}&sid=${shareId}&utm_source=${channel}${track}`
        : `${web}/?tab=outfits&pick=${outfit.id}&sid=${shareId}&utm_source=${channel}${track}`;
      recordShare({ shareId, channel, actor: 'runway', outfitId: outfit.id });
      return {
        kind: 'inspiration',
        title: outfit.title,
        imageUrl: onWeb ? `/demo/outfits/${outfit.id}.webp` : `${web}/demo/outfits/${outfit.id}.webp`,
        url,
        shareId,
      };
    }

    if (sql) {
      const recent = await sql`
        SELECT slug, title, cover_image_key
        FROM agent_looks
        WHERE status = 'live'
        ORDER BY updated_at DESC
        LIMIT 1
      `;
      if (recent.length) {
        const look = recent[0];
        const url = `${web}/look/${look.slug}?sid=${shareId}&utm_source=${channel}${track}`;
        recordShare({ lookSlug: look.slug, shareId, channel, actor: 'runway' });
        return {
          kind: 'look',
          title: look.title || look.slug,
          imageUrl: keyToUrl(`looks/${look.slug}/collage-latest.webp`) || keyToUrl(look.cover_image_key),
          url,
          shareId,
        };
      }
    }
    return null;
  } catch (err) {
    logger.warn('runway fix lookup failed', { component: 'runway', error: err.message });
    return null;
  }
}

module.exports = { findFix };
