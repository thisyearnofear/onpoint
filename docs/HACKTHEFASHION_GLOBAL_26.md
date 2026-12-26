# HackTheFashion Global'26 — OnPoint entry plan

> **Status:** Signed-out synthetic picker deployed. No current saved result. [Judge walkthrough](./hackthefashion/JUDGES.md).
> **Event:** HackTheFashion Global'26.
> **Submission deadline:** 2027-01-21 23:45 UTC (officially extended — the Clothsy try-on API suffered a multi-day provider outage, announced in the event Discord 2026-12-25; credit compensation conditional on restoration, not assumed).
> **Track:** Try-On Commerce.
> **Product angle:** **OnPoint — fit before you buy.** Clothsy is additive rendering infrastructure, not a new product angle.
> **Submission working file:** [Judge walkthrough, shot list and evidence boundaries](./hackthefashion/submission.md). One measured case; public video and final submission pending.

## Event requirements that shape the build

- A working web or mobile prototype integrating the Clothsy AI try-on API.
- Existing projects are eligible only when significantly updated during the submission window; the update must be explained plainly.
- The project must be free for judges to test through judging.
- Required materials: repository, description, screenshots, public 1–3 minute demo video, testing access.
- Responsible imagery: consented adults only; no minors, deceptive, harassing, explicit, or rights-infringing use.
- The public judging line emphasizes try-on latency and accuracy; the fuller rules also weight implementation depth, coherent design, potential impact, and quality of idea.

## Product thesis for this entry

OnPoint already has the product shape this hackathon is asking for: a consumer fitting room connected to real fashion inventory, shareable artifacts, and purchase intent. The hackathon is not a reason to invent a separate Clothsy-branded product. It is the impetus to make the existing fitting room feel consumer-ready end to end.

The desired experience is **invisible infrastructure, visible consequence**:

1. The shopper finds something interesting.
2. They see it on themselves.
3. They understand whether it is worth buying.
4. They can act without fighting payment or crypto machinery.
5. Proof, portability, automation, and crypto remain available as opt-in power features.

## Cross-project post-mortem review

Reviewed the loss notes, premortems, submission hardening plans, judge guides, and packaging retros across the sibling hackathon projects: Early Not Wrong, Ostryn, MagicLens, Slopstream, Panna, Janus, Inkwell, Future Selves, DepthProof, the xMas campaign, and OnPoint's own PayPal/trusted-execution plans. The consistent lesson is that strong engineering usually was present; the loss came from the judge-visible artifact lagging behind it.

| Recurring failure mode | Evidence pattern from prior entries | Rule for this entry |
|---|---|---|
| Pass/fail materials treated as end-of-project chores | Ostryn had no install/deploy/video until late; MagicLens called the missing form/video/voting registration blocking; OnPoint's PayPal plan called the video the most likely outright loss | Devpost draft, screenshots, testing instructions, and video are P0 work, not packaging leftovers. Internal submission freeze is **2027-01-19 12:00 UTC**; Jan 20–21 is emergency buffer only. The extension slack is for evidence depth, not feature breadth. |
| Comfortable engine work displaced the judgeable vertical slice | Ostryn's retrospective: the team improved the engine because it was comfortable and deferred deployment, product hardening, and setup | The first live render is recorded. Prioritize the deployed comparison, failure recovery and submission evidence over broader payment work. |
| The sponsor/required primitive was technically present but illegible | PayPal read as rail 3-of-3 inside a crypto-native product; the plan had to reframe the whole submission around it | Clothsy can stay invisible to consumers, but its use must be unmistakable to judges: submission copy, video narration, evaluation evidence, latency, provider outcome, and exact request flow. |
| Too many narratives competed for the first minute | Slopstream over-indexed on the marketplace when the Continuum was the product; OnPoint already has wardrobe, runway, agents, payments, and storefront angles | One sentence leads everything: **upload a photo, see real clothes on yourself, decide whether to buy.** Payment, proof, agents, and crypto are supporting evidence only. |
| Hidden latency and dead air read as broken product | MagicLens users tapped effects and saw nothing while tracking ran; Future Selves treated hidden cold-start cost and a hung generation ceremony as demo-fatal | Try-on waits must use the design system's honest long-wait states: elapsed time, truthful stage, safe retry/cancel, and an error where the action happened. Do not hide a multi-tens-of-seconds render behind a spinner with no explanation; the first measured production Clothsy round trip was 40.3s upstream / 40.7s end to end. |
| The measurement channel was validated too late | xMas learned to probe scoring before deep work; Delphi optimized the wrong tournament objective and corrected too late | Measure what judges score — latency and visual accuracy — within 24 hours of receiving the key. A fixed evaluation set is more important than additional feature surface. |
| External free/provider infrastructure collapsed at the wrong moment | Early Not Wrong's free inference ladder repeatedly died mid-competition | Treat Clothsy credits and availability as scarce production infrastructure: idempotency, cache, fallbacks, credit logging, and pre-warmed sample pairs. |
| Demo evidence looked synthetic, thin, or inflated | MagicLens identified zero real users as its biggest judging risk; OnPoint's own hardening plan identified thin supply and studio-demo inventory as a product constraint | Use a small amount of real evidence honestly: real retail-linked garments, measured renders, failure notes, and no invented traction. Do not panorama thin inventory; curate the strongest few items. |
| Cached or scripted material was allowed to blur into live claims | Slopstream explicitly warns not to label a stub as Midnight; Ostryn was cautioned against loose “proof” language | Label live, cached, pre-generated, and simulated material exactly. Claims remain scoped: visual fit guidance, not sizing certainty or perfect accuracy. |
| Scope creep and parallel work consumed the final window | Ostryn split attention across adjacent work; xMas documented rabbit holes that cost days | Maintain a kill list. No new rails, account system, provider rewrite, broad refactor, or extra product angle before submission. |

