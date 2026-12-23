# Architecture

> **Product thesis, market rationale & phases:** [STRATEGY.md](./STRATEGY.md) — this doc owns system shape and data flow only.
> **Current focus:** the consumer web engine (Runway: `apps/web/app/runway`, `apps/api/lib/runway/`, `apps/api/routes/runway-api.js`). The curator and agent layers below are implemented but deferred ([ADR 0023](./adr/0023-consumer-engine-first-curators-deferred.md)), except the bounded Moove settlement lane on existing inventory ([ADR 0031](./adr/0031-moove-settlement-lane-rails-reactivated.md)).

## System Overview

OnPoint is a monorepo: Next.js presentation, Hetzner API/autonomy, AI providers, and a Python web-bridge. The product is a **fashion execution rail** with two demand clients (human UI + agent API) over one Curator inventory. Its reusable primitives—structured offers, freshness, fit evidence, quotes, settlement, attribution, and outcomes—are the technical basis for a possible future rail for other fit-sensitive physical goods, but fashion remains the only strategic wedge today.

Three composable layers ([ADR 0002](./adr/0002-curator-primitive.md)):

```diagram
╭──────────────────────────────────────────────────────────────╮
│  LAYER 3 — The Loop   (dual clients, one inventory)          │
│  Human:  /s/[slug] → try-on → polaroid → WhatsApp/M-Pesa     │
│  Agent:  directory/offers → x402 try-on → checkout → payout  │
│  Same listings · same fit rail · different transport         │
╰────────────────────────────┬─────────────────────────────────╯
                             ▲
╭────────────────────────────┴─────────────────────────────────╮
│  LAYER 2 — The Cast   (Curators: humans + AI + digital)      │
│  Single schema in @onpoint/shared-types · Curator            │
│  = supply + taste acquisition (not a separate product)       │
│  human   → config/curators + Neon                            │
│  ai      → persona-config.ts (stylists)                      │
│  digital → Neon (e.g. Nia) → physical funnel by tags         │
╰────────────────────────────┬─────────────────────────────────╯
                             ▲
╭────────────────────────────┴─────────────────────────────────╮
│  LAYER 1 — The Engine                                        │
│  AI / try-on · stock · M-Pesa + cUSD · receipts · attribution│
╰──────────────────────────────────────────────────────────────╯
```

```
┌─────────────────────────────────────────────────────────────┐
│                        Client Layer                          │
├─────────────────┬──────────────────┬────────────────────────┤
│   Web App       │   Chrome Ext     │   Farcaster Mini App   │
│  (Next.js 16)   │  (Built-in AI)   │   (SDK Widget)         │
└────────┬────────┴────────┬─────────┴──────────┬─────────────┘
          │                 │                    │
          └─────────────────┼────────────────────┘
                            │
┌──────────────────────────┴───────────────────────────────────┐
│                     Service Layer                             │
├──────────────┬──────────────┬──────────────┬─────────────────┤
│   AI Providers│  Agent Bridge│ Wallet +    │  Auth0 Identity │
│ (Venice/     │ (Python      │ Spending    │ (Token Vault)   │
│  Gemini/OpenAI)│ FastAPI)    │ Controls    │                 │
└──────────────┴──────────────┴──────────────┴─────────────────┘
                            │
┌──────────────────────────┴───────────────────────────────────┐
│                    Infrastructure Layer                       │
├──────────────┬──────────────┬──────────────┬─────────────────┤
│   Hetzner    │   Fly.io     │   Auth0      │   Blockchains   │
│ (Agent home, │  (Presentation)│ (Identity) │  (Celo/Base)    │
│  ADR 0001)   │              │              │                 │
├──────────────┼──────────────┼──────────────┼─────────────────┤
│   Neon       │   Cloudflare │   Upstash    │   Lighthouse    │
│  (Postgres,  │   R2 + Images│   Redis      │   IPFS/Filecoin │
│   ADR 0003)  │   (Bytes)    │   (Cache)    │  (Verifiable)   │
└──────────────┴──────────────┴──────────────┴─────────────────┘
```

## Monorepo Structure

