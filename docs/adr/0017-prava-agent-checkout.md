# ADR 0017: Prava Agent Checkout — Scoped-Card Cross-Merchant Purchases

**Status**: Partially implemented — live discovery, binding quote, real sandbox
session, and credential issuance validated; one Browser Harness attempt ended
with an unknown timeout and no merchant order is claimed. Prava's December 2026
Shopping API migration path is assessed below but not implemented.
**Date**: 2026-08-01
**Integration**: `prava` CLI (UCP discovery) + REST `POST /v1/sessions` (payment rail)

> **Implementation outcome (updated 2026-08-02).** The integration landed as a
> **CLI + REST hybrid**, not the pure-MCP client proposed below. Discovery
> (`shop_search` → `shop_product`) shells to the `prava` CLI against production
> UCP; the payment rail runs through REST `POST /v1/sessions` (sandbox) with a
> fallback to CLI `sessions create/poll` + `shop checkout` (live). Key facts
> learned during the build:
> - **Prava's CLI has no sandbox host.** Their docs state sandbox applies only
>   to the SDK/API path, so the sandbox demo necessarily runs on REST.
> - **The real CLI's `sessions poll` returns single-use tokenized credentials**
>   (token + cryptogram + expiry), and `shop checkout` consumes those flags — it
>   does not take a `--payment-session-id`. The facade's credential handling was
>   rebuilt to match this contract (commit `1ee4d36`).
> - **A delivery address is stored for Browser Harness quoting.** The REST
>   sandbox path now authorizes the binding total, including shipping and tax,
>   rather than the discovered listed price.
> - **The Linq webhook is live and verified** (Standard Webhooks signature,
>   line `+14243945528`, all events), and the Prava CLI agent is linked
>   (`aa_01KYZ4G7D34207F74VJSDKBEMM`, active).
> The original MCP-client proposal is retained below for historical context.

> **Update (2026-12-24) — Commerce/Shopping API reassessment.** Prava's
> 2026-12-23 Commerce API (documented as the Shopping API) materially
> improves the integration boundary that shaped this ADR: product discovery,
> variant selection, final-price quoting, and quote-backed checkout are now
> documented as first-class REST API operations, with a sandbox free tier.
> This is a migration opportunity, not evidence of a completed OnPoint order.
> The hackathon-era text below remains the accurate record of what was built
> and validated at the time; do not read the new API into the existing
> implementation until the migration described below is actually performed
> and verified.

## Context

OnPoint's existing payment rails (cUSD/USDC x402 on Celo, USD₮0 on XLayer
via the OKX A2MCP facade — ADR 0016) are **crypto-native, pay-per-call**
micropayment rails: a caller pays a small fee to invoke an endpoint. They
serve try-on fees and on-chain curator checkout, but they do not let an
agent **complete a real purchase at a real merchant with a user's card.**

The [Agentic Commerce Hackathon](https://docs.prava.space) requires every
submission to use **Prava** meaningfully and centrally, and judges will
reject "a payment session alone is not a completed order" and "a mocked
payment presented as a transaction." Prava is the right tool for that bar.

### What Prava is (and is not)

Prava is **not** an x402-style pay-per-call rail and cannot be wrapped with
an OKX-style 402 facade. Prava is a **programmable card-payment proxy**:

1. Backend creates a **session** (`POST /v1/sessions`) pinning an order —
   `total_amount`, `currency`, and a `merchant_details` object that is
   explicitly *"the business the cardholder is buying from, **not your
   application**."*
2. The cardholder enters their card on **Prava's secure surface** (embedded
   iframe via `@prava-sdk/core`, or hosted redirect) and approves with a
   **passkey** (WebAuthn). New device first needs an issuer OTP (sandbox
   OTP `456789`).
3. Prava applies layered **guardrails**: owner account controls → passkey →
   mandate amount cap → 15-min session → one-time credential.
4. Prava returns a **one-time card credential** (`token` + `dynamic_cvv` +
   expiry) — single-use, **merchant-locked, amount-scoped**.