The official rules add one more important constraint: judges are **not required to test** and may score from the description, screenshots, and video alone. The live path must work, but the packaged evidence has to prove the loop even for a judge who never clicks it.

### Hard gates before submission

1. **Stage 1 proof:** at least one real production render completes through Clothsy, with provider, latency, cache behavior, and any fallback recorded. Local adapter tests are necessary but not sufficient.
2. **Judge deep link:** one link into the existing fitting room (`/lab/try-on` with the appropriate query/state, not a new nav destination) starts a first-time user on a consented adult sample and a real garment. No sign-in, wallet prompt, provider picker, magic IDs, or dead ends.
3. **Fresh-path verification:** the path is clicked through in an incognito desktop browser and a mobile-width browser, including one failure/retry branch. Every surface a judge can reach in one tap is part of the judge path.
4. **Deployment proof:** after each relevant deploy, verify the production web URL and API `/health`, then verify that the deployed build actually contains the shipped judge path. A green local test or successful push is not deploy proof.
5. **Evaluation evidence:** fixed sample pairs have measured latency, visual accuracy notes, failures/fallbacks, and credit usage recorded before the video is finalized.
6. **Human comprehension test:** one person not steeped in OnPoint watches or clicks for 60 seconds and can answer: who it is for, what they did, what was live, and why it matters. If they cannot, cut detail rather than adding explanation.
7. **Package completeness:** description, screenshots, public 1–3 minute video, testing access, and prior-work/in-window disclosure are complete by the internal freeze.

### Clothsy credit and evidence budget

**20 at validation, 19 last observed on 24 Dec, current balance unknown.** One reconciled debit. Two of four local attempts used, including the 25 Dec rejected request. Its cost is unverified; stop until reconciled. Keep 16 credits for judges and contingencies. This is a local plan, not a provider reservation. Do not assume compensation.

Use the [ledger](./hackthefashion/evidence-ledger.json) and [fixed cases and rubric](./hackthefashion/evaluation-set.json). `npm run eval:clothsy` is offline. The live harness requires named cases, defaults to one request and reserves an attempt before sending; cache hits also use an attempt. Run one at a time with explicit approval. A fallback, timeout or missing result stops the batch. If interrupted, confirm the process is no longer running, reconcile any pending entry and resolve a stale `.lock` before proceeding. Check the provider balance before and after approved work. Archive the result promptly; replace any signed image URL in the ledger with a local evidence reference before publishing.

After verified recovery, reconciliation and per-attempt approval: first model1-shirt on synthetic Model 1; then a recorded model2-dress take on synthetic Model 2 only if the reserve permits. No spare jacket or jersey attempt under this cap.

### Current competitive bar check

This is not a post-mortem, but it validates the same lesson from the other direction: at least one public entrant already had a deployed no-login demo by 2026-12-11, with the first live Clothsy render verified, six real pre-generated results, measured 22–28s latency, plain-language errors, deterministic idempotency, and a credits log. That is the packaging floor, not the ceiling. OnPoint's differentiation should be real inventory, fit/commerce continuity, and honest proof — not simply another sample rack.

### Explicit kill list until submission