| Package                                                   | Purpose                                                                                                       |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `apps/web`                                                | Next.js application — UI, API routes, agent loop                                                              |
| `packages/shared-types`                                   | TypeScript types (fashion data, categories)                                                                   |
| `packages/shared-ui`                                      | Reusable UI components                                                                                        |
| `packages/ai-client`                                      | AI provider abstraction layer + React hooks                                                                   |
| `packages/agent-web-bridge`                               | Python FastAPI browser automation service                                                                     |
| `packages/db`                                             | Drizzle schema + migrations for Neon (ADR 0003)                                                               |
| `packages/storage`                                        | Cloudflare R2 helpers (put, signed URLs, transforms)                                                          |
| `packages/messaging-bridge`                               | Spectrum-ts wrapper — WhatsApp / Telegram / iMessage providers for the Hetzner agent                          |
| `apps/api/routes/curator-apply.js`                        | Public curator onboarding endpoint                                                                            |
| `apps/api/routes/curator-storefront.js`                   | Public curator storefront read endpoint (handles physical + digital listings)                                 |
| `apps/api/routes/listing-similar.js`                      | Public endpoint: similar physical items for a digital listing (digital→physical funnel)                       |
| `apps/api/routes/agent-tryon.js`                          | x402-paid agent try-on endpoint (returns `similarPhysicalItems` for digital listings)                         |
| `apps/api/lib/share-attribution.js`                       | Share-id/channel sanitizing, visitor hash, K-factor aggregation for the look-share loop (ADR 0019)             |
| `apps/api/routes/funnel-analytics.js`                     | Service-key funnel reports: try-on → purchase and `/share` (shares → visits → activation, K-factor)             |
| `apps/api/routes/fulfillment.js`                          | Order ledger, including `POST /api/orders/record` for confirmed M-Pesa orders (records attributed `sale`)       |
| `apps/api/lib/whatsapp-ingest.js`                         | WhatsApp media -> R2 -> Neon ingest pipeline                                                                  |
| `apps/web/app/s/[slug]/page.tsx`                          | Branded curator storefront UI                                                                                 |
| `apps/web/components/AICuratorSection.tsx`                | AI Curator second opinion voices on human storefronts                                                         |
| `apps/web/components/CrossCuratorRecommendations.tsx`     | Cross-curator product recommendations with attribution tracking                                               |
| `apps/web/app/curator/onboard/page.tsx`                   | Self-serve Curator onboarding form                                                                            |
| `apps/web/app/(consumer)/lab/page.tsx`                    | The fitting room — one surface, no mode slugs (retired ones 308 from the config) |
| `apps/web/components/OnPointHeader.tsx`                   | The one header row (three places + cart/notifications/auth/theme) and `OnPointFooter`, which `OnPointLayout` mounts |
| `apps/web/components/home/`                               | `HeroView` — the client island around the wardrobe stage plus the mobile sticky CTA                            |
| `apps/web/components/Dashboard/TacticalDashboard.tsx`     | The fitting room surface: try-on plus the `#your-try-ons`, `#ask-stylist` and `#settings` disclosures          |
| `apps/web/app/admin/analytics/CuratorComparisonTable.tsx` | Cross-curator comparison table with sparklines                                                                |
| `apps/web/components/admin/TrendSparkline.tsx`            | Shared sparkline, Bar, CSV export, SMA trend components                                                       |
| `apps/api/routes/agent-looks.js`                          | Agent looks CRUD + bulk + share + try-on-count + link-agent + collage + classify + image upload               |
| `apps/api/lib/image-composite.js`                         | Look collage generation — Tier 1 sharp (deterministic grid), Tier 2 Qwen Cloud wan2.7-image-pro (AI flat-lay) |
| `apps/api/lib/look-classify.js`                           | Look classification — rule-based + AI vision (qwen-vl-max) for category/occasion/season                       |
| `packages/agent-core/src/looks-api.ts`                    | Typed SDK helpers for the looks API (browse, get, create, classify, update, delete)                           |
| `scripts/agent-looks.mjs`                                 | Reference CLI script for the looks API                                                                        |

## Data Flow

### Consumer homepage (`/`)

1. **Server component** → `app/(consumer)/page.tsx` renders `HeroView`; `app/(consumer)/layout.tsx` supplies `OnPointLayout` (the one header row and the one shared footer)
2. **HeroView** → the client island around `WardrobeWorkspace`, plus the mobile sticky "Get a verdict" pill — IntersectionObserver-gated to the hero CTA and the `placement: "mobile_sticky"` measurement point
3. **WardrobeWorkspace** → the wardrobe stage: clothes rack, gallery, inspector, undo history. Its Outfit ideas tab fetches live looks client-side (`GET /api/looks`) — a server fetch would force the homepage dynamic
4. **Next actions** → "Get a verdict" deep-links `/runway/play?sample=<id>`; try-on, styling and purchase are offered by the result, not by nav (ADR 0028)
5. **No wallet/Auth0 before first interaction** (ADR 0002 §5)

