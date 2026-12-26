# Tester program — recruitment, interviews, pipeline

Customer-validation workstream for HackTheFashion Global'26. Recruits **shoppers** (people who buy clothes online), not builders. Principle from the cross-project review: one real external user beats polish — the target artifact is a documented real-shopper case.

## Rules of engagement

- Strangers only (no personal network), recruited from communities with explicit honest framing.
- The product link is shared in the recruitment post (community rules require it) with a clear do-not-generate note while the provider outage lasts. DMs for follow-up.
- No incentives beyond early access and reciprocity. Public repo: no handles or other PII, and no quotes, without the participant's permission.
- Automation never counts as a participant.
- Interview answers are never embellished; negative reactions are evidence, not failure.

## Screening (first DM exchange)

1. How often do you buy clothes online?
2. Have you returned clothing in the past year because it didn't fit, or hesitated to buy because you couldn't picture it on you?

Proceed if they shop online at least occasionally AND answer yes to either part of 2.

## Interview script (~10 minutes, async is fine)

**Behavior first, concept second — no leading.**

1. Walk me through the last time you bought clothes online. How did you decide it would fit or look right on you?
2. How many items have you returned for fit in the past year? What happened with them?
3. Have you ever ordered multiple sizes intending to return some, or abandoned a purchase because you weren't sure how it would look?
4. [Now share the fitting-room link or describe it] First reaction — what do you think this does?
5. Would seeing a garment on your own photo change what you shortlist? How?
6. What would make you not trust it?
7. After a good result, would you click through to the retailer? What would you expect to find there?
8. What would need to be true for this to become part of how you shop?

Comprehension checks (cold-read subset, when they explore the link): What is this product for? Which controls did you hesitate on? What was missing?

## Follow-up and measurement

**26 Dec 2026, ~00:41 UTC:** No Reddit thread comments or public volunteers observed in Clothsy general; no recovery update in announcements. No screened shoppers or interviews recorded. This is a spot check, not continuous monitoring. Reassess 48 hours after the Reddit post (27 Dec, 15:56 UTC) before broadening outreach.

Keep opt-in follow-up in the original channel. Track recruited, screened, interviewed, demo requested and demo completed as separate counts. No handles, contact details or raw answers in Git. Ask before quoting or recontacting. A reciprocal review is not shopper feedback.

During the outage use a supplied sample only. Stop before Generate or Save. Ask: "What would you do next, if anything?" Record unprompted actions separately from directed tasks. After recovery record shortlist/pass/unsure before and after a real preview, the deciding detail, and remaining doubts. Keep negative outcomes.

**Internal listing interest ([deployed](https://github.com/thisyearnofear/onpoint/commit/2f030a0) on 26 Dec 2026, Fly v98).** `fitting_listing_shown` counts link mounts for each uninterrupted eligible selection, not viewport visibility. `fitting_listing_click` counts the first standard link activation per such selection. Compare counts by `metadata.stage` (`picker` or `result`) and `metadata.listingId`. Reselecting an item or remounting counts again. Results can include approximations and cache hits. Events are unauthenticated, best effort and not linked to identities. Do not interpret them as unique shoppers, retailer traffic, conversion, or proof the render caused a decision. Runway's `runway_product_click` is a separate outbound redirect.

Signed-out QA: switching from the Boden shirt to the Akris dress updated the link and opened the dress listing. No horizontal overflow at 1450px or 390px. The browser captured listing events locally to keep QA out of the [shopper counts](../ops/retention.md#fitting-room-listing-interest-separate-from-runway); this did not verify database delivery. No render or save was requested.

## Recruitment log

### 2026-12-25 — r/alphaandbetausers

Post: https://old.reddit.com/r/alphaandbetausers/comments/1ytdjmj/web_beta_onpoint_see_clothes_on_your_own_photo/
Title: `[Web, Beta] OnPoint — see clothes on your own photo before you buy`
Angle: Christmas-personal fit-return frustration; two asks (10-min async interview, first impressions of the flow); explicit do-not-Generate note during the provider outage; reciprocity offered. Link included per community rules.
