# OnPoint | Try-On Commerce

> **Status — 25 Dec 2026:** the saved comparison described below is temporarily hidden while it is re-rendered against an AI-generated synthetic demo model — the original photos could not be rights-verified, so the entire chain was retired and regenerated ([provenance](synthetic-model-provenance.json)). The re-render is queued behind the Clothsy provider outage announced by the organizers on 25 Dec. Everything else in this walkthrough — consent, samples, garments, listing, wait states — is live now. The measurements quoted are from the retired first render and remain as historical fact until refreshed.

[Open the signed-out fitting room](https://onpoint.trustfall.xyz/lab/try-on?demo=htf26&garment=shirt)

## In one minute

1. **Compare.** Would you keep the graphic tee or shortlist the Boden shirt? The right photo is an archived Clothsy result, not a fresh request.
2. **Inspect details.** Check the collar, buttons and sleeve edges against the garment reference. Choose **Show full look** to see where the hem meets the shorts. This is visual guidance, not a size prediction.
3. **About this saved comparison** shows the original timing. **View shirt listing** opens the same Channel3 item with a save option. Stock, price, sizing and checkout are not verified here.

## Try a different look

From the comparison, choose **Start a live fitting**. Confirm adult-photo consent to load the supplied sample. To switch, choose **Change**, confirm consent again and select a sample or an adult photo you have permission to use. Pick a garment. **Generate AI Try-On** submits the fitting request. No sign-in, payment or wallet is required.

Our first request took about 41 seconds. Check the result's provider and cache label: a cached result is a repeat, and a fallback is not evidence of Clothsy performance. If the service is unavailable, [return to the saved shirt](https://onpoint.trustfall.xyz/lab/try-on?demo=htf26&garment=shirt) without retrying the request.

## What we measured

On 24 Dec 2026 the production consumer proxy returned one uncached, image-conditioned `clothsy-ai` shirt result with no fallback. The API generation path took **40.326 s** including styling work; the full request took **40.700 s**. Neither is a typical latency estimate. Cache checks and the saved comparison are not additional renders.

[Original](../../apps/web/public/assets/1Model.png) · [Product reference](evidence/model1-shirt-garment-boden.png) · [Archived result](evidence/model1-shirt-20261224-clothsy.jpg) · [Measurement and review notes](evidence-ledger.json) · [Cases and visual rubric](evaluation-set.json)

One internal review found the collar and pocket recognizable and the pose preserved. Only one of six planned pairs has been evaluated. This is not an accuracy rate or a test across different bodies.

## What changed

OnPoint already had a wardrobe, fitting room, catalog, rendering providers and optional payment tools. The event work added Clothsy to the existing consumer flow, explicit consent, a five-garment selection, the saved comparison, timed wait and recovery states, result provenance and a bounded evaluation tool.

For eligible consented requests the [web proxy](../../apps/web/app/api/ai/virtual-tryon/route.ts) calls the [try-on route](../../apps/api/routes/ai-virtual-tryon.js). The [Clothsy adapter](../../apps/api/lib/clothsy-tryon.js) normalizes both images, uploads them to `POST /images`, creates an idempotent `POST /tryons` with the two IDs and garment title, then polls `GET /tryons/{id}`. Optional styling errors do not discard the finished image. Other providers remain available.
