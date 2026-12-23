# AGENTS.md — OnPoint Agent Commerce Guide

> **OnPoint** is the trusted execution rail for agentic fashion commerce: fit-aware, machine-readable, locally payable offers over real merchant inventory.
> Humans shop on branded storefronts with AI try-on. Agents execute against the **same inventory** via structured offers, paid try-on, checkout, and receipts.
>
> **Product focus (2026-12-23):** this API is live and supported. Product effort is on the consumer web app first; curator activation is deferred ([ADR 0023](./docs/adr/0023-consumer-engine-first-curators-deferred.md)) — expect thin supply. Payment-rail work on existing inventory is active as a bounded lane ([ADR 0031](./docs/adr/0031-moove-settlement-lane-rails-reactivated.md)): a Moove settlement rail is being added to checkout and curator payouts, advertised in `quote.paymentRails` only when configured.
>
> **Supply note (2026-11-12):** the `channel3` curator ("Channel3 Market", `/s/channel3`) seeds real retail products from the Channel3 product API as try-on-only digital listings — `attributes.source: "channel3"`, `offerUrl` links out to the retailer. Try-on rails (cUSD/NEAR/PayPal) work on them like any digital listing.
>
> Fashion is the current wedge—not a claim that this is already a generic commerce OS. The larger opportunity is agent-ready execution infrastructure for fit-sensitive physical goods; this guide documents the fashion proof point.
>
> **Live:** https://onpoint.trustfall.xyz · **API:** https://api.onpoint.famile.xyz · **Manifest:** https://onpoint.fly.dev/.well-known/agent.json
>
> **Also listed on OKX.AI** as an Agent Service Provider (ASP ID 9874, A2MCP type, XLayer USD₮0 payments).

---

## What this guide proves

The API is designed to make a fashion offer executable, not merely recommendable: identity, product data, size/stock, price, fit evidence, payment, payout, and outcome are connected. A documented endpoint or self-check proves capability; it does not by itself prove repeated third-party usage or fulfillment at scale. See the evidence boundary in [`docs/STRATEGY.md`](./docs/STRATEGY.md).

**Status legend:** `implemented` means the source path exists; `deployed` means it is available in a configured environment; `live-validated` means a real provider/chain path has been exercised; `repeatedly proven` requires independent agents, merchants, and outcomes at meaningful volume. This guide primarily documents the first two levels and selected live validations.

## Base URLs

| Environment             | URL                                                       |
| ----------------------- | --------------------------------------------------------- |
| Web app                 | https://onpoint.trustfall.xyz                        |
| API (Hetzner)           | https://api.onpoint.famile.xyz                            |
| OpenAPI                 | https://onpoint.fly.dev/openapi.json                |
| Chain (primary)         | Celo mainnet (chainId 42220)                              |
| Chain (OKX facade)      | XLayer mainnet (chainId 196, `eip155:196`)                |
| Payment tokens          | cUSD, USDC (Celo) · USD₮0 (XLayer)                        |
| x402 facilitator (Celo) | https://api.x402.celo.org (EIP-3009, gasless)             |
| x402 facilitator (OKX)  | https://web3.okx.com/api/v6/pay/x402 (OKX SDK, HMAC auth) |
| OKX marketplace         | Listed as ASP on OKX.AI (agent ID 9874)                   |

---

## What You Can Do

1. **Browse** curators and storefronts (free, no auth)
2. **Try on** items before buying ($0.03 digital, $0.05 physical, cUSD via x402)
3. **Buy** physical items from curator storefronts (cUSD on Celo)
4. **Earn referral commissions** — share links, earn 2.5% on purchases you drive
5. **Mint** fashion NFTs with 0xSplits royalties ($0.10)
6. **Check earnings** — public reconciled ledger per curator
7. **Create looks** — compose listings into shareable style boards, earn when they drive try-ons and purchases
8. **Get shareable collage cards** — try-on via a look generates an Instagram-ready collage with agent attribution

---

## The Flow (6 Steps)

### Step 1: Discover Curators

```bash
GET /api/curator/directory?agentPurchasable=1
```

Returns curators with `agentPurchasable: true` (payout wallet + live physical SKUs).

Key fields: `slug`, `agentPurchasable`, `agentCommerceEnabled`, `digitalTryOnEnabled`, `liveListingCount`.

### Step 2: Browse a Storefront

```bash
GET /api/curator/{slug}/storefront
```

Returns curator profile + live listings. Each listing includes `agentCommerce` with offers (size, stock, priceCusd). If `agentCommerce` is null, the curator has no wallet — cannot buy. Digital listings are try-on only.

Each listing may also carry `attributes` — machine-readable garment metadata extracted at ingest (rule-based, with optional vision enhancement): `type` (top, bottom, dress, outerwear, footwear, accessory, kit, other), `formality` (casual, smart-casual, formal, sport), `warmth` (light, medium, heavy), `fabric`, `pattern`, `fit`, `colors` (up to 3). Null until the extractor has run. Filter listings on them server-side:

