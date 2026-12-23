# Break the Feed — Mindcase contest assessment

> Status: **implementation in progress, not yet a committed entry** (23 Dec 2026).
> Product strategy remains owned by [STRATEGY.md](./STRATEGY.md); this document only translates the contest mechanics into a bounded consumer-growth experiment.

Contest: <https://mindcase.co/break-the-feed>. The tool must use Mindcase APIs, submissions run **26 Dec 2026 → 17 Jan 2027 11:59 PM PT**, winners are announced **25 Jan**, and the public tool must stay live until then. The top ten tools are ranked by verified real users. Bots, fake accounts and paid or rewarded sign-ups are disqualified. One entry per person or team.

## Verdict

OnPoint is the **best overall candidate** in the current portfolio for this contest because it already has the shape the contest rewards:

- a live consumer product, not a demo shell;
- a daily repeatable game loop ("Dress to the theme. Get judged. Come back tomorrow.");
- visual artifacts people can share — runway results, looks, polaroids and cards;
- share attribution and funnel instrumentation already designed in [ops/growth-loop.md](./ops/growth-loop.md);
- an existing external retail-ingestion shape through the `channel3` curator, so Mindcase product data can become real wardrobe supply rather than a decorative sidebar.

Treat this as a **Phase 0 consumer activation experiment**. Do not use the contest to revive curator onboarding, checkout, agent commerce or payment rails.

## Recommended entry concept: Dress the Trend

> **A daily AI fashion game powered by live internet trends and real products.**

The player gets a culturally current theme, raids a wardrobe of real products, faces a judge, receives a verdict, and shares the result. Mindcase is core when it determines the daily theme, the inventory and the evidence behind the verdict — not when it merely decorates the page.

### Mindcase-powered loop

1. **Choose the daily theme once.** Use endpoints such as `twitter/trends`, `tiktok/posts` or `instagram/posts` to derive a small number of culturally current prompts. Cache the selected theme and source rows for the day.
2. **Build the daily wardrobe once.** Use `asos/products`, `amazon/products` or `google/shopping` to pull a bounded set of real garments with title, image, price, product URL and retailer. Normalize them into the existing listing/wardrobe shape.
3. **Give the judge evidence.** Use product reviews (`amazon/reviews`, potentially `tiktok-shop/reviews`) or product metadata for concrete praise and criticism: cost, quality complaints, sizing notes, materials, availability.
4. **Let people play without friction.** First round signed out, no wallet, no checkout, no purchase, preferably no required selfie. Selfie try-on can remain an upgrade, not the gate.
5. **Return a shareable verdict.** The result card should carry the theme, score, judge line, product collage and a share id wired into the existing funnel events.
6. **Measure real users.** A visitor only becomes a counted user after completing a meaningful loop, not after a pageview.

## Live data facts checked on 23 Dec 2026

- One daily build uses three fixed-row pulls: `twitter/trends` (50 rows, **$0.05**), `tiktok/posts` (12 rows, **$0.024**) and `google/shopping` (6 rows, **$0.018**) — about **$0.092 per daily refresh**. Mindcase bills per row, so row caps are the cost control; after the cached build, marginal cost per visitor is approximately zero.
- TikTok scraping can take more than 40 seconds. It must run in a background daily build, never inside a player-facing request path.
- `google/shopping` rows can use a Google Shopping product URL rather than a direct retailer URL, and some rows have no usable URL. Product copy must say "product listing" unless a direct merchant URL is actually present.
- X trends are often non-fashion. TikTok captions/hashtags are currently the stronger fashion signal; raw trends remain evidence for choosing among curated Runway themes, not freestyle prompt text.

## First acceptable slice

This is the minimum version worth submitting:

- direct public URL lands in the game, not a marketing page;
- first round is understandable and completable in under 60 seconds;
- daily theme + wardrobe are cached server-side or at build time, so marginal Mindcase cost per visitor is approximately zero;
- no account, wallet, payment, checkout or curator supply requirement;
- at least one visible result card is shareable with a channel-aware `sid`;
- analytics distinguish pageviews, starts, completions, unique people and share-driven arrivals;
- a labelled fallback wardrobe/theme exists if the Mindcase job fails.

## Explicit non-goals for the contest slice

- activating curators or merchant supply;
- checkout, M-Pesa, PayPal, cUSD, NEAR, x402 or payout rails;
- paid try-on as the first loop;
- agent marketplace work or ERC-8004 positioning;
- uncached per-visitor Mindcase scraping;
- claiming retention or K-factor before real measurement;
- broad feature work that does not improve first-use completion or sharing.

## Measurement contract

Before launch, write down the user definition and keep it stable:

| Event | Meaning |
|---|---|
| `runway_start` | A person intentionally starts the daily game |
| `runway_verdict` | A person reaches a verdict/result card |
| `runway_share` | A result is shared through a channel-labelled action |
| referred `runway_start` | A different person starts through a valid shared result `ref` |
| referred `runway_verdict` | That recipient completes the loop |

Use existing PostHog/funnel infrastructure where possible, but do not equate a device or pageview with a person. Mindcase verifies real users with the team before winners are announced; the operating dashboard should therefore expose conservative counts, not inflated reach.

## Validation gates

Do not commit the entry until these pass:

1. **Data proof:** one real Mindcase job produces usable trend/product/review rows, with schema drift handled and a curated fallback.
2. **Loop proof:** a signed-out visitor can finish one round in production without help.
3. **Stranger proof:** at least 5 of 10 testers complete the loop and can explain what the game is in one sentence.
4. **Share proof:** a shared card opens the correct daily context and records the downstream funnel events.
5. **Cost proof:** the daily cache keeps expected API spend inside the free-credit budget even if traffic spikes.
6. **Failure proof:** if Mindcase is unavailable, the app clearly uses a labelled fallback instead of presenting stale data as live.

## Main risks

- **Photo friction.** A required selfie is likely to suppress first-use completion. Make photo/try-on optional for the contest round.
- **Supply quality.** Random retail products can make the game feel generic or broken. Curate the normalized daily wardrobe aggressively.
- **Trend mismatch.** Trending topics are not automatically good fashion prompts. Keep human/editorial selection in the daily pipeline.
- **Cost amplification.** Per-user live scraping can exhaust credits quickly. Cache the daily bundle; individual interactions should hit local data.
- **Distribution.** The product still needs posts, communities and direct sharing. The contest does not supply users merely because the API integration is good.

## Decision rule

Choose OnPoint if optimizing for the highest probability of a credible entry: it is the most complete consumer loop and has the best measurement foundation. If stranger testing shows that the photo/fashion flow is too slow or intimidating, do not patch endlessly — switch the single entry to Plotwist's simpler daily game rather than carrying two half-entries.