5. **The merchant charges that credential at checkout**, then the caller
   reports the processor's actual `APPROVED`/`DECLINED` outcome via
   `report-status`. Re-poll → `completed` or `failed`.

Two integration families behave very differently around "sandbox" vs
"a completed order":

| | SDK/API (REST) | Agentic shopping (UCP + Browser Harness) |
|---|---|---|
| Flow | session → card entry → passkey → poll token → **you charge at your checkout** → report | `prava shop search → product → quote → checkout` — **Prava completes the real Shopify checkout** → `ord_…` |
| Sandbox | ✅ self-serve, no real money | ❌ CLI/MCP is **production-only**, real cards |
| OnPoint builds a PSP? | Yes — Prava sandbox cards are test credentials and do not prove a merchant charge | **No** — Prava charges the merchant itself |
| "Completed order" strength | Weak: sandbox run stops at credential + your `report-status`; no real merchant charge | **Strong**: a real order placed at a real merchant |

### The decision constraint

For a defensible hackathon submission, the headline demo must be a **real
completed order at a real merchant**, not a sandbox session that stops at
credential issuance. Prava's UCP supports real fashion brands (SKIMS, Alo
Yoga, Everlane, Glossier, Fashion Nova) — a perfect category fit for
OnPoint. The catch: UCP/CLI/MCP is **production-only with real cards**, so
the demo needs the hackathon's temporary production access (Aug 1–8,
reviewed case-by-case) and a real card for a small real charge.

## Decision (target product direction)

Build toward **OnPoint as an AI stylist agent that can fulfill a style intent
through Prava**, surfaced with a Linq iMessage App status card. The hackathon
build reaches live UCP discovery, a binding quote, and real Prava sandbox
credential readiness. One external Browser Harness checkout attempt timed out
without a definitive processor outcome, so it was not retried or reported.

### The original insight

The target architecture fulfills one style intent across multiple merchants,
with separate scoped credentials per brand. The shipped v1 prepares one
merchant session; multi-merchant sequencing and completed orders are unshipped.

### Target architecture (not all stages shipped or validated)

```
User (iMessage, via Linq number)
      │  text: "outfit me for a rooftop brunch, $120"
      ▼
OnPoint agent backend
  │  ├─ styling: compose a look from UCP brands (Alo pants + Everlane top)
  │  ├─ try-on: IDM-VTON renders the real garments on the user's photo
  │  └─ MCP client → Prava
  │        prava shop search → product → quote (per merchant)
  │        binding totals + "agent may spend up to $X, scoped per-merchant"
  ▼
Linq iMessage App card (mutates through states)
  look board → try-on render → quote+trust → checkout → confirmed order
      │
      │  passkey approval → one-time scoped credential per merchant
      ▼
prava shop checkout (per merchant, real card, production)
      │  Browser Harness completes the real Shopify checkout
      ▼
ord_abc (Alo) · ord_def (Everlane)  →  OnPoint receipt + attribution ledger
```

**Integration choice: CLI for discovery + REST for payment.** UCP product
discovery (`shop_search` → `shop_product`) runs through the `prava` CLI
against production UCP (free, no payment). The payment rail has two
transports behind one facade: (a) the CLI path (`sessions create` → `poll` →
`shop checkout`) for live production with a real card, and (b) the REST SDK/API
path (`POST /v1/sessions` → `payment-result` → `report-status`) for sandbox
with a test card. Prava's CLI has **no sandbox host** (their docs: "agent-linked
payments use real cards; sandbox applies to the SDK/API path"), so the sandbox
demo necessarily runs on REST. OnPoint's backend shells to the `prava` CLI +
calls the REST API directly, and is a **Linq sender to iMessage** + the
**OnPoint try-on/styling engine**.

### Original delivery plan and current result

- **Planned must-land core**: one real completed UCP order at one fashion brand,
  flowing styling → try-on → quote → scoped-card checkout → confirmation,
  rendered as a mutating iMessage App card. Lands before any stretch work.
- **Unshipped stretch**: multi-item look across 2 merchants (2 scoped checkouts — the
  "shop across merchants" insight) + 👍-tapback group-chat voting.