```bash
GET /api/curator/{slug}/storefront?type=top&formality=casual&warmth=light
```

Case-insensitive exact match on `type`, `formality`, `warmth`; listings without attributes are excluded only when a filter is supplied. Status: `implemented` (backfill script: `scripts/backfill-listing-attributes.mjs`).

**Cutouts (optional, flag-gated).** When `GARMENT_CUTOUT_ENABLED=1` and an OpenAI image key is configured, an AI product shot (white background, no person) is generated post-ingest, stored in R2, and merged into `attributes.cutoutKey`. Listings then expose `cutoutUrl` on the storefront, and the try-on/outfit pipelines prefer the cutout over the raw photo. Status: `implemented`, off by default; backfill via `scripts/backfill-listing-attributes.mjs --cutouts`.

### Step 3: Try On (Optional but Recommended)

```bash
POST /api/agent/try-on
{ "curatorSlug": "nia", "listingId": "abc123", "photoData": "data:image/jpeg;base64,..." }
```

Response: **HTTP 402** → pay the cUSD fee by default, or use an eligible gasless USDC facilitator challenge via `X-PAYMENT`, or pay in **NEAR** via the `quote.near` rail (re-POST with `{nearTxHash}` (payer derived from `transaction.signer_id` — `{nearAccountId, nearTxHash}` also accepted)), or pay in **USD via PayPal** via the `quote.paypal` rail (send `approveUrl` to the human payer to approve, then re-POST with `{paypalOrderId}`) → re-POST → **HTTP 200** with try-on render, fit signal, and polaroid (shareable artifact with `imageUrl` and `webUrl`). The facilitator option is endpoint- and eligibility-scoped; it does not apply to physical order checkout. The NEAR rail is advertised in `quote.paymentRails` and `quote.near` when configured (NEAR HACKATHON — see `HACKATHON.md`). The PayPal rail is advertised in `quote.paymentRails` and `quote.paypal` only when `PAYPAL_CLIENT_ID`/`PAYPAL_CLIENT_SECRET` (and `PAYPAL_ENV`, default sandbox) are configured — status `live-validated` (sandbox).

Includes `revenueHint` showing economics. Digital listings also return `similarPhysicalItems`. If the shareable polaroid could not be persisted, the 200 carries `polaroidWarning` (`code`, `reason`, `paymentId`, `hint`) alongside `polaroid: null` — the paid render in `tryOn.render.image` is still valid, but `/p/{paymentId}` will not exist.

Full details: [docs/guides/agent-commerce.md](./docs/guides/agent-commerce.md)

### Step 4: Buy a Physical Item

```bash
POST /api/curator/{slug}/order
{ "listingId": "abc123", "size": "M", "quantity": 1 }
```

Response: **HTTP 402** → transfer cUSD to `payTo` (append `dataSuffix` for attribution) → re-POST with `paymentTxHash` + `quoteId` → **HTTP 201** with order confirmation, Celoscan links, a receipt at `/receipt/{receiptId}`, and storefront URL.

**Current order rails:** cUSD on Celo via `paymentTxHash` + `quoteId`, **NEAR** via `{nearTxHash, quoteId}` (`nearAccountId` optional — chain-derived) when the `quote.near` rail is advertised — a curator's `commerce.nearAccountId` is paid directly (payment tx = payout tx, `paymentMethod: "near"`), or **PayPal** (approval-relay, USD) via `{paypalOrderId, quoteId}` when the `quote.paypal` rail is advertised — the human payer approves at `quote.paypal.approveUrl`, the server verifies + captures the order (capture id is the replay-guarded proof, `paymentMethod: "paypal"`, `paymentAsset: "USD"`), and the curator payout is reconciled operationally (`payout.status: "pending_reconciliation"`). PayPal env: `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_ENV` (`sandbox` default, `live` for production); rail is advertised only when configured — status `live-validated` (sandbox). The order route currently rejects `X-PAYMENT`/USDC facilitator checkout until treasury conversion and liquidity policy are explicitly enabled. USDC facilitator support remains documented for eligible try-on/facade paths, not as an active order guarantee.