- No new navigation destination or separate “Clothsy app”; use the existing fitting room with a judge-safe deep link.
- No second hackathon entry or parallel product pivot.
- No new payment rails, accounts, subscriptions, payout work, negotiation UX, agent-commerce expansion, or checkout migration. In particular, the promising 2026-12-23 Prava Commerce/Shopping API reassessment in ADR 0017 is post-submission work: strategically useful later, but not a HackTheFashion P0 because it does not improve Clothsy rendering, latency, consent, judge access, or evaluation evidence.
- No provider replacement, provider picker, or broad render-chain rewrite.
- No broad frontend refactor or design-system work outside surfaces the judge path touches.
- No merchant-onboarding program or inventory-scale push; curate a few strong real garments instead.

## Progress log

### 2026-12-24

- Clothsy provider adapter added in the API with JPEG normalization, public-HTTPS/SSRF guards, multipart upload, input-derived idempotent try-on creation, polling, timeout/error mapping, a kill switch, and focused unit coverage.
- Clothsy is wired only into the free consumer render bench when configured and when explicit try-on consent is present; YouCam, Replicate, Gemini, Neon, Venice, and the paid/agent ordering are unchanged.
- The fitting-room photo upload now requires plain-language adult-photo consent before upload or sample-photo use, and the web client passes that consent through to the API.
- Repeated free renders are cache-keyed by photo, items, consent, and active provider chain to protect the judge demo and the API rate limit.
- First payment/receipt simplification slice landed: quote language now says PayPal or crypto while exact rails stay in technical details; payment choices lead with user benefit and carry demo/mainnet consequences at the choice point; hashes, capture ids, buyer addresses, signatures, render provider, and inference cost move behind receipt/polaroid disclosure instead of sitting in the main artifact facts; hardcoded “agent wallet” consumer copy was removed.
- Initial local verification: 66 focused API tests passed; 28 focused web payment tests passed; web and `@repo/ai-client` typechecks passed.
- Cross-project post-mortem review added in this document. Main consequence: live Clothsy validation and the judge deep link are now ahead of any broader payment polish; internal submission freeze is 2026-12-30 12:00 UTC (superseded by the outage extension — current deadline below).
- Judge-safe fitting-room deep link implemented in the existing `/lab/try-on` surface: `/lab/try-on?demo=htf26` (optionally `&garment=shirt|jersey|dress|hoodie|jacket`). It stays out of navigation, requires no sign-in or wallet, enters upload mode directly, offers five real retail-linked `channel3` garments, and auto-loads a supplied adult sample only after the explicit consent checkbox. On production the render input is the public sample URL (small, deterministic, cacheable), while the browser retains its local data URL for local preview/payment hand-off surfaces.
- Judge-path render states initially used 20–30s-paced honest stages, retryable render errors, provider/latency/cache/fallback evidence on the result, and correct approximation labeling when a non-image-conditioned fallback wins. Cached results say they are cached and report the original live round trip as such. After the first measured production render, the demo wait copy/stages were corrected to a ~40s first-live-render pace rather than keeping the competitive-benchmark timing as our own claim.
- The Clothsy input normalization now flattens transparent PNGs onto a light background before JPEG upload; the supplied sample photos are palette PNGs with transparency and would otherwise have normalized to mostly black images.
- Evaluation scaffold added without spending credits: `docs/hackthefashion/evaluation-set.json` fixes six consented sample/garment pairs and a five-dimension visual rubric; `docs/hackthefashion/evidence-ledger.json` starts at zero recorded credits; `npm run eval:clothsy` is a dry-run by default, while `node scripts/clothsy-eval.mjs --live --case=model1-shirt --max-credits=1` records one post-key smoke render through the exact consumer proxy path. Live runs have both Clothsy-credit and total-request caps.
- Verification after the judge-path/evaluation slice: 25 focused web tests passed, all 613 API tests passed, web and `@repo/ai-client` typechecks passed, targeted ESLint had no errors (four pre-existing `VirtualTryOn` hook warnings remain), a local Next SSR smoke of `/lab/try-on?demo=htf26&garment=jacket` rendered the demo caption, consent checkpoint, and supplied-demo-photo path without the live-camera surface, and the evaluation harness dry-run plus a mock-server live-write rehearsal passed without touching real provider credits.
- Production unblock completed later on 2026-12-24: the Clothsy account key was created through the provider dashboard, stored outside the repo with mode 0600, installed into `/opt/onpoint/shared/api/.env` on Hetzner, and the API/worker/bridge were restarted. The account endpoint showed 20 credits before the first smoke and 19 after it. The already-pushed API release `20261224-161928` was healthy locally and publicly.
- First real consumer-proxy Clothsy smoke succeeded: `model1-shirt` returned HTTP 200 with `provider=clothsy-ai`, `cached=false`, `imageConditioned=true`, upstream latency 40,326ms and end-to-end latency 40,700ms. One estimated credit was spent and reconciled against the provider balance. The short-lived result was archived at `docs/hackthefashion/evidence/model1-shirt-20261224-clothsy.jpg`; the garment reference was archived beside it.
- First visual review of `model1-shirt`: 2/2 on all five rubric dimensions. The requested blue short-sleeve button-up is clearly preserved, placement is plausible, the person/pose/proportions are preserved, no severe artifacts are visible at normal inspection size, and the result is useful commerce guidance when paired with the sizing limitation. This is one directional sample, not a generalized accuracy claim.
- Redis inspection found roughly 25 minutes remaining after the smoke. The normal 30-minute cache is not a durable demo archive.
- Post-measurement wait-copy correction verification: 22 focused web tests passed, web typecheck passed, evaluation dry-run still spends zero credits, and the evidence ledger remains valid JSON.
- Production browser verification completed for the cache-hit branch: desktop-width and 390×844 mobile-emulated ego-browser runs both reached the consented supplied-photo path, preselected the Boden shirt, rendered the cached Clothsy result, and displayed the truthful cache evidence line. Mobile DOM metrics showed `innerWidth=390`, `scrollWidth=390`, and no horizontal overflow. Provider balance remained 19 after both browser runs, confirming zero additional credits. Desktop evidence screenshots are archived; the mobile screenshot capture itself timed out, while DOM/text verification succeeded. Production observation also exposed a distraction: the generic secondary disclosures included wallet/settings copy in demo mode, so those disclosures are now hidden for the exact judge demo path.

