# Break the Feed — Mindcase contest assessment

> Status: **joined 26 Dec 2026; submission staged, window opens ~08:00 UTC 26 Dec** (midnight PT).
> Entry: **OnPoint Runway — Dress the Trend**, link `https://onpoint.trustfall.xyz/runway`.
> Submission copy, demo-video script and evidence appendix live in `media/break-the-feed/SUBMISSION.md`.
> Product strategy remains owned by [STRATEGY.md](./STRATEGY.md); this document only translates the contest mechanics into a bounded consumer-growth experiment.

Contest: <https://mindcase.co/break-the-feed>. The tool must use Mindcase APIs, submissions run **26 Dec 2026 → 17 Jan 2027 11:59 PM PT**, winners are announced **25 Jan**, and the public tool must stay live until then. The top ten tools are ranked by verified real users. Bots, fake accounts and paid or rewarded sign-ups are disqualified. One entry per person or team.

## Contest rules that shape operations (verified on the page 26 Dec)

- **Keep it live:** the tool must stay up and public until winners are announced
  **Jan 25** — no breaking deploys to /runway for the whole window; treat the
  runway surfaces as frozen-critical infrastructure and test changes on preview
  deploys first.
- **One entry per person/team**, editable until Jan 17 11:59 PM PT.
- **Anti-fraud:** bots, fake accounts, and paid/rewarded sign-ups are
  disqualified — no incentivized traffic, no paid UA. Organic distribution only.
  Mindcase verifies every count at the end ("live count" on the leaderboard is
  unverified).
- **Badge coverage:** the badge must show on every page of the tool's main
  action — for Runway that is the /runway tree (landing, play, result), which
  the layout integration covers.
- **Developer testing:** when verifying the badge post-deploy, inspect network
  events rather than playing many full rounds — keep self-play minimal so the
  count stays clean for verification.

## The badge is the counting mechanism (critical, learned 26 Dec 2026)

The submission itself is only a public link (sign in with X; editable until the deadline).
**Users are counted by the Mindcase badge, not by our analytics** — and only users after
the badge is live count. The badge is therefore the critical path of the whole contest,
ahead of any distribution work.

Reverse-engineered mechanics (from the published `https://api.mindcase.co/badge.js` and
the contest page chunks):

```html
<script src="https://api.mindcase.co/badge.js" data-key="<entry-key>" defer></script>
```

- renders a small fixed bottom-right "Built with Mindcase" iframe; player identity is
  kept in the *tool's* localStorage (Safari forgets embedded-frame storage)
- `window.mindcase.start()` — call when someone **starts the main action**
- `window.mindcase.finish()` — call when they **get their result**
- Mindcase's user definition: "a real person who starts your tool's main action and
  gets a result. Each person counts once, with or without a login. Opening the page
  isn't enough."
- the badge runs a bot check and stores a scrambled IP — must be disclosed in the
  privacy notice (done in `apps/web/app/privacy/page.tsx`)
- testable on localhost: the browser console shows what the badge received, and
  nothing counts there
- the entry key is issued only after submitting (X OAuth at
  `/api/break-the-feed/x/login`); the submit link renders only when
  `/api/break-the-feed/me` returns `window: "open"`

Integration status: fully wired ahead of the key in PR #39 — badge script on the
Runway layout (`/runway`, `/runway/play`, `/runway/r/[roundId]`), `mindcaseStart()`
on round creation, `mindcaseFinish()` on verdict, key constant in
`apps/web/lib/break-the-feed.ts` (empty = integration inert). Remaining: fill the key
after submitting, merge, deploy, verify the iframe + events in production.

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

Campaign traffic uses short lowercase slugs, for example:

```text
/runway?src=tiktok&camp=breakthefeed&creative=pilot-a
```

`utm_source`, `utm_campaign` and `utm_content` are accepted aliases. The web client stores valid acquisition params for the browser tab and sends canonical `source`/`campaign`/`creative` fields with the round-start request; malformed or oversized user-controlled values are dropped. `runway_start` stores them as `acquisitionSource`, `acquisitionCampaign` and `acquisitionCreative`. The runway metrics report joins later verdicts and shares by `roundId` and returns an `acquisition` breakdown by source, campaign and creative, so downstream events do not need to trust repeated client-supplied fields.