### Curator storefront (`/s/[slug]`) — Phase 11

1. **Curator + listings loaded** → Hetzner API reads from Neon (`curators` + `listings` joined to `kit_skus`); R2 image URLs constructed via `packages/storage`
2. **Customer lands on branded page** → Curator's logo (if set), colors, voice, inventory scoped
3. **Try-on against Curator catalog** → reuses `VirtualTryOn`, no global product load
4. **Polaroid + share asset** → `PolaroidGallery` + `SessionEndingCard` render with Curator's `brand.frameTemplate`; output persisted to R2 under `/curators/{slug}/polaroids/`
5. **(Optional) AI second opinion** → AI Curator persona renders alongside, recommendations scoped to host Curator's catalog
6. **Buy** → off-ramp via `commerce.checkout`. For `whatsapp`: `wa.me/{phone}?text={prefilled SKU}` deep link. For `shopify`/`stripe`: external checkout URL. For AI-initiated purchases across Curators, the agent layer (autonomous executor + Lighthouse receipts) records attribution + revshare.
7. **Current implementation** → `/s/[slug]` is live in the web app and consumes `GET /api/curator/:slug/storefront`; the first production slice is WhatsApp-first checkout for live listings.

### Digital curator → physical funnel (ADR 0011)

1. **Agent or consumer visits `/s/nia`** → Storefront API returns Nia's digital listings with `inventoryType: "digital"`, violet badge, and try-on CTA (the 8-listing count is historical seed data, not a current production guarantee)
2. **Try-on initiated** → `POST /api/agent/try-on` (x402 payment: $0.03 digital / $0.05 physical cUSD) or web try-on flow
3. **Digital listing has no physical product** → API returns `similarPhysicalItems` matched by tags (e.g. `["football", "arsenal", "home"]`)
4. **Similar items from human curators** → `GET /api/listings/:id/similar` joins `kit_skus` for title/image, returns 5 physical listings
5. **UI renders "Shop the real thing"** → TryOnResult shows cards linking to human curator storefronts (`/s/wanja`, `/s/mo`, etc.)
6. **Agent or consumer follows link** → Lands on human curator storefront → can order physical item via WhatsApp/M-Pesa/agent checkout

### Curator chat-ops admin (Wanja path) — Phase 11

1. **Curator texts agent** → Spectrum-ts WhatsApp provider → Hetzner `apps/api/routes/agent-whatsapp.js` + `apps/api/lib/whatsapp-ingest.js` (PM2)
2. **Command parsed** → e.g. `+ arsenal home M 2500 4` resolves to `kit_skus.id = arsenal-2425-home`
3. **Media ingest (if photo attached)** → download from Meta API → upload to R2 (`/curators/{slug}/listings/{id}/{n}.jpg`) **within webhook window** (Meta URLs expire ~30 days)
4. **Persist** → insert/update Neon `listings` row; R2 keys (not URLs) stored
5. **Agent reply** → confirmation with `/s/{slug}/{listing-id}` short URL to share with her customer
6. **Customer storefront reflects change immediately** → Hetzner API serves fresh reads; the web frontend never writes

### Agent Looks

1. **Database** → `agent_looks` table in Neon (slug, title, description, curator_slug, agent_address, listing_ids jsonb, hero_listing_id, tags text[], metadata jsonb, cover_image_key, collage_key, status, try_on_count, share_count, created_at)
2. **API routes** → `apps/api/routes/agent-looks.js` — CRUD + bulk + share + try-on-count + link-agent + collage + classify + image upload
3. **Image generation** → `apps/api/lib/image-composite.js` — Tier 1 sharp (deterministic grid), Tier 2 Qwen Cloud wan2.7-image-pro (AI flat-lay)
4. **Classification** → `apps/api/lib/look-classify.js` — rule-based + AI vision (qwen-vl-max) for category/occasion/season
5. **Storefront integration** → `apps/api/routes/curator-storefront.js` includes a `looks` array in the response (10 most recent live looks per curator)
6. **Web pages** → the wardrobe's outfits tab (browse — `/looks` permanently redirects into `/?tab=outfits`), `/look/[slug]` (detail with try-on CTA, Get-it CTA, share), curator tools (CuratorLookCreator, CuratorHomePanel with drafts + bulk)
7. **SDK** → `packages/agent-core/src/looks-api.ts` — typed SDK helpers (browse, get, create, classify, update, delete)
8. **Reference script** → `scripts/agent-looks.mjs`