- **Sandbox/demo rail (validated through credential readiness)**: REST SDK/API session flow (`POST /v1/sessions`
  + hosted card entry + `payment-result` + `report-status`) against
  `sandbox.api.prava.space` with `sk_test_*` keys. No real money. This is the
  primary active path on production (the only path with a sandbox). Session
  creation and credential issuance work. Browser Harness checkout was attempted
  once; its unknown timeout was preserved without fabricating `report-status`.

### Tracks targeted

| Track | Reward | How |
|-------|--------|-----|
| Prava finalists | $10k credits | Prava IS the checkout (central) |
| Visa Intelligent Commerce | $5k cash | requested merchant/amount + hosted verification + observed credential readiness |
| Linq iMessage Agent | $1k + $5k credits | live send and signed webhook validated; completed mutation unobserved |
| Localhost startup-ready | $5k Anthropic | existing live product + credible continuation |
| OpenAI / Senso | (optional) | styling reasoning / verified merchant context — only if core is green |

## December 2026 reassessment — REST-native quote-backed checkout

Prava's Commerce/Shopping API launch (2026-12-23) closes much of the boundary
that made this hackathon integration awkward. It does **not** retrospectively
complete the missing merchant order, and it is not yet part of OnPoint's
implementation.

### What changed

| Hackathon-era constraint | Documented Shopping API shape | Consequence for OnPoint |
|---|---|---|
| Discovery ran by shelling to the production-only `prava` CLI | `POST /v1/shop/search` and `POST /v1/shop/fetchProduct` are REST endpoints authenticated by the application secret key | Discovery can move behind the existing facade without a linked-agent CLI dependency |
| Quotes came from the CLI and revolved around a merchant checkout session id | `POST /v1/shop/quote` returns a `quote_id`, final amount, item/shipping/tax breakdown, shipping options, checkout terms, warnings, and expiry | The order record should store the quote and its expiry instead of reconstructing price truth from discovery output |
| REST sessions used custom merchant/product payloads and stopped at credential issuance | `POST /v1/sessions` can be created from the quote with `purchase_context: { quote: true, quote_id }`; amount and currency must match the quote total | Session creation no longer duplicates merchant or line-item state, reducing drift between what was quoted and what was approved |
| OnPoint passed token/cryptogram/expiry into `shop checkout` | For quote-backed checkout, Prava completes the merchant checkout after approval; payment results are credential-free transaction summaries plus `merchant_res` | The quote-backed path can remove raw one-time credential handling and treat `/checkout` as a polling/refresh transition rather than an OnPoint-executed payment action |
| Browser Harness outcome could be unknown | `merchant_res.status` can still be `unknown`; docs warn not to place the order again until the result is known | The truthful `checkout_unknown` state remains necessary; automation must not double-submit a merchant order |

### Constraints that still matter

- **Coverage is not arbitrary web checkout.** Current documented protocol coverage is UCP/participating Shopify merchants, with selected non-protocol merchants configured individually. Treat broad merchant-count marketing as distribution potential, not proof that any merchant OnPoint names can be checked out today.
- **One merchant per quote/session.** Items in a quote must belong to the same merchant. A multi-brand look still requires separate quotes, sessions, approvals, and merchant orders; there is no atomic cross-merchant cart.
- **Quotes are asynchronous and short-lived.** A quote can take up to about a minute and is valid for up to five minutes in the API reference; the launch marketing says “about 15 minutes,” so treat the stricter API contract as authoritative. The session must be created — and the shopper must approve — before expiry. The messaging UX needs explicit “approve now” and “refresh quote” states.
- **The final amount is authoritative.** Use the quote's `final_amount`, not a sum of displayed items, and do not create a session for a different amount or currency.
- **Sandbox capacity is finite.** The sandbox free tier is 50 successful searches, 50 successful product fetches, and 20 quotes per application, and the totals do not reset. Unit tests should use fixtures; reserve sandbox calls for contract and end-to-end verification.
- **Sandbox simulation is not fulfillment.** `sandbox_simulation` can exercise completed-order UI after a terminal merchant payment outcome, but `observed_result` preserves what actually happened. Never fulfill, ship, or claim a real merchant order from a simulated success.
- **Bring-your-own discovery is gated.** Prava supports using its payment/checkout layer with external discovery only in production on a paid plan and after contacting support. This does not yet bridge OnPoint's own curator inventory into Prava.
- **Issuing-country support needs direct confirmation.** Launch materials say cards issued in 13 countries are supported and name the US, Canada, Australia, Singapore, and Japan, but the docs do not publish the full authoritative list. A launch-thread reply reportedly said UK/EU-issued cards were not yet enabled; that claim could not be independently verified from the docs on 2026-12-24. Treat UK/EU production card support as unconfirmed until Prava support answers directly, especially for a UK-based operator, and do not confuse Prava's many supported pricing currencies with card issuing countries.
- **Merchant support does not imply fulfillment.** Even a real `merchant_res.orderId` is an order-placement proof, not evidence of delivery quality, returns, inventory accuracy, or customer support.

