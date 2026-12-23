# ADR 0031: Moove Settlement Lane — Payment Rails Reactivated as a Bounded Program Lane

**Status**: Accepted
**Date**: 2026-12-23
**Amends (in part)**: [ADR 0023](./0023-consumer-engine-first-curators-deferred.md) §2 — the deferral of payment-rail and agent-commerce feature work only. The consumer-engine-first decision, the curator activation gate, and the supply deferral all stand.
**Related**: ADR 0005 (agent spending controls), ADR 0010 (agent storefront checkout), ADR 0012 (x402 facilitator), ADR 0018 (x402-first monetization)

## Context

ADR 0023 deferred three distinct things under one umbrella: curator onboarding, merchant tooling/supply targets, and payment-rail/agent-commerce feature work. The reason was demand-side: no audience, no justification for supply effort, and product focus on the consumer retention engine.

The Moove Developer Program changes the cost side of that calculus for one narrow slice. Moove (moove.xyz) runs a milestone-based developer fund — up to $10k in USDC per approved project — for real products built on Moove Agentic Payments: a non-custodial settlement API (unsigned quotes, local signing) covering 33 chains including Celo, Base, Solana and Polygon, with same-chain settlement free and cross-chain/cross-token at a published 0.02%. The fund pays against verified milestones: live code, real transactions, real users.

OnPoint's agent-commerce surface is already implemented — 402 checkout with advertised `paymentRails` (the pattern the NEAR and PayPal rails both used), spending controls (ADR 0005), negotiation, receipts and a public earnings ledger. Adding a settlement rail is incremental work on existing surfaces, not new supply infrastructure. It does not require curator onboarding: the house catalog, existing demo curators and channel3 digital listings are sufficient inventory for program milestones.

The strategic fit is direct: an agent wallet holding USDC on Base cannot buy a cUSD-denominated order today without manual bridging — cross-chain settlement removes exactly that friction — and curators today must receive on Celo or NEAR, while Moove payout routing reaches the chains recipients actually use.

## Decision

1. **Payment-rail work is reactivated inside a bounded Moove lane.** Scope: the order checkout rail, curator payout routing, receive-link checkout, and the spending-control enforcement that wraps them. Plan and milestone evidence live in [MOOVE_PROGRAM.md](../MOOVE_PROGRAM.md); permanent docs carry no program claims.
2. **Curator onboarding, merchant tooling and supply targets remain deferred.** The lane uses existing inventory only. The Phase 0 retention gate and metrics are unchanged; supply metrics are still not reported as progress.
3. **Moove is one rail among several, advertised only when configured** — the same pattern as the NEAR and PayPal rails. It must fail closed: no silent fallback, no anonymous operation when the API key is unset, and recipient/amount truth comes from server-side order records, never from agent-supplied text.
4. **The lane is bounded.** If the application is rejected, or integration cost begins starving consumer-engine work, the lane is parked and the rails stay in their pre-lane state (implemented, dormant). The consumer engine remains the product.

## Consequences

- STRATEGY.md §7 "Not in Phase 0" gains a scoped exception for the Moove lane; the header notes in FEATURES.md, ARCHITECTURE.md and AGENTS.md reflect it.
- Ops docs dormant under ADR 0023 (phase-1 audit, onboarding scorecard, weekly pilot report) stay dormant — this lane creates no supply operations.
- Program deadlines, application status and milestone evidence live only in MOOVE_PROGRAM.md, per the docs rule against promo claims in permanent docs.
- Risk: Moove is an early-stage counterparty (small team, no public cohort history, no webhooks, low rate limits). Mitigation: the rail is additive and optional — x402/cUSD, NEAR and PayPal paths are untouched, and no existing settlement depends on Moove availability.
- Risk: grant-chasing distorts the product. Mitigation: the lane only builds what the agent-commerce thesis already needs (wider payment surface, payout flexibility, reconciliation evidence); if the program disappeared the work would still be directionally correct.