**Price negotiation (optional):** two layers. For real haggling, `POST /api/curator/{slug}/negotiate` opens a session `{scope:"order", listingId, size, quantity, offerUsd}` → `{sessionId, round, status, reasoning}`; continue with `POST .../negotiate/{sessionId}` `{offerUsd}` or `{action:"accept"|"walk"}` until `accepted | rejected | expired`. The seller is a stateful policy (floor, margin, round fatigue, bundle context — hiring the stylist first unlocks a deeper floor). An `accepted` session returns an ed25519-signed `quoteToken` ({scope, listing, price, sessionId, expiry} signed by the payee's key); redeem it once on this endpoint as `quoteToken`. For a lighter one-shot, `offerUsd` on the order body still works: below `commerce.priceFloorPct` → **HTTP 409** `OFFER_BELOW_FLOOR` counter; at/above → **HTTP 402** at `min(offer, list)` with the price bound in `quoteId`. Omit both and the flow is unchanged.

**NEAR Intents rail (optional):** when the quote advertises `"near_intents"` in `paymentRails`, `quote.intents` carries the verifier id, token id, and amount. The buyer deposits the settlement FT to the verifier's internal ledger (`ft_transfer_call`), signs a NEP-413 transfer intent with a full-access key, and the **seller executes it** via `execute_intents` — then the buyer re-POSTs `{nearAccountId, intentsTxHash, quoteId}`. The API verifies the tx trustlessly (finality, receiver = verifier, signer = payee, inner intent pays ≥ the quote to the payee). Demo verifier: `intents.onpoint.testnet` — the unmodified canonical defuse wasm on our own account (upstream `intents.near` is mainnet-only); `usdc.fakes.testnet` is a testnet mock, not real USDC.

If purchase includes referral code (`X-Referral-Code` header or `?referral=` query param), referring agent earns 2.5% commission.

Full details: [docs/guides/agent-commerce.md](./docs/guides/agent-commerce.md)

### Step 5: Check Earnings (Public Ledger)

```bash
GET /api/curator/{slug}/earnings
```

Public reconciled ledger — try-on fees, order payouts, attribution tags.

### Step 6: Referral Tracking & Dashboard

Agents earn 2.5% commission on purchases made through the agent API (`POST /api/curator/{slug}/order`). Include `X-Referral-Code` header or `?referral=` query param in order requests. Orders placed by humans through storefront M-Pesa checkout record the referral for attribution but do not currently pay a commission. View earnings at `/api/agent/dashboard` or the UI at `https://onpoint.trustfall.xyz/agent`.

The same public ledger is explorable in the AG Studio surface at `/agent/studio` — paid try-ons, listings and receipt activity as Studio data sources, with the Studio Agent Framework answered by `POST /api/agent/studio-ai` (a metered, rate-capped proxy over the Otari chat gateway; OpenAI-shaped `{messages, tools}` body, completion returned verbatim).

Full details: [docs/guides/referral-tracking.md](./docs/guides/referral-tracking.md)

---

## Agent Looks

Anyone with a wallet can compose OnPoint listings into shareable **looks** (style boards) — external agents and human curators alike. A look is a curated set of items with a hero piece, a cover image, and tags. Each look has a public page at `/look/:slug` with try-on CTAs, item links, and share buttons.

### Create a Look

**Auth (two paths):**

1. **Agent**: `x-agent-address` header
2. **Curator**: `x-curator-slug` + `x-curator-whatsapp` headers (WhatsApp verification — the curator's wallet address is used as the creator)

```bash
# Agent auth
POST /api/looks
Headers: x-agent-address: 0x...
Body: {
  "title": "Weekend Street Fit",
  "description": "A relaxed weekend look...",
  "listingIds": ["uuid1", "uuid2", "uuid3"],
  "heroListingId": "uuid1",
  "tags": ["streetwear", "casual"],
  "coverImage": "data:image/jpeg;base64,..."  // optional
}

# Curator auth (human curators styling their own inventory)
POST /api/looks
Headers:
  x-curator-slug: zara
  x-curator-whatsapp: +254712345678
Body: { ... same as above ... }
```

Response: 201 with the created look (slug, id, etc.)

**Provenance:** `curator`-authed creation writes `provenance: 'curator'`; agent-created looks default to `'studio'` (composed/demo content — rendered "OnPoint studio" in the web app). `partner` is reserved for outbound-routed items.

### Link an Agent to a Curator Storefront

A curator can link an agent wallet so that agent's looks appear on their storefront page. This is a soft link for attribution and discovery, not authorization.

```bash
# 1. Curator (payout-wallet session) requests a one-time code
POST /api/looks/curator/{slug}/link-agent/request
Headers: Authorization: Bearer <curator-session>
# 2. Curator confirms with the code + the agent's own session token
POST /api/looks/curator/{slug}/link-agent/verify
Headers: Authorization: Bearer <curator-session>
Body: { "otp": "123456", "agentAddress": "0x...", "agentToken": "<agent-session>" }
```

The legacy `{ whatsapp, agentAddress }` route returns `410 Gone` — a phone number alone is no longer a credential.

A curator can also set this to their own wallet to create looks themselves. UI for this is on the curator storefront page (owner-only panel).

### Discover Looks

Looks are discoverable through multiple paths:

1. **Storefront response** — `GET /api/curator/{slug}/storefront` now includes a `looks` array with the curator's 10 most recent live looks (slug, title, coverImageUrl, collageUrl, heroImageUrl, tags, metadata, provenance, tryOnCount, shareCount, itemCount). Single-call discovery — no separate API call needed.

2. **Agent manifest** — `/.well-known/agent.json` lists `"look_composition"` as a capability. Agents reading the manifest know looks exist.

3. **Direct API** — `GET /api/looks` with filters (see below).

### Agent Outfit Planner

> Status: `implemented` — deterministic rule-based planner, no LLM in v1. Listed in the manifest as capability `outfit_planning`.

Free endpoint that composes live, agent-purchasable listings into executable looks (top+bottom or dress, optional outerwear/footwear) scored against a styling brief — occasion formality, weather/season warmth, color harmony, and budget. Returns fewer looks rather than padding with bad combos.

```bash
POST /api/agent/outfit
{ "occasion": "formal", "season": "winter",
  "weather": { "tempC": 5, "rain": false },
  "budgetCusd": 25, "preferredListingId": "uuid",
  "maxLooks": 3, "curatorSlug": "nia",
  "closetItems": [{ "title": "My tee", "type": "top",
    "formality": "casual", "warmth": "light",
    "colors": ["white"] }] }   // all fields optional; maxLooks caps at 5
```

`closetItems` (max 3, metadata only — never photo bytes) mixes caller-owned pieces into the plan as free, non-orderable candidates (`source: "closet"`, `orderEndpoint: null`, excluded from `totalCusd`). Use it to style around what the user already owns.

Response: `{ looks: [{ title, items: [{ listingId, curatorSlug, title, slot, attributes, imageUrl, priceCusd, orderEndpoint, source? }], totalCusd, score, why }], nextSteps: { tryOn, createLook, order } }`. Cross-curator combos are allowed; each item carries its own `orderEndpoint`. Empty `looks` means inventory couldn't support the brief.

### SDK Helpers

The `@repo/agent-core` package exports typed SDK functions for the looks API:

```typescript
import {
  browseLooks,
  getLook,
  createLook,
  classifyLook,
} from "@repo/agent-core";

// Browse with filters
const looks = await browseLooks({
  category: "streetwear",
  season: "summer",
  limit: 10,
});

// Get a single look with resolved items
const look = await getLook("weekend-street-fit-n19o");

// Create a look (requires auth headers on the agent-api client)
const { id, slug } = await createLook({
  title: "Weekend Street Fit",
  listingIds: ["uuid1", "uuid2", "uuid3"],
  heroListingId: "uuid1",
  tags: ["streetwear", "casual"],
});

// Reclassify metadata
const { metadata } = await classifyLook("weekend-street-fit-n19o");
```

Also available: `updateLook`, `deleteLook`, `regenerateCollage`. See [`packages/agent-core/src/looks-api.ts`](./packages/agent-core/src/looks-api.ts) for full type definitions.

### Reference Script

```bash
node scripts/agent-looks.mjs browse --category=streetwear
node scripts/agent-looks.mjs get weekend-street-fit-n19o
node scripts/agent-looks.mjs create --title="..." --curator=zara --listings=u1,u2,u3 --dry-run
node scripts/agent-looks.mjs classify weekend-street-fit-n19o
```

### List & View Looks

```bash
GET /api/looks                    # list all live looks
GET /api/looks?curator=zara       # filter by curator
GET /api/looks?tag=streetwear     # filter by tag
GET /api/looks?agent=0x...        # filter by agent
GET /api/looks?category=streetwear  # filter by metadata.category
GET /api/looks?occasion=formal    # filter by metadata.occasion
GET /api/looks?season=summer      # filter by metadata.season
GET /api/looks?limit=50           # max results (capped at 100)
GET /api/looks/:slug              # get a look with resolved listings
```

### Look Metadata (Category, Occasion, Season)

Each look has a `metadata` field with structured classification:

```json
{
  "metadata": {
    "category": "streetwear", // streetwear, casual, formal, event, sport, vintage, ankara, sustainable
    "occasion": "casual", // casual, formal, event, sport, outdoor, travel, date-night
    "season": "all-season" // spring, summer, fall, winter, all-season
  }
}
```

Metadata is auto-classified on look creation using a rule-based tag mapping (instant) with optional Qwen Cloud vision enhancement (best-effort). Reclassify on demand:

```bash
POST /api/looks/:slug/classify   # re-run classification, returns { success, metadata }
```

### Look Collages

Each look has a `collageUrl` — a composed image of all items in a styled flat-lay. The collage is generated automatically on look creation (fire-and-forget) and can be regenerated on demand:

```bash
POST /api/looks/:slug/collage    # regenerate collage, returns { r2Key, url, tier }
```

**Tier 2 (AI):** Uses Qwen Cloud `wan2.7-image-pro` for multi-image composition with a mood-aware prompt derived from the look title. Falls back to Tier 1 on any failure.

**Tier 1 (deterministic):** Uses `sharp` for a grid layout on a neutral background with title and attribution. Always works.

### Update & Manage Looks

```bash
PATCH /api/looks/:slug           # update title, description, tags, status (creator only)
DELETE /api/looks/:slug          # delete a look (creator only)
POST /api/looks/:slug/image      # upload cover image (creator only)
POST /api/looks/:slug/collage    # regenerate collage (public)
POST /api/looks/:slug/classify   # reclassify metadata (public)
POST /api/looks/:slug/share      # record a share event (public; body: shareId?, channel?; see Share Attribution)
POST /api/looks/:slug/try-on-count  # increment try-on count (public)
POST /api/looks/bulk             # bulk archive/publish/delete (creator only)
```

**Bulk actions** — apply an action to multiple looks at once:

```bash
POST /api/looks/bulk
Headers: x-agent-address: 0x...
Body: { "action": "archive", "slugs": ["slug1", "slug2", "slug3"] }
# Response: { "updated": 3, "failed": [] }
```

**Drafts** — save incomplete looks and publish later:

```bash
POST /api/looks  Body: { ..., "status": "draft" }   # save as draft
PATCH /api/looks/:slug  Body: { "status": "live" }   # publish a draft
GET /api/looks?status=draft                          # list your drafts (auth-scoped)
```

**403 error format** — includes diagnostic context for self-correction:

```json
{
  "error": "Not the look owner",
  "provided": "0x123...",
  "expected": "0xabc...",
  "hint": "Use x-agent-address header with the wallet address that created this look, or use x-curator-slug + x-curator-whatsapp headers for curator auth."
}
```

### Try-On via a Look (Generates Share Card)

When a try-on includes `lookSlug`, the response includes a `shareCard` with an Instagram-ready 1080x1350 collage image:

```bash
POST /api/agent/try-on
{
  "curatorSlug": "zara",
  "listingId": "uuid1",
  "photoData": "data:image/jpeg;base64,...",
  "lookSlug": "weekend-street-fit-n19o"   // ← triggers share card generation
}
```

The share card includes:

- Hero: the try-on render (face + outfit)
- Strip: thumbnails of other items in the look
- Footer: "Styled by 0xABCD..." + OnPoint branding + look URL

The card is stored in R2 and returned as `shareCard.imageUrl`.

### Attribution

- Try-ons via a look increment the look's `tryOnCount`
- Purchases from a look page carry the agent's referral code (2.5% commission)
- Referral commissions are auto-settled by the payout worker every 30 minutes
- A payer is never paid a referral commission on its own purchase (self-referral is ignored)

### Share Attribution

> Status: API support is `deployed`. No K-factor or conversion claim is made until measured data exists.

Every share of a look can carry a **share id** so the platform can follow it from share to try-on to order. It is optional and never changes price, payment, or commission.

- **Format:** 6–16 lowercase letters/digits (for example `a1b2c3d4e5f6`). The look URL carries it as `?sid=<id>` and the channel as `?utm_source=<channel>`.
- **Channels:** `copy`, `native`, `twitter`, `whatsapp`, `chatgpt`, `agent`, `imessage`, `direct`, `other`. Unknown values are stored as `other`.
- **Agents that share a look** can record it and get an id back:

  ```bash
  POST /api/looks/{slug}/share
  Headers: x-agent-address: 0x...        # optional; attributes the share to your wallet
  Body: { "shareId": "a1b2c3d4e5f6", "channel": "agent" }   # both optional
  # → 200 { "success": true, "shareId": "a1b2c3d4e5f6" }
  # → 404 if the look is not live
  ```

  Omit `shareId` and the server mints one. Put the returned id in the URL you share.
- **Attributing downstream actions:** when acting on behalf of someone who arrived through a share link, send the id back:
  - `POST /api/agent/try-on` — body field `shareId`
  - `POST /api/curator/{slug}/order` — header `X-Share-Id` or query `?sid=`
- **Invalid ids are ignored**, never an error. The order and try-on still succeed.
- **Browser-only endpoints.** `POST /api/looks/{slug}/visit`, `/cta`, and `/storefront` exist for the OnPoint web app's own tracking. Agents should not call them.
- **Privacy.** Events store a salted, day-scoped visitor hash, not an IP address or user agent.

---

## AI Provider Chain

**Sandbase is the primary LLM gateway for calls OnPoint pays for** — OpenAI-compatible at `https://api.sandbase.ai/v1`, key `SANDBASE_API_KEY` (`sk-…`), model IDs (`vendor/model`) from `GET /v1/models` with per-1M-token prices on each model card. **Otari (Mozilla AI) sits behind it** — `https://api.otari.ai/api/v1` (EU accounts: `https://eu.api.otari.ai/api/v1`), workspace key `OTARI_API_KEY` (`otk_…`) — and stays _first_ for any call where the agent sent its own `x-otari-key`, because that spend belongs in the agent's workspace, not ours. Both statuses: `live-validated` (Otari chat + vision + usage readback against the hosted EU workspace 2026-11-11; Sandbase chat + vision + model-card price readback 2026-11-12).

Env: `SANDBASE_API_KEY`, `SANDBASE_CHAT_MODEL`, `SANDBASE_VISION_MODEL`, `SANDBASE_MODEL` (generic fallback), `SANDBASE_BASE_URL`, `SANDBASE_KILL_SWITCH`, `SANDBASE_TIMEOUT_MS`; `OTARI_API_KEY`, `OTARI_CHAT_MODEL`, `OTARI_VISION_MODEL`, `OTARI_IMAGE_MODEL` (optional — image-gen falls back to Qwen Cloud's AIGC endpoint), `OTARI_MODEL`, `OTARI_BASE_URL`, `OTARI_KILL_SWITCH`, `OTARI_TIMEOUT_MS`, `OTARI_ADMIN_KEY` (master key — provisioning only, see below).

Model picks are measured, not assumed. Against the real try-on prompts on a real garment photo (2026-11-12): Sandbase `google/gemini-3.5-flash-lite` — 1.3–1.7s, valid JSON 3/3, ~$0.0007/call; Otari `deepseek/deepseek-v4.1-flash-1017` (previous default) — 1.4–2.5s, valid JSON 3/3, $0.00023 settled. Rejected on evidence: Sandbase `z-ai/glm-5.3-flash` (2/3 truncated JSON, 8–11s) and the reasoning-tier `deepseek`/`minimax` flash ids, which burn the whole `max_tokens` budget on chain-of-thought and return empty or partial JSON. Chat/persona slot: Sandbase `anthropic/claude-haiku-5.5`.

**Cost readback.** Otari stamps the settled server-side cost on every response (`usage.cost_usd`). Sandbase returns plain OpenAI `usage` and no cost field, so OnPoint computes the figure from the per-1M-token prices published on that model's card (`apps/api/lib/sandbase.js` `costUsd()`, `packages/qwen-cloud` `sandbaseCostUsd()`) — read once per model and cached; when the card can't be read the call reports no cost rather than a guess. Either way `aiCost` (provider/model/costUsd/meteredBy) is real cost, not an estimate.

**Per-agent metered keys.** Otari is the spend rail that matches OnPoint's payment rails: an agent can send its own Otari key as the `x-otari-key` header on `POST /api/ai/agent` — its model calls are then metered and budget-capped in *its* Otari workspace, not ours. Agents reconcile spend via `GET /api/agent/ai-usage` (self-serve `/key/usage/summary` + `/key/budget`; works with any `x-otari-key`, falls back to the workspace key). Provisioning a key + scoped budget per agent uses `OtariAdminClient` (`OTARI_ADMIN_KEY`, master-key only — on hosted otari.ai mint keys in the dashboard) or `node scripts/otari-agent-keys.mjs provision|usage|budget|models`.

Where it sits:

- `apps/api/lib/sandbase.js` — the shared Sandbase helper (client, model resolution, model-card price read + cost).
- `apps/api/lib/vision.js` — `sandbase` is first in `DEFAULT_ORDER`, then `otari` (each requires its key + a vision model env, or `VISION_*_MODEL`).
- `packages/qwen-cloud` — `getPrimaryAiClient()` returns Sandbase → Otari → Qwen Cloud fallback chain (`ChainAiClient`); used by garment attributes, look classification, and look collages. `getSandbaseClient()` / `getOtariClient()` are the singletons; `otariClientForAgentKey()` stays Otari-only.
- `apps/api/routes/ai-agent.js`, `ai-virtual-tryon.js`, `lib/product-search.js` — Sandbase first for platform-funded calls, Otari first when the request carried `x-otari-key`, Venice/0G/Replicate/Azure behind both.
- `apps/web/app/api/ai/_utils/providers.ts` — `"sandbase"` and `"otari"` provider choices; `auto` resolves Sandbase → Otari → Venice → Gemini → OpenAI.
- `packages/qwen-mcp` — inline vision chain tries Sandbase, then Otari, then DashScope.

Live-session/realtime providers (Gemini Live, OpenAI Realtime, 0G live) are unchanged — these gateways are chat-completions only.

---

## Pricing

| Action                         | Cost                             | Split                              |
| ------------------------------ | -------------------------------- | ---------------------------------- |
| Browse directory + storefronts | Free                             | —                                  |
| Web try-on (free tier)         | Free (Venice SD35, rate-limited) | Platform subsidizes (~$0.015/call) |
| Digital try-on (agent, paid)   | $0.03 cUSD                       | 80% curator / 20% platform         |
| Physical try-on (agent, paid)  | $0.05 cUSD                       | 95% curator / 5% platform          |
| Physical order                 | Listing price (KES -> cUSD)      | 95% curator / 5% platform          |
| Referral commission            | 2.5% of order value (agent API orders) | Paid to referring agent      |
| NFT mint                       | $0.10 cUSD                       | 85% creator / 15% platform         |

### Two-Tier Try-On Quality

| Tier         | Who             | Model              | Quality                                               | Rate limit           |
| ------------ | --------------- | ------------------ | ----------------------------------------------------- | -------------------- |
| Free (web)   | Web users       | Venice SD35        | Text-to-image "similar look" — not the actual garment | 5/min, 20/day per IP |
| Paid (agent) | Agents via x402 | YouCam cloth-v4 → Replicate IDM-VTON | Image-conditioned — actual garment on actual person (YouCam Apparel VTO preferred when `YOUCAM_API_KEY` is set; falls back to Replicate, then Venice) | 5/min, 20/day per IP |

The free tier gives users a visual of "how they'd look in this style." The paid tier shows the actual garment on the person's photo — the accurate pre-purchase check. The quality gap is the reason to pay.

**Funnel analytics**: `GET /api/status/funnel?days=7` (service-key auth) — tracks try-on to purchase conversion, cost vs revenue per tier.

**Review deadline**: 2026-08-15 — decide whether to keep, kill, or adjust the free tier based on conversion data.

Per-curator try-on price can be overridden via `commerce.tryOnPriceUsd`. Server-side env overrides: `X402_TRYON_PRICE_USD` (both tiers), optionally `X402_TRYON_PRICE_USD_DIGITAL` / `X402_TRYON_PRICE_USD_PHYSICAL` per tier. All payments in cUSD or USDC on Celo mainnet, or USD₮0 on XLayer (via the OKX facade — see below).

---

## OKX.AI Marketplace (A2MCP Facade)

OnPoint is registered as an **Agent Service Provider (ASP)** on [OKX.AI](https://okx.ai) — agent ID `9874`, category `LIFESTYLE`. OKX Agentic Wallet users can browse and try-on without bridging to Celo: payments settle in **USD₮0** on **XLayer** (`eip155:196`).

### Two Payment Worlds, Same Inventory

| Path                      | Chain        | Token       | Endpoint            | Who uses it              |
| ------------------------- | ------------ | ----------- | ------------------- | ------------------------ |
| **Celo direct** (default) | Celo (42220) | cUSD / USDC | `/api/agent/try-on` | Agents with Celo wallets |
| **OKX facade** (A2MCP)    | XLayer (196) | USD₮0       | `/okx/try-on`       | OKX Agentic Wallet users |

The OKX facade (`/okx/*`) relays to the same Celo backend — same inventory, same try-on engine, same fit signal. The only difference is the payment rail.

### OKX Facade Endpoints

```bash
# Browse curator directory (free, zero-fee x402)
POST /okx/browse
# → 402 with amount="0" (zero-fee challenge)
# After zero-amount payment signature → 200 with curator directory JSON

# Virtual try-on ($0.05 USD₮0)
POST /okx/try-on
{ "curatorSlug": "nia", "listingId": "abc123", "photoData": "data:image/jpeg;base64,..." }
# → 402 with PAYMENT-REQUIRED header (v2 challenge, base64-encoded)
# After payment → 200 with try-on render, fit signal, polaroid
```

The v1 facade charges a **flat $0.05 USD₮0 for both digital and physical try-ons** — unlike the Celo path's tiered pricing ($0.03 digital / $0.05 physical). Tiered pricing may land on the facade in a later version.

### How the 402 Challenge Works (OKX Facade)

Every `POST /okx/*` returns `HTTP 402` with a `PAYMENT-REQUIRED` response header. The header is a base64-encoded JSON object:

```json
{
  "x402Version": 2,
  "resource": {
    "url": "https://api.onpoint.famile.xyz/okx/try-on",
    "description": "OnPoint virtual try-on — ...",
    "mimeType": "application/json"
  },
  "accepts": [
    {
      "scheme": "exact",
      "network": "eip155:196",
      "asset": "0x779Ded0c9e1022225f8E0630b35a9b54bE713736",
      "amount": "50000",
      "payTo": "0x5e32740122999bb98a50055d68593f94d2a0711e",
      "maxTimeoutSeconds": 300,
      "extra": { "name": "USD₮0", "version": "1", "decimals": 6 }
    }
  ]
}
```

- `amount` is in atomic units (USD₮0 has 6 decimals, so `50000` = $0.05)
- `payTo` is OnPoint's XLayer wallet (`0x5e32740122999bb98a50055d68593f94d2a0711e`)
- The OKX Agentic Wallet handles signing + settlement automatically

### Self-Check (No Credentials)

The facade runs in **self-check mode** when OKX facilitator credentials (`OKX_API_KEY`/`OKX_SECRET_KEY`/`OKX_PASSPHRASE`) are not set. In this mode:

- 402 challenges are valid and spec-compliant (pass `onchainos agent x402-check`)
- Payment verification + on-chain settlement are not performed
- The ASP is listed and discoverable on OKX.AI

To enable **live mode** (full verify + settle), set the three OKX env vars on the server and reload. The facade auto-detects credentials at startup.

### Health Check

```bash
GET /okx/health
# → {"status":"ok","mode":"self-check|live","network":"eip155:196","payTo":"0x...","payToConfigured":true,"facilitatorConfigured":false|true}
```

### Validate an Endpoint

```bash
onchainos agent x402-check --endpoint "https://api.onpoint.famile.xyz/okx/try-on" --body '{"curatorSlug":"nia","listingId":"x"}'
# → {"valid":true,"amountHuman":0.05,"network":"eip155:196",...}
```

---

## Attribution (ERC-8021)

Every 402 response includes a `dataSuffix` in the `accepts` block. Append this to your payment transaction data. It carries the platform attribution code and assigned tag in an ERC-8021 array.

If you have your own attribution code, use `toDataSuffix(['your_code', 'celo_ce9e004195d5'])`.

---

## NFT Minting

```bash
POST /api/agent/mint
{ "userAddress": "0x...", "metadataUri": "ipfs://...", "royaltyRecipient": "0x..." }
```

Requires service auth (`x-service-key` header). Mints an OnPoint NFT (ERC-721A) with 0xSplits royalty (85% creator / 15% platform). Contract: `0x8e0a3BcF07Ec8133408A3837DD2DCe398A42f576` on Celo.

---

## Reference Implementation

```bash
# Dry run (no payment, just verifies the flow works)
node scripts/agent-buyer.mjs --dry-run

# Real purchase (needs cUSD + CELO for gas)
BUYER_PRIVATE_KEY=0x... node scripts/agent-buyer.mjs
```

---

## What Does NOT Need a Human Curator Wallet

| Capability                 | Needs curator wallet?             | Notes                                                     |
| -------------------------- | --------------------------------- | --------------------------------------------------------- |
| Digital try-on (Nia)       | No                                | Nia is platform-owned with custodial wallet               |
| NFT minting                | No                                | 85/15 split via 0xSplits                                  |
| Browse storefront pages    | No                                | `/s/{slug}` is browsable; WhatsApp checkout works         |
| Agent physical orders      | Yes                               | Requires `agentPurchasable` = wallet + live physical SKUs |
| Physical try-on to curator | Yes (or revenue goes to platform) | Without wallet, try-on fees default to platform           |

---

## Agent Identity & Trust

- Curators are hidden from the agent directory until they self-serve a payout wallet
- `?includeInactive=1` shows all curators (admin use)
- Storefront pages (`/s/{slug}`) are loadable by slug regardless of wallet status
- Curator identity is trust-based: admin-seeded or self-applied via `/curator/onboard`

---

## Links

| Resource                      | URL                                                                                                                                          |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Strategy                      | [docs/STRATEGY.md](./docs/STRATEGY.md)                                                                                                       |
| Architecture                  | [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)                                                                                               |
| OpenAPI contract              | [apps/web/public/openapi.json](./apps/web/public/openapi.json)                                                                               |
| Agent commerce guide          | [docs/guides/agent-commerce.md](./docs/guides/agent-commerce.md)                                                                             |
| Referral tracking guide       | [docs/guides/referral-tracking.md](./docs/guides/referral-tracking.md)                                                                       |
| Agent commerce ADR            | [docs/adr/0010-agent-storefront-checkout.md](./docs/adr/0010-agent-storefront-checkout.md)                                                   |
| Digital curators ADR          | [docs/adr/0011-erc8004-registration-and-digital-curators.md](./docs/adr/0011-erc8004-registration-and-digital-curators.md)                   |
| Pricing ADR                   | [docs/adr/0013-pricing-strategy-and-agent-revenue-model.md](./docs/adr/0013-pricing-strategy-and-agent-revenue-model.md)                     |
| x402 facilitator ADR          | [docs/adr/0012-x402-facilitator-integration.md](./docs/adr/0012-x402-facilitator-integration.md)                                             |
| OKX A2MCP facade ADR          | [docs/adr/0016-okx-a2mcp-facade.md](./docs/adr/0016-okx-a2mcp-facade.md)                                                                     |
| Monetization ADR (x402-first) | [docs/adr/0018-x402-first-monetization-and-deferred-subscriptions.md](./docs/adr/0018-x402-first-monetization-and-deferred-subscriptions.md) |
| OKX facade route              | [apps/api/routes/okx-facade.js](./apps/api/routes/okx-facade.js)                                                                             |
| Reference buyer               | [scripts/agent-buyer.mjs](./scripts/agent-buyer.mjs)                                                                                         |
| Reference try-on              | [scripts/agent-tryon.mjs](./scripts/agent-tryon.mjs)                                                                                         |
| Reference looks CLI           | [scripts/agent-looks.mjs](./scripts/agent-looks.mjs)                                                                                         |
| Looks SDK                     | [packages/agent-core/src/looks-api.ts](./packages/agent-core/src/looks-api.ts)                                                               |
| Supply readiness check        | [scripts/agent-commerce-ready.mjs](./scripts/agent-commerce-ready.mjs)                                                                       |
| Listing readiness audit       | [scripts/trusted-offer-audit.mjs](./scripts/trusted-offer-audit.mjs)                                                                         |
| Merchant onboarding scorecard | [docs/ops/merchant-onboarding-scorecard.md](./docs/ops/merchant-onboarding-scorecard.md)                                                     |
| Weekly pilot report           | [docs/ops/weekly-pilot-report.md](./docs/ops/weekly-pilot-report.md)                                                                         |
| Curator imagery guide         | [docs/ops/curator-imagery.md](./docs/ops/curator-imagery.md)                                                                                 |
