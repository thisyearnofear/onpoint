# OnPoint | Try-On Commerce

Working outline for HackTheFashion Global'26. **Release gate:** the production URL below must show the saved comparison before it goes into Devpost. A successful API health check is not enough.

## The decision to demonstrate

Would the blue shirt change the proportions of this outfit enough to make it worth shortlisting? Compare the original tee against the collar, sleeves and hem of the Boden Double Cloth Shirt. Keep the shorts and boots in view so the change is easy to judge. The shopper can inspect the actual garment and keep the listing without committing to a purchase.

| Original sample | Garment reference | Saved Clothsy result |
|---|---|---|
| ![Adult sample in graphic tee](../../apps/web/public/assets/1Model.png) | ![Boden blue short-sleeve shirt](./evidence/model1-shirt-garment-boden.png) | ![Same sample wearing the blue shirt](./evidence/model1-shirt-20261224-clothsy.jpg) |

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

## 95-second recording plan

| Time | Screen | Point to make |
|---|---|---|
| 0–8 s | Open directly on both photos. Keep the saved label visible. | Would you keep the tee or try the blue shirt? |
| 8–25 s | Show the garment photo, inspect both looks, then zoom back out. | Compare three details: collar, sleeves, hem. Show what the image cannot tell you about size. |
| 25–45 s | Start a live fitting, show consent and the sample, then choose a garment. Stop before Generate for a zero-credit recording. | A shopper can use their own photo. Do not edit this into a fake request/result sequence. |
| 45–65 s | Explicitly return to the saved comparison. Expand its render details; cut to the archived [production cache check](./evidence/production-judge-path-cache-evidence-20261224.png) labeled as an earlier build. | Separate the original Clothsy timing, a repeat cache hit, and this saved example. |
| 65–83 s | Open the exact listing and point out Save. | The shopping decision survives the fitting. No claim of stock or a sale. |
| 83–95 s | Close on the full comparison and short judge link. | One measured case; more garments and personal photos are available in live mode. |

## Pre-release screenshots

Captured from the standalone build in Daytona, **not the deployed site**: [desktop with timing details](./evidence/daytona-judge-desktop.png), [mobile comparison](./evidence/daytona-judge-mobile.png), [mobile garment selection](./evidence/daytona-judge-picker.png). The picker shows the source domain from the catalog, not proof of a working merchant link.

## Release checklist

- Build a fresh Next standalone bundle with the public build args in [fly.web.toml](../../fly.web.toml). Include `apps/web/public`, `.next/static` and both `assets/htf26` images in the [prebuilt payload](../../Dockerfile.prebuilt). Deploy the web app separately from the API; never reuse an older tarball.
- Verify production signed out at desktop and mobile widths: images, zoom, listing, consent, change photo, no horizontal overflow, no secondary wallet disclosures, no render POST on the saved path. Stop before Generate unless a live attempt has been approved.
- Recapture full and detail screenshots on production. Keep the archived production screenshots labeled as pre-polish cache evidence, not the new design. Confirm rights to publish all footage and imagery.
- Test the explanation with someone new to OnPoint. Can they distinguish what was generated earlier from what they could generate themselves?
- Confirm repository access, prior-work disclosure, public 1–3 minute video playback, testing URL and Devpost submission receipt before **30 Dec 2026, 12:00 UTC**.
