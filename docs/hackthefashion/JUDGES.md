# OnPoint | Try-On Commerce

**26 Dec 2026:** The fitting room opens on photo selection. The organizers [reported a Clothsy interruption](https://discord.com/channels/1575848656291238001/1578012549457383524) on 25 Dec. Recovery is unverified. The previous comparison was withdrawn because the original model photo's provenance could not be verified.

[Open the signed-out fitting room](https://onpoint.trustfall.xyz/lab/try-on?demo=htf26&garment=shirt)

## In one minute

1. Read the consent notice. If you agree, check it to load [synthetic Model 1](synthetic-model-provenance.json). You don't need to upload a personal photo. **Change** resets consent and lets you choose another sample.
2. Start with the Boden shirt, then select a different garment. Check which piece is selected. **Stop before Generate AI Try-On.** The button can send a real request and another provider may respond.
3. Open the [Boden catalog listing](https://onpoint.trustfall.xyz/s/channel3?item=a5a3c4cc-d672-42df-99c2-b4eb774f4bbb) and look for **Save**. No need to save anything. This is an OnPoint listing, not a retailer checkout. Size, stock and fulfillment are unverified.

## What we measured

On 24 Dec 2026 the production consumer proxy returned one uncached, image-conditioned `clothsy-ai` shirt result with no fallback. The API generation path took **40.326 s** including styling work; the full request took **40.700 s**. Neither is a typical latency estimate. Cache checks and the saved comparison are not additional renders.

On 25 Dec the replacement shirt request reached Clothsy, but `POST /tryons` returned `UNAVAILABLE`. The consumer endpoint returned HTTP 200 with a non-image-conditioned Venice fallback. That is not a successful Clothsy fitting.

**No successful Clothsy result for the current synthetic set yet.** The earlier internal review does not transfer to these inputs. There is no measured sizing accuracy or evidence of fewer returns.

[Product reference](evidence/model1-shirt-garment-boden.png) · [Attempt log](evidence-ledger.json) · [Cases and visual rubric](evaluation-set.json)

## What changed

OnPoint already had a wardrobe, fitting room, catalog, rendering providers and optional payment tools. The event work added Clothsy to the existing consumer flow, explicit consent, a five-garment selection, the saved comparison, timed wait and recovery states, result provenance and a bounded evaluation tool.

For eligible consented requests the [web proxy](../../apps/web/app/api/ai/virtual-tryon/route.ts) calls the [try-on route](../../apps/api/routes/ai-virtual-tryon.js). The [Clothsy adapter](../../apps/api/lib/clothsy-tryon.js) normalizes both images, uploads them to `POST /images`, creates an idempotent `POST /tryons` with the two IDs and garment title, then polls `GET /tryons/{id}`. Optional styling errors do not discard the finished image. Other providers remain available.
