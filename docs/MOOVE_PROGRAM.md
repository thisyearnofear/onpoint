# Moove Developer Program — OnPoint

Status: **`pre-application`** (2026-12-23). No account, handle, API key or application exists yet. Everything below marked "verify" must be checked against the live API before being claimed anywhere.

Decision frame: [ADR 0031](./adr/0031-moove-settlement-lane-rails-reactivated.md) — a bounded lane on existing inventory; curator onboarding and supply targets remain deferred.

## Program facts (researched 2026-12-23)

- Fund: $100k total, up to $10k per project, paid in USDC to the project's Moove Handle, milestone-based, no equity. Announced 2026-09-06; no public deadline, cohort size, or selection criteria found — treat as rolling.
- Moove API: `https://api.moove.xyz` (OpenAPI 3.1 at `/openapi.json`, MCP at `/mcp`). Agents: **Receive** (`/v1/payment-link`, crypto + fiat card links), **Send** (`/v1/quote/send` → unsigned tx → local signing → `/v1/transaction` to record the hash → poll status), **Swap** (`/v1/quote/swap`).
- Non-custodial: the API key cannot move money. `fromAddress` must be a signature-connected wallet (`409 SEND_ACCOUNT_NOT_READY` otherwise).
- 33 chains live in the catalogue including **Celo**, Base, Solana, Polygon. Not supported: NEAR, Cardano, Stellar.
- Fees: same-chain same-token free; cross-chain/cross-token 0.02%; Ramp 0.5%. Verify on each quote — do not hardcode economics.
- Rate limits: ~20 quotes/min, ~10 transaction writes/min — batch flows need queuing.
- **Gotcha:** a missing/empty API key does not error on most routes — requests run anonymously without account checks. Every server path must assert the key is configured and fail closed.
- No webhooks in the public schema — status is polling-based.
- Counterparty risk: very small team, no public funded-cohort history. Rails stay additive; nothing existing may come to depend on Moove availability.

## Thesis

> Agents pay in any token on any supported chain; curators get paid in the token and chain they actually use — over fit-aware inventory, with receipts and a public reconciliation ledger.

Today an agent holding USDC on Base cannot execute a cUSD-denominated OnPoint order without manual bridging, and a curator must maintain a Celo or NEAR wallet to be paid. Cross-chain settlement is the exact friction Moove removes, and OnPoint already has everything around the payment moment that thin competitors lack: real inventory, fit evidence, negotiation, spending controls, signed receipts, attribution and a public earnings ledger.

Competitive field (thin but present): generic checkout/paywall pilots and spend guards are the crowded pitches. OnPoint's differentiation is being a live vertical product with implemented commerce depth, not another guard or gateway.

## Current relevant surfaces

- Order checkout: `POST /api/curator/{slug}/order` — 402 challenge, `quote.paymentRails` advertisement, replay-guarded proof re-POST (the pattern the NEAR and PayPal rails already use)
- Try-on payments: x402 cUSD ($0.03–0.05) — micropayments; x402 remains the right primitive here, Moove is **not** a fit for this surface
- Curator payouts: 0xSplits (cUSD), direct (NEAR), operational reconciliation (PayPal)
- Spending controls: ADR 0005 — autonomy threshold under $5, daily caps, allowed actions/tokens/chains, audit logging
- Receipts: public `/receipt/{receiptId}` + `GET /api/receipts/{receiptId}`
- Earnings ledger: `GET /api/curator/{slug}/earnings` — public reconciliation surface
- Agent manifest: `/.well-known/agent.json`

## Milestone plan

### M1 — Moove order rail (agents pay cross-chain)

- `quote.moove` block advertised in `paymentRails` when configured: send-quote payload (recipient, amount, token, chain, expiry), replicating the `quote.near` pattern.
- Agent flow: quote → create Moove send quote → sign locally → broadcast → re-POST `{mooveTxHash, quoteId}` → server verifies via `GET /v1/transaction` + chain receipt → **201** with `paymentMethod: "moove"`.
- Server-side truth: amount/recipient/asset binding comes from the order record, never from agent-supplied fields. Replay guard on tx hash, as with existing rails.
- Spending controls apply unchanged: under-$5 auto-execution threshold, caps, audit log entries naming the rail.
- Evidence: one real mainnet order end-to-end, receipt with explorer links, judge-reproducible without our credentials.

### M2 — Curator payout routing (recipients choose chain/token)

- Curator declares payout preference (chain, token, Moove Handle or raw address) in commerce settings alongside existing wallet config.
- Payout execution via Moove Send with operator approval per batch; per-recipient status tracking and exception handling.
- Reconciliation written to the public earnings ledger — payout tx hashes readable by anyone.
- Evidence: real payout to at least one external recipient on a non-Celo chain, ledger entry, explorer links.

### M3 — Receive payment links (human checkout) + policy hardening

- Payment-link rail for human physical checkout (crypto or fiat card) alongside the PayPal approval-relay — same quote-binding discipline: the link amount is the seller-signed/server-quoted price.
- Operational hardening as its own deliverable: fail-closed key assertions, quote-expiry validation, queueing under rate limits, idempotent re-POSTs, redacted logging.

### M4 — Evidence, docs, distribution

- Public case study: third-party agent transaction (not our own script), cost/latency comparison vs the cUSD-only baseline, documented failure modes.
- Demo video ≤ 3 min; agent-commerce guide updated; manifest capability list updated.

## Open questions for the Moove review call

1. Business-use compliance: sanctions/AML screening on Send, restricted jurisdictions, volume/velocity limits, whether recipients need KYC or bare addresses/handles suffice.
2. Kenya/emerging-market relevance: does the fiat card receive link settle usefully for our curator geography, or is this a crypto-only story in practice?
3. Integrator economics: any revenue share or referral mechanism for routed volume, or is the 0.02% purely cost?
4. Batch semantics: idempotency keys, quote expiry windows, partial-failure behavior on multi-recipient payout runs.
5. Production support: status page, incident channels, SLA expectations for a live commerce integration.
6. Grant mechanics: tranche structure, verification process per milestone, what counts as a "real user", deadline if any.

## Honesty constraints

- Do not claim volume, users or validation that has not happened. The application position is: implemented commerce surface, live deployment, real inventory, zero current Moove volume — milestones are the proof plan.
- NEAR rail evidence is testnet/mock-USDC; PayPal is sandbox-validated. Neither may be presented as production payment volume.
- The curator activation gate (STRATEGY.md Phase 0) still stands: this lane does not imply supply traction.
- x402/cUSD try-on payments stay as-is. Do not force Moove onto micropayment surfaces to pad the integration checkbox list.

## Risks

- **Platform risk** — early-stage counterparty; mitigate by keeping the rail optional and additive.
- **Scope creep** — the lane exists to widen the payment surface of existing commerce, not to reopen supply work. Any task that smells like curator onboarding is out of lane scope.
- **Key management** — signing happens server-side for operator-approved payouts and agent-side for agent orders; keys never in the repo, dedicated low-balance wallets, same discipline as existing rails.
