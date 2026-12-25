# OnPoint | Try-On Commerce

Internal production notes. [Judge walkthrough](./JUDGES.md) · [Release record](../HACKTHEFASHION_GLOBAL_26.md#2026-12-25-production-release). The signed-out shirt link passed on Fly v96.

> **2026-12-25 provenance correction in progress.** The original demo photos could not be rights-verified (possibly real-person imagery; the depicted person's consent cannot be evidenced). Under the worst-case assumption they are retired: the archived shirt comparison is hidden in production, all demo samples are replaced by AI-generated synthetic adults ([provenance](./synthetic-model-provenance.json)), and the shirt render will be repeated against a synthetic model. **Blocked on provider:** the Clothsy try-on API is in a multi-day provider outage (organizer announcement, event Discord, 2026-12-25 07:17 UTC); the submission deadline is officially extended to 2027-01-21 and credit compensation is promised on restoration. A first re-render attempt on 2026-12-25 15:05 UTC was rejected provider-side before try-on creation — zero credits consumed, no integration defect. The walkthrough below describes the target state once the re-render lands; the retired render's measurements remain below as historical fact, clearly marked.

## The decision to demonstrate

Would the blue shirt change the proportions of this outfit enough to make it worth shortlisting? Compare the original tee against the collar, sleeves and hem of the Boden Double Cloth Shirt. Keep the shorts and boots in view so the change is easy to judge. The shopper can inspect the actual garment and keep the listing without committing to a purchase.

| Original sample | Garment reference | Saved Clothsy result |
|---|---|---|
| ![Adult sample in graphic tee](../../apps/web/public/assets/1Model.png) | ![Boden blue short-sleeve shirt](./evidence/model1-shirt-garment-boden.png) | ![Same sample wearing the blue shirt](./evidence/model1-shirt-20261224-clothsy.jpg) |

## Market context for the impact narrative

Citable, third-party. Use in the Devpost impact section; do not inflate into performance claims about OnPoint itself.

- 73% of online shoppers returned at least one clothing item in the past year because of fit; only 1% say their size is consistent across brands; 27% deliberately order multiple sizes to return the rest (Popsy Clothing, Fit Fix Report 2026, 1,813 UK shoppers + 273k Trustpilot reviews).
- 67% of Gen Z online shoppers say fit assurance is the defining purchase factor; 50% abandon apparel purchases when sizing is uncertain; 60% are unlikely to shop with a retailer again after a return (True Fit, 1,000+ UK consumers, 2023).
- Poor fit (43%) and inconsistent sizing (36%) are top purchase deterrents after cost and quality (Vogue Business, 687 US/UK readers, 2025).
- Secondhand amplifies it: Depop/Vinted buyers cannot return at all and rely on manually requesting flat measurements from sellers, often ghosted or misinformed (iNews, "Nothing fits and no one replies", 2023). Retained as narrative evidence only — not a separate recruiting audience.

Monetization framing: the shopper is the user, not the customer — fit assurance is a conversion factor shoppers expect free. The payer is the beneficiary of the outcome: retailers (affiliate commission on referred sales — the model the fashion content industry already runs on) and curators (per-sale commission through storefronts, OnPoint's existing architecture). Validation target: measured click-through plus documented shopper decisions, not new commerce features.

## Judge walkthrough

1. Open the [fitting room](https://onpoint.trustfall.xyz/lab/try-on?demo=htf26&garment=shirt) signed out. The two photos compare a supplied adult sample and a **pre-generated** result. No request to render an image is necessary.
2. Choose **Inspect details**, then **Show full look**. Compare the button placket and sleeve edges with the product photo. The hem gives a styling cue, not a measurement.
3. **View shirt listing** leads to the [exact Channel3 entry](https://onpoint.trustfall.xyz/s/channel3?item=a5a3c4cc-d672-42df-99c2-b4eb774f4bbb). Show the save option. This is a catalog reference, not a stock or fulfillment guarantee.
4. Optional: return to the comparison and choose **Start a live fitting**. Confirm adult-photo consent for the supplied sample. **Change** allows a different supplied sample or an adult photo you have permission to use. Select one garment.
5. **Generate AI Try-On** requests a result. Allow time: our first production request took about 41 seconds. Read the result label: a repeat may be cached; an alternate provider is not Clothsy evidence. If the service is unavailable, return to the saved shirt comparison. No sign-in, payment or wallet is needed to evaluate the fitting.

## Evidence for the technical explanation

- **Prior work:** OnPoint already had wardrobe and fitting-room UI, storefronts, multiple image providers and optional payment rails. Do not present the whole platform as new.
- **Event work:** additive Clothsy integration, opt-in photo handling, demo selection, comparison, result provenance, wait and recovery states, evaluation tooling, and a narrower payment/receipt disclosure flow. Keep the live demo focused on the garment.
- **Request path:** the [consumer proxy](../../apps/web/app/api/ai/virtual-tryon/route.ts) sends `generate-outfit-image` to the [API](../../apps/api/routes/ai-virtual-tryon.js). For an eligible consented request, the [adapter](../../apps/api/lib/clothsy-tryon.js) normalizes both inputs, uploads them via `POST /images`, submits both IDs and the garment title to `POST /tryons` with an input-derived idempotency key, then polls `GET /tryons/{id}`. The key never enters the browser.
- **Measured:** [one live sample](./evidence-ledger.json), 24 Dec 2026. HTTP 200, `clothsy-ai`, image-conditioned, uncached, no fallback. **40.326 s** in the API's generation path (including styling work, not isolated inference time); **40.700 s** end to end. Balance 20 to 19. Subsequent desktop and mobile-emulated cache checks left it at 19. Neither a cached response nor the static comparison is a second measurement.
- **Visual inspection:** one internal reviewer scorecard, five dimensions at 2/2 for this case only. The shirt color, collar and pocket remain identifiable; the pose and lower outfit remain recognizable. [Six cases defined](./evaluation-set.json) does not mean six evaluated. No accuracy percentage, body diversity, size prediction, reduction in returns or completed-order claim.

## Before recording

- **Rights resolved by replacement.** Demo photos are now AI-generated synthetic adults with [documented generation provenance](./synthetic-model-provenance.json) — no real person is depicted, so likeness consent is not required. Remaining confirmations: garment imagery usage in the public video (retailer product photos, evaluation framing) and keeping rehearsal captures private. The retired photos and first render stay out of all published material.
- **Cold read (pending).** Give someone unfamiliar with OnPoint only the shirt link and 60 seconds. Ask them not to generate or save. Afterwards ask: What decision would you make, and which detail helped? Which image was made earlier? How would you try your own photo? What can this not tell you? Record the date, device, first hesitation, answers and one change without identifying the tester. Do not count automation as a participant.
- **No-spend rehearsal.** Start recording before opening the [dress fitting](https://onpoint.trustfall.xyz/lab/try-on?demo=htf26&garment=dress). Confirm consent for the default Model 1, choose **Change**, re-confirm consent and explicitly select **Model 2**. Verify the Akris abstract-print silk dress and stop before Generate. Review playback. Keep mocked recovery tests out of the video.

### Rehearsal record — 25 Dec 2026

- **Production, no submission:** In Daytona, the signed-out dress flow reached Model 2 with the Akris dress selected at 1440×820 and 390×844. Change cleared consent. The mobile page did not overflow. A private 34-second desktop recording stopped before Generate and passed a playback check. No render or save request was sent.
- **Controlled failures, not provider evidence:** Blocking the archived shirt image exposed the retry action; restoring access and retrying recovered the comparison. In a separate offline browser test a simulated 504 surfaced an error without automatic retry. One manual retry preserved the consented Model 2 and dress inputs and displayed the simulated Venice fallback as an approximation with its reason. This does not establish live retry cost or provider availability.
- **Edit note:** The picker occupies a small part of the desktop frame. Crop to the consent and garment controls for readability, let thumbnails settle and trim the idle tail. This rehearsal is not a finished video or a second measured case.

## One possible live take — not authorized

Only after specific approval for `model2-dress`, check the actual balance, pending entries and [budget](../HACKTHEFASHION_GLOBAL_26.md#clothsy-credit-and-evidence-budget). Stop if unknown or one attempt could breach the 16-credit reserve. The CLI lock does not cover browser traffic. Use one operator, reserve a pending entry in the ledger before submission and enforce a one-request limit; do not also run the live CLI. If those controls are not in place, stay in rehearsal.

Capture one continuous take through the result. Record provider, cache status, fallback, image conditioning, try-on ID, API and end-to-end timing, and reconcile the balance afterwards. Stop on timeout, interruption, fallback, cache hit or uncertain outcome; do not retry for footage. Keep signed URLs and personal data out of published evidence. Compare print continuity, drape, hem and pose against the originals using the existing rubric. Record flaws and whether the preview helps a shortlist decision. Do not generalize to sizing or accuracy across bodies.

## 95-second edit plan

| Time | Screen and narration |
|---|---|
| 0–8 s | Saved shirt before/after with label visible. Would you keep the tee or shortlist the shirt? |
| 8–25 s | Inspect collar, sleeves and hem against the reference. Explain the sizing limit. |
| 25–45 s | Show consent, Model 2 and the Akris dress. Show Generate only in a genuine approved take. |
| 45–65 s | If captured, show the actual wait and result, label any time compression with the real elapsed time, and identify the provider and outcome. Otherwise explicitly return to the saved shirt and its original timing. Never splice a rehearsal into a result. |
| 65–83 s | Point out one preserved detail or distortion and explain the shortlist decision. Open the corresponding listing and show the Save option, not a sale. |
| 83–95 s | Close on the comparison and judge link. Report only measured cases; distinguish earlier work from the event upgrade. |

## Release checklist

- [x] Fly v96 signed-out desktop and mobile checks. The [Daytona desktop](./evidence/daytona-judge-desktop.png), [mobile](./evidence/daytona-judge-mobile.png) and [picker](./evidence/daytona-judge-picker.png) images are pre-release. The [earlier production cache check](./evidence/production-judge-path-cache-evidence-20261224.png) predates the saved comparison.
- [ ] Clear rights and select production screenshots, including detail view. Keep private captures out of Git until cleared.
- [ ] Complete the independent cold read and address any confusion.
- [ ] Verify repo access, prior-work disclosure, public video playback signed out, testing URL and Devpost receipt by **30 Dec 2026, 12:00 UTC**.
