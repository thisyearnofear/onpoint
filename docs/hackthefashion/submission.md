# OnPoint | Try-On Commerce

[Current judge walkthrough](./JUDGES.md) · [Release history](../HACKTHEFASHION_GLOBAL_26.md#2026-12-25-production-release) · [Shopper interviews](./tester-program.md)

**26 Dec 2026:** Use the signed-out picker, not a saved comparison. Only the fitting-room samples have been replaced. The original shirt result and related screenshots are withdrawn; do not use them in the video. A synthetic shirt attempt on 25 Dec reached Clothsy but returned `UNAVAILABLE` at creation. The fallback was not garment-conditioned. Billing is unconfirmed; reconcile before any further attempt. Check for service restoration first.

## The decision to demonstrate

Would you shortlist the Boden Double Cloth Shirt? Before a render, record what is missing from the product photo. After a verified synthetic result, compare the collar, sleeves and hem against the reference and check whether the jeans, pose and face changed. Ask what, if anything, changed the decision. A preview cannot confirm size or stock.

## Market context for the impact narrative

- In [Popsy's survey](https://www.popsyclothing.co.uk/blogs/news/popsy-fit-fix-report-2026-online-clothing-sizing-uk) of 1,813 UK customers, 73% reported a fit-related clothing return in the past year. This is a retailer's customer sample, not all shoppers.
- [Vogue Business](https://www.vogue.com/article/sizing-is-stopping-consumers-from-shopping-heres-what-brands-need-to-know) surveyed 687 US and UK readers: 43% cited poor fit and 36% inconsistent sizing as purchase deterrents. Neither study shows that a visual preview prevents returns.
- [One secondhand shopper's experience](https://inews.co.uk/opinion/real-problem-vinted-depop-2753015) illustrates measurement and return friction, not a universal no-returns policy. Background only, not a second recruiting audience.

**Monetisation hypothesis:** a retailer might pay commission on an attributable sale. First test whether shoppers want more listing details. An OnPoint listing click is not a retailer visit, a sale or proof that anyone will pay. Do not promise commissions, add checkout or recruit sellers for this test.

## Evidence for the technical explanation

- **Prior work:** OnPoint already had wardrobe and fitting-room UI, storefronts, multiple image providers and optional payment rails. Do not present the whole platform as new.
- **Event work:** additive Clothsy integration, opt-in photo handling, demo selection, comparison, result provenance, wait and recovery states, evaluation tooling, and a narrower payment/receipt disclosure flow. Keep the live demo focused on the garment.
- **Request path:** the [consumer proxy](../../apps/web/app/api/ai/virtual-tryon/route.ts) sends `generate-outfit-image` to the [API](../../apps/api/routes/ai-virtual-tryon.js). For an eligible consented request, the [adapter](../../apps/api/lib/clothsy-tryon.js) normalizes both inputs, uploads them via `POST /images`, submits both IDs and the garment title to `POST /tryons` with an input-derived idempotency key, then polls `GET /tryons/{id}`. The key never enters the browser.
- **Measured:** [one live sample](./evidence-ledger.json), 24 Dec 2026. HTTP 200, `clothsy-ai`, image-conditioned, uncached, no fallback. **40.326 s** in the API's generation path (including styling work, not isolated inference time); **40.700 s** end to end. Balance 20 to 19. Subsequent desktop and mobile-emulated cache checks left it at 19. Neither a cached response nor the static comparison is a second measurement.
- **Visual inspection — historical, withdrawn result:** one internal reviewer scorecard, five dimensions at 2/2 for this case only. The shirt color, collar and pocket remain identifiable; the pose and lower outfit remain recognizable. [Six cases defined](./evaluation-set.json) does not mean six evaluated. No accuracy percentage, body diversity, size prediction, reduction in returns or completed-order claim.

## Before recording

- **Publication review pending.** The [synthetic inputs](./synthetic-model-provenance.json) replace unverifiable photos for fitting-room evaluation. Check generation terms, organizer eligibility and garment/output publication rights before recording for public use. Keep rehearsal clips private.
- **Cold read pending.** Use the [tester protocol](./tester-program.md). Until a replacement exists, ask about selection, not an unseen comparison.
- **No-spend rehearsal.** Start recording before opening the [dress fitting](https://onpoint.trustfall.xyz/lab/try-on?demo=htf26&garment=dress). Confirm consent for the default Model 1, choose **Change**, re-confirm consent and explicitly select **Model 2**. Verify the Akris abstract-print silk dress and stop before Generate. Review playback. Keep mocked recovery tests out of the video.

### Rehearsal record — 25 Dec 2026

- **Production, no submission:** In Daytona, the signed-out dress flow reached Model 2 with the Akris dress selected at 1440×820 and 390×844. Change cleared consent. The mobile page did not overflow. A private 34-second desktop recording stopped before Generate and passed a playback check. No render or save request was sent.
- **Controlled failures, not provider evidence:** Blocking the archived shirt image exposed the retry action; restoring access and retrying recovered the comparison. In a separate offline browser test a simulated 504 surfaced an error without automatic retry. One manual retry preserved the consented Model 2 and dress inputs and displayed the simulated Venice fallback as an approximation with its reason. This does not establish live retry cost or provider availability.
- **Edit note:** The picker occupies a small part of the desktop frame. Crop to the consent and garment controls for readability, let thumbnails settle and trim the idle tail. This rehearsal is not a finished video or a second measured case.

## Live take after recovery and reconciliation

Only after specific approval for `model2-dress`, check the actual balance, pending entries and [budget](../HACKTHEFASHION_GLOBAL_26.md#clothsy-credit-and-evidence-budget). Stop if unknown or one attempt could breach the 16-credit reserve. The CLI lock does not cover browser traffic. Use one operator, reserve a pending entry in the ledger before submission and enforce a one-request limit; do not also run the live CLI. If those controls are not in place, stay in rehearsal.

Capture one continuous take through the result. Record provider, cache status, fallback, image conditioning, try-on ID, API and end-to-end timing, and reconcile the balance afterwards. Stop on timeout, interruption, fallback, cache hit or uncertain outcome; do not retry for footage. Keep signed URLs and personal data out of published evidence. Compare print continuity, drape, hem and pose against the originals using the existing rubric. Record flaws and whether the preview helps a shortlist decision. Do not generalize to sizing or accuracy across bodies.

## Future edit plan (requires a verified replacement shirt result)

| Time | Screen and narration |
|---|---|
| 0–8 s | Saved shirt before/after with label visible. Would you keep the tee or shortlist the shirt? |
| 8–25 s | Inspect collar, sleeves and hem against the reference. Explain the sizing limit. |
| 25–45 s | Show consent, Model 2 and the Akris dress. Show Generate only in a genuine approved take. |
| 45–65 s | If captured, show the actual wait and result, label any time compression with the real elapsed time, and identify the provider and outcome. Otherwise explicitly return to the saved shirt and its original timing. Never splice a rehearsal into a result. |
| 65–83 s | Point out one preserved detail or distortion and explain the shortlist decision. Open the corresponding listing and show the Save option, not a sale. |
| 83–95 s | Close on the comparison and judge link. Report only measured cases; distinguish earlier work from the event upgrade. |

## Release checklist

- [x] Historical v96 desktop and mobile checks. These are not evidence for the replacement samples. Repeat after restoring the comparison.
- [ ] Clear rights and select production screenshots, including detail view. Keep private captures out of Git until cleared.
- [ ] Complete the independent cold read and address any confusion.
- [ ] Verify repo access, prior-work disclosure, public video playback signed out, testing URL and Devpost receipt by **19 Jan 2027, 12:00 UTC**.