### Release check after `6726ef5`

- Production API health returned 200. On the public shirt link at 1458px and 390px, sample consent and selection worked with no horizontal overflow or render request. The deployed web app still said 20–30 seconds and showed all three secondary panels. Do not treat a Git push as a Fly release.
- All three public sample images and all five garment image URLs returned 200. The shirt and original photo matched the archived inputs byte-for-byte. The catalog entry exists, but its retail redirect led to `no-product-found`. Show the garment, not a promise of stock, checkout or fulfillment.
- Default demo comparison: serve the archived shirt and original from the web bundle. Live mode is separate and consent-gated. Never substitute the archive for an upload, different listing, failed render or expired live result.

### 2026-12-25: standalone verification, not a release

The Node 22 standalone build passed in Daytona with the Fly public build arguments. Desktop and mobile comparisons loaded without a render request (screenshot assets now retired). The saved example was available in that build when the catalog could not load. The API blocked the browser fetch from `http://127.0.0.1:8080`; on the allowed `http://localhost:3000` origin the same build loaded all five garments with Boden selected. Neither viewport overflowed. Consent, changing samples, return to the comparison, the listing and its Save option were checked without generating or saving.

Optional styling failures now leave a completed Clothsy image intact in the API code. Mocked tests cover that failure, catalog and sample retries, and stale consent. **Do not infer production readiness from the sandbox.** This sandbox run was not release evidence.

### 2026-12-25: production release