### Migration shape when this lane is reopened

The existing facade already has the right product-level state machine, so the
migration should be transport- and state-model-focused rather than a rewrite:

1. Implement REST-backed versions of `shopSearch`, `shopProduct`, and
   `shopQuote` in `apps/api/lib/prava-client.js`, keeping the facade-facing
   normalized shapes stable where possible.
2. Store the opaque `quote_id`, `final_amount`, amount breakdown, selected
   shipping option, checkout terms, warnings, merchant, and expiry on the order.
3. Create sessions with the quote-backed `purchase_context` object. Do not send
   a custom merchant/product payload for the same order.
4. Poll `GET /v1/sessions/{sessionId}/payment-result` as a quote-backed
   checkout: read top-level `status`, canonical errors, `transactions`,
   `merchant_res`, and `observed_result`; do not expect token, CVV, or expiry
   in this path.
5. Preserve `/prava/order/:id/checkout` only as a compatibility/refresh
   transition while the client contract settles. Prava, not OnPoint, executes
   the merchant checkout in the new model.
6. Add contract fixtures for quote expiry, shipping-option change, quote/session
   amount mismatch, multiple merchants, unknown merchant outcome, simulated
   sandbox completion, and `TRIES_EXHAUSTED`.
7. Validate one real sandbox quote-backed lifecycle before touching production,
   and record the exact evidence level separately from any real production
   merchant order.

### Usefulness to OnPoint, assessed 2026-12-24

| Horizon | Assessment | Reason |
|---|---|---|
| HackTheFashion Global'26, before submission | **Low / explicitly out of scope** | It does not improve Clothsy render quality, latency, consent, judge access, or the evaluation evidence being scored this week. Starting a payment migration now would repeat the old failure mode of comfortable infrastructure work displacing the judgeable artifact. |
| Post-submission commerce evidence | **High** | It directly targets OnPoint's weakest Prava evidence gap: no completed merchant order. A quote-backed lifecycle could produce stronger proof than the current credential-issuance-only sandbox path. |
| Fit with OnPoint inventory | **Partial** | UCP fashion merchants are category-aligned, but OnPoint's own curator/Channel3 inventory is not automatically covered. Bring-your-own discovery is production/paid-plan/support-gated, so the migration does not yet close the loop for the exact retail-linked garments used in the HackTheFashion demo. |
| Implementation cost | **Moderate, bounded if treated as transport migration** | The existing facade state machine can survive, but quote expiry, one-merchant-per-session splitting, credential-free result handling, unknown merchant outcomes, and sandbox simulation labeling all need contract tests. |
| Evidence value | **Potentially strong, only after a real lifecycle** | Docs and sandbox fixtures are not evidence. Sandbox simulation is useful for UI states but explicitly not fulfillment. The valuable artifact is a real quote-backed merchant order with the unknown-outcome path handled honestly. |