## Trusted offer and agent loop architecture

The core unit is not a generic product record; it is a **trusted executable offer** with enough identity, fit, stock, price, payment, fulfillment, and outcome context for a human or agent to act safely.

## Agent Loop Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                    PERCEIVE → REASON → ACT                    │
│                                                              │
│  📷 Camera     →  🧠 AI Provider    →  💡 Suggestion Toast  │
│  (live video)     (vision analysis)    (auto-approve < $5)   │
│       ↓                ↓                      ↓              │
│  Style Memory  ←  Track prefs    →   ⚡ Autonomous Exec    │
│  (personalize)    (categories)        (sign + broadcast)     │
│                                          ↓                   │
│                                    🛒 Cart + Checkout        │
│                                    (onchain payment)         │
│                                          ↓                   │
│                                    � Verifiable Receipt     │
│                                    (IPFS + Celo memo tx)     │
│       ↓                ↓                      ↓              │
│  🌐 Web Bridge ←  No Match Found  ←  🔐 Agent Wallet        │
│  (Browser Use)    (Market Search)     (multi-chain)          │
└──────────────────────────────────────────────────────────────┘
```

## Reusable primitives (future platform surface)

These modules are reusable building blocks discovered while proving the fashion wedge. They are not a current generic platform product; extract or expose them more broadly only after fashion supply, external agent usage, and transaction outcomes justify the abstraction:

| Module                  | File                                                              | Purpose                                                                     |
| ----------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------- |
| **Curator Schema**      | `packages/shared-types/curator.ts`                                | Single primitive for human merchants + AI personas (ADR 0002)               |
| **Curator Loader**      | `apps/web/config/curators/*.json` + `lib/utils/persona-config.ts` | Source of truth for `type: "human"` and `type: "ai"` Curators               |
| **Storefront Route**    | `apps/web/app/s/[slug]/page.tsx`                                  | Composes shipped components against one Curator                             |
| **Agent Controls**      | `middleware/agent-controls.ts`                                    | Spending limits, autonomy thresholds, approval workflows                    |
| **Autonomous Executor** | `services/autonomous-executor.ts`                                 | Signs and broadcasts accepted suggestions onchain                           |
| **State Persistence**   | `middleware/agent-store.ts`                                       | Redis-backed storage with write-through cache                               |
| **Commission Splits**   | `utils/commissions.ts`                                            | Four-tier revenue distribution calculator                                   |
| **Suggestion Toast**    | `components/Agent/AgentSuggestionToast.tsx`                       | Time-bounded agent-to-user proposals                                        |
| **Style Memory**        | `fashion-data.ts` (getRecommendedItems)                           | Preference tracking + personalized scoring                                  |
| **Agent Wallet**        | `services/agent-wallet.ts`                                        | Multi-chain self-custodial wallet service with optional OWS backend support |
| **Self Protocol**       | `services/self-protocol.ts`                                       | Self Agent ID registration and verification                                 |
| **Heartbeat Loop**      | `api/agent/heartbeat/route.ts`                                    | Proactive gas monitoring, fraud checks, receipt logging                     |
| **Agent Dashboard**     | `api/agent/dashboard/route.ts`                                    | Public transparency endpoint for judges                                     |
| **Referral Links**      | `lib/utils/referral.ts`                                           | Trackable share links with base62-encoded ref codes                         |
| **Score Progression**   | `lib/hooks/useScoreProgression.ts`                                | Composable hook for trend, best score, persona usage                        |
| **Style Recap Cron**    | `api/cron/style-recap/route.ts`                                   | Monthly re-engagement email via Hetzner worker                              |

## AI Provider Abstraction

All AI providers implement a unified interface:

```typescript
interface AIProvider {
  name: string;
  analyzeOutfit(input): Promise<CritiqueResponse>;
  generateDesign(prompt): Promise<DesignGeneration>;
  connectLiveSession?(): Promise<LiveSession>; // streaming providers
}
```

| Provider                | Tier    | Capabilities                                                    |
| ----------------------- | ------- | --------------------------------------------------------------- |
| Sandbase                | Paid    | Primary gateway for platform-funded chat + vision (`vendor/model` catalog) |
| Otari (Mozilla AI)      | Paid    | Gateway behind Sandbase; first for any call carrying `x-otari-key`, with settled `usage.cost_usd` |
| Venice AI               | Free    | Vision analysis via polling (`qwen3-vl-235b-a22b`)              |
| Replicate (GPT-4o-mini) | Free    | Vision analysis via polling (GPT-4o-mini)                       |
| Azure Computer Vision   | Free    | Object detection + garment tagging + dense captions (AZ CV 4.0) |
| Gemini Live             | Premium | Real-time WebSocket audio + video streaming                     |

**Shared vision chain** (`apps/api/lib/vision.js`, ADR 0022 §3): an ordered,
OpenAI-compatible fallback chain — sandbase → otari → neon → venice → gemini →
openrouter → modal → dashscope → openai, overridable with `VISION_PROVIDERS`. It serves the Runway
judge (JSON verdicts) and the free-text live-session analyze routes
(`expectJson: false`): `ai-venice-analyze` and `ai-analyze-person` delegate
fully, while `ai-zerog-analyze` and `ai-qwen-analyze` keep their distinctive
primaries (0G TEE attestation, Qwen Cloud spend guards) and fall back to the
chain on failure. `modal` is enabled by `MODAL_BASE_URL` alone (API key
optional) for a self-hosted vLLM endpoint.

## Agent Web-Agency (Python Bridge)

When the internal catalog lacks a match, the agent uses a 4-tier discovery engine:

- **Tier 1**: Internal catalog (instant, curated)
- **Tier 2**: Purch API aggregation (1B+ products via headless commerce)
- **Tier 2.5**: TinyFish + Bright Data SERP (parallel, structured web search)
- **Tier 3**: Browser Use Cloud (autonomous deep-web browsing)

The bridge is an isolated Python FastAPI service using Browser Use Cloud V3 with structured data extraction via Pydantic models.

## Blockchain Integration

| Network  | Use                                               |
| -------- | ------------------------------------------------- |
| Celo     | Primary — low fees, cUSD stablecoin, mobile-first |
| Base     | Secondary — Coinbase ecosystem                    |
| Ethereum | Multi-chain support                               |
| Polygon  | Multi-chain support                               |

**Smart contracts**: NFT minting (ERC-721A), commission splits (0xSplits), agent tipping (cUSD/USDT transfers).

**x402 try-on payments**: Agents pay $0.03 cUSD for digital try-ons or $0.05 cUSD for physical try-ons via the HTTP 402 challenge flow (ADR 0010, 0011). Digital curator try-ons route revenue to the AI curator's 0xSplits; physical try-ons route to the human curator's split.

**Alternative rails (try-on + order 402s)**: when configured, `quote.paymentRails` also advertises `near` (direct payout to the curator's `commerce.nearAccountId`) and `paypal` (approval-relay: human approves `quote.paypal.approveUrl`, server verifies + captures; payout reconciled operationally). Both are `implemented`; PayPal is not live-validated. Details: [FEATURES.md](./FEATURES.md#agent-storefront-checkout).

## Security Model

- **Autonomy threshold**: Actions under $5 cUSD auto-execute via `autonomous-executor.ts`; above requires user approval
- **Autonomous execution flow**: Accepted suggestion → `executeSuggestion()` → agent wallet signs → onchain broadcast → verifiable receipt
- **Agent Spending Controls**: App and backend policies enforce daily caps, approval thresholds, allowed actions, supported tokens/chains, and audit logging before autonomous execution. See [ADR 0005](./adr/0005-agent-spending-controls.md).
- **Optional signing-layer enforcement**: OWS may be used by backend services for policy-gated signing or x402 interoperability, but it is not required by the web app and is not advertised unless available.
- **Fraud detection**: Dead Man's Switch heartbeat, velocity checks, anomaly scoring, multi-sig for >$500
- **Verifiable logs**: Every autonomous action signed by agent wallet, stored on IPFS/Filecoin, with optional Celo memo tx
- **Self Protocol identity**: Agent registered with Self Agent ID for Proof of Humanity compliance
- **Zero data retention**: Venice AI provider doesn't store user data
- **Auth0 Token Vault**: Secure credential delegation for AI agent shopping actions