## TikTok-first distribution system

TikTok is the primary acquisition surface. The first zero-cost research pass used Monid's free TikTok endpoints across `rate my outfit`, `outfit challenge`, `style challenge`, `y2k outfit`, `fashion roast`, `thrift flip`, `AI stylist`, `AI fashion` and `dress to impress`. It found:

- winning outfit-challenge and Y2K posts are fast — commonly around **8–15 seconds**;
- game/community framing produces stronger share and comment behavior than AI framing;
- AI-fashion content carries visible "AI slop" backlash, so the real outfit, trend and verdict must lead while the AI judge is disclosed honestly;
- comments around AI-stylist content show demand for less tedious wardrobe ingestion, Pinterest/style-goal understanding, deal watching, travel/calendar-aware outfits and gap-piece recommendations;
- judging creates debate when it is concrete about fit, material, price or styling — not when it is generically mean;
- the visual grammar is real bodies, real closets, full-body fits, large overlay text and quick reveals, not glossy AI-looking creative.

### Creative territory

Lead with **"today's trend vs your closet"**, not with the API or the AI. The viewer should understand the game before they understand the infrastructure.

Pilot batch around the live daily theme:

1. **Challenge demo, 10–12s.** Hook: "TikTok says Y2K is back. I had 3 minutes to prove my closet understood." Show the trend, quick closet cuts, submission, verdict, score and "Can you beat it?"
2. **Verdict debate, 8–10s.** Hook: "AI judge Miranda said this wasn't Y2K enough. Was she wrong?" Put the verdict quote and score at the center; optimize for comments.
3. **The fix, 12–15s.** Hook: "This is what my Y2K fit was missing." Show the missing styling element and the fix; optimize for saves/shares and product curiosity.
4. **Builder proof, 30–45s.** "I connected live TikTok trends to a fashion game." Lower mass-market ceiling, useful for credibility and the Mindcase story.

### Tool lanes

| Tool | Role |
|---|---|
| Monid CLI | Free daily quantitative research: search results, video stats, creator posts, comments and own-account monitoring |
| Oriane | Weekly qualitative/in-video research: hooks, visual patterns, spoken content and creator discovery |
| HyperFrames / Editframe | Local vertical creative production and motion variants |
| Manus | Divergent hooks, shotlists, remix angles and caption variants |
| ego browser | Authenticated inspection and controlled drafting/uploading; no publishing, commenting or profile edits without explicit approval |
| OnPoint | The content engine: daily trend, verdicts, score cards, product signals and challenge links |

### Measurement requirement

TikTok bio traffic must be attributable before meaningful posting starts. Campaign URLs use `src`/`camp` (with `utm_source`/`utm_campaign` as aliases), survive the `/runway` → `/runway/play` handoff, and are written into `runway_start` metadata. The contest report must distinguish at least:

- TikTok bio visit → round start → verdict;
- TikTok-driven shares and referred starts;
- creative/campaign-level performance where practical;
- organic shares inside the product separate from paid or seeded traffic.

TikTok engagement metrics are not contest users. Only conservative completed-loop counts matter.

### Pilot outcomes and the verdict-first pivot (26 Dec 2026)

The pilot batch above was overtaken by measurement. Pilots A–E (challenge demo,
comment game, example-led comment game) all failed at full baseline reach — ~230
views each with zero audience comments, zero likes and effectively zero measured
web activation. The quantitative+transcript research pass in
`media/tiktok-pilot/RADICAL-PIVOT-RESEARCH.md` produced the structural diagnosis:
viral fashion content asks audiences to **react**; the pilots asked them to
**perform**. The operating line is now verdict-first — Miranda judges trends
publicly with real data (the same Mindcase data asset that powers the product);
pilot F1 ("2026 trends that died") shipped 26 Dec as the first test. Full history
in `media/tiktok-pilot/POSTING-PLAN.md`.

### Operating cadence

Before submission: produce and test the first three-video pilot batch. During launch week: one consumer challenge post and one experimental variation per day, then increase only when a hook produces measurable runway starts. Review comments daily for objections, confusion and feature requests; use the next day's creative to answer them. Never automate publishing or comment replies without explicit approval.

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