Verification notes for the reassessment: the API references checked on 2026-12-24 confirm the REST search/product/quote shape, 50/50/20 non-resetting sandbox free tier, quote expiry of up to five minutes, quote-backed `purchase_context`, credential-free quote-backed payment results, `merchant_res` including `unknown`, Browser Harness checkout, UCP/participating-Shopify coverage, and sandbox-simulation labeling. The launch blog confirms the 2026-12-23 launch, Visa/Mastercard support, and the 15,000+ merchant marketing claim; that merchant count remains distribution potential rather than proof that any particular merchant can be checked out.

## Consequences

### Intended benefits (not transaction evidence)

- **Clear completion target** — progress from recommendation to merchant order.
- **Differentiated insight** — try-on before requesting payment permission.
- **Trust surface** — explicit requested amount and merchant, required passkey,
  expected credential controls, and observed outcome.
- **Non-destructive** — OnPoint's cUSD/x402 + OKX rails and inventory are
  untouched and disclosed as pre-existing; Prava is a new rail, not a
  replacement.

### Negative / risks

- **Production access gating** — UCP/MCP is production-only; the headline
  demo depends on hackathon temp production access being approved. Mitigation:
  request access immediately; SDK/API sandbox fallback keeps a demo possible.
- **Real card in demo** — a small real charge per demo run. Accepted by the
  builder; only used in the recorded video + approved live demo.
- **External checkout dependency** — Browser Harness drives a live Shopify
  checkout that can change. Mitigation: recorded video for the real order;
  sandbox fallback for live judge demo.
- **Resolved credential blocker / remaining checkout boundary** — earlier cards returned
  `DEVICE_BINDING_FAILED: 409` before WebAuthn in Brave and Safari. A later
  team-recommended card reached issuer OTP but then returned
  `FETCH_AGENTIC_CREDS_ERROR: Visa 400 — Fetching cryptogram failed`. Prava's
  subsequent card ending 2119 produced `Creds_Generated`; OnPoint confirmed
  `credential_ready`. The exact-total Browser Harness attempt then timed out
  without a definitive processor outcome; it was not retried or reported.
- **UCP image → OnPoint try-on compatibility** — IDM-VTON must render a
  UCP product image on a person photo. Validate on day 1; fall back to the
  free-tier "similar style" render or skip try-on for that item if it fails.
- **Scope creep** — MCP + Linq + try-on + multi-merchant in 48h. Guard the
  single-order spine ruthlessly.

### Future work

- Bridge OnPoint's own curator physical inventory into the Prava card path
  (requires OnPoint to become a card-accepting merchant via a PSP — out of
  scope for the weekend).
- Mandates (approve once, charge within caps) for repeated try-on fees
  instead of per-call sessions.
- Recurring "style subscription" via Prava recurring mandates.

## References

- Prava docs: https://docs.prava.space/
- Prava changelog (Shopping API, 2026-12-23): https://docs.prava.space/changelog
- Prava Commerce API launch post: https://www.prava.space/blog/prava-commerce-api
- Prava Shopping API overview: https://docs.prava.space/api-reference/shop/overview
- Prava quote contract: https://docs.prava.space/api-reference/shop/quote
- Prava quote-backed session contract: https://docs.prava.space/api-reference/create-session
- Prava payment-result contract: https://docs.prava.space/api-reference/get-payment-result
- Prava commerce-protocol coverage: https://docs.prava.space/integration/protocols
- Prava Browser Harness behavior: https://docs.prava.space/integration/browser-harness
- Prava sandbox simulation boundary: https://docs.prava.space/api-reference/testing#simulate-successful-payment-completion
- Prava MCP: `https://mcp.pay.prava.space/mcp`
- Prava REST: `https://sandbox.api.prava.space/v1/sessions` (sandbox) /
  `https://api.prava.space` (production)
- Prava skills: `Prava-Payments/prava-skills` (`prava-shopping`,
  `prava-sdk-integration`)
- Linq hackathon: https://linqapp.com/hackathon
- [ADR 0016: OKX A2MCP Facade](./0016-okx-a2mcp-facade.md) — the *contrast*:
  OKX is a pay-per-call x402 rail; Prava is a card-credential proxy. The OKX
  facade pattern does **not** apply to Prava.
- [AGENTS.md](../../AGENTS.md)
- Hackathon archive: HACKATHONS.md (removed — see git history)