`bc35b96` reached master. [CI](https://github.com/thisyearnofear/onpoint/actions/runs/51691661931) and [API deployment](https://github.com/thisyearnofear/onpoint/actions/runs/51691662056) passed. Fly web release `v96` served the verified Daytona build; both machines were healthy. The public manifest and health endpoints returned 200, and the comparison assets matched the committed files byte for byte.

Signed-out production checks at 1440×820 and 390×844 covered inspection, timing disclosure, all five garments, consent, switching photos, returning to the comparison and the listing's Save affordance. No horizontal overflow, render or wishlist submission. This was not another live provider test.

### 2026-12-25: synthetic picker release

After v96, `5b15ee9` disabled the archived comparison and replaced the fitting-room samples. The signed-out picker and five garments were checked in production. The earlier render, scorecard and screenshots are historical only. [Attempt log](./hackthefashion/evidence-ledger.json) · [Sample provenance](./hackthefashion/synthetic-model-provenance.json).

**Remaining image scope:** Wardrobe's `STUDIO_GARMENTS` still pairs the three graphic tees with the old modeled photos. Runway resolves `studio-graphic-*` and derived `studio-tryon-*` via `sampleById`; `useRunwayRound` can load and submit those images for judging. Also audit `sample-print-clash`, hover assets, Fuser composites, shared fashion data, `InteractiveStylingCanvas`, the static shirt result and evidence screenshots. Hiding a component doesn't remove public files or Git history. Do not substitute plain tees for modeled graphics. Prefer matching cleared composites or explicitly labeled product-only views with affected judging links retired. Verify home, compare, saved picks, direct asset URLs and Runway deep links before claiming retirement across the product.

## Clothsy integration posture

Clothsy is additive. Do **not** remove or replace the existing YouCam, Replicate, Gemini, Neon, or Venice paths.

Integration rules:

- Add a provider adapter in the API with explicit latency, error, and fallback telemetry.
- Give Clothsy real responsibility in the free/consumer fitting path when configured and when the garment input is compatible.
- Preserve the paid/agent provider chain as existing behavior unless a separate measured decision changes it.
- Keep provider selection invisible in the normal consumer UI. The shopper sees a fit preview, not infrastructure.
- Make the saved judge path show a verified Clothsy result and identify the actual provider on new requests.
- Document the exact Clothsy usage in the submission text and demo narration even if the consumer UI never says “Clothsy”.
- Treat API credits as scarce: use idempotency, caching, representative demo garments, and measured evaluation runs.

A nominal integration that never fires is not acceptable. A forced user-facing provider picker is also not acceptable.

## Progressive trust ladder

The payment and crypto work is a UX consolidation of existing rails, not a new economy narrative.

### 0. Play — no commitment

Browse, compare, upload with consent, try on, save locally, and share. No wallet, account, payment vocabulary, or chain names.

### 1. Continue — lightweight continuity

“Keep this fitting room”, “send this to myself”, or “save across devices” should use the lightest suitable identity primitive. Wallet connection is not the identity layer.

### 2. Act — ordinary action first

When the shopper chooses **Get it** or **Buy**, payment choices are described by user benefit:

- ordinary checkout where available;
- merchant/WhatsApp continuation where that is the real fulfillment path;
- crypto as one optional method;
- agent delegation as an advanced option.

Primary copy names the action (“Continue to payment”), not the rail (“Pay in cUSD on Celo”).

### 3. Prove — optional power-user layer

Receipts can carry the sophisticated material after the action: item, fit evidence, payment state, merchant next step, independent verification, agent provenance, and chain details behind disclosure.

## Non-negotiable UX rules

1. No wallet prompt before the user has a reason to transact.
2. No token or chain vocabulary in the main consumer flow.
3. Every rail is translated into a user benefit.
4. The non-crypto path must be complete, not a crippled funnel.
5. The crypto path should feel like an upgrade, not homework.
6. Payment states need the same care as generation states: review, paying, waiting, completed, failed, and safe-to-retry must be legible.
7. No dead ends: unavailable rails offer the next best action.
8. Every upload surface asks for consent in plain language and names the adult-photo requirement.

## Significant in-window upgrade

The submission should disclose prior work and identify this hackathon slice as the significant update:

- Clothsy provider adapter integrated into the production render bench.
- Free, consent-forward consumer/judge fitting path exercising Clothsy.
- Payment and receipt progression redesigned so wallets, crypto, proofs, and agents are opt-in rather than exposed by default.
- Ordinary completion paths preserved when crypto is absent or unwanted.
- One measured production shirt case, with provider, timing, cache status and fallback outcome.
- Direct judge link and screenshots. The public video is still pending.

## Submission priorities

The signed-out release and first measurement are complete. The next work is evidence, not new payment features.

1. **Show what changed.** A real integration is easy to miss in a platform tour. Start on the shirt, then show a genuine request changing a shopper's decision if a recording is approved. Keep the [judge guide](./hackthefashion/JUDGES.md) current rather than asking judges to read internal plans.
2. **Measure usefulness.** Count neither requests nor cache hits as accuracy. Inspect each result against its product reference and original, record imperfections and get an independent first impression. Browser QA is not a user study.
3. **Rehearse before spending.** Follow the [recording and cold-read checklist](./hackthefashion/submission.md). Verify publication rights, capture and recovery first. A recorded browser request and an evaluation CLI request would be two submissions; never run both for the same take.
4. **Finish the package.** Add the public 1–3 minute video link to the README and judge guide only after signed-out playback works. Check repository access, screenshots, prior work, testing instructions and Devpost receipt by **2027-01-19 12:00 UTC**.

## Open implementation decisions

- Exact Clothsy request mode: async polling is implemented for user-facing rendering; the evaluation harness uses the same consumer proxy rather than a separate sync path.
- Garment compatibility rules: start with one clearly visible garment per image; use clean product/cutout imagery where available.
- Whether Clothsy applies to any paid/agent path after measurement. Default: no change there during the first slice.
- Which lightweight continuity mechanism belongs in the consumer path. Default: do not add a new account system for the hackathon.
