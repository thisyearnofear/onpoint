# Retention and Engagement Metrics (Phase 0)

> Status: **definitions only. Partly instrumented, not yet measured.** No retention figure is claimed until it is computed from real traffic with the identifiers below.
> Strategy and targets: [STRATEGY.md §7 Phase 0](../STRATEGY.md#phase-0--consumer-engine-and-retention-current) · Decision: [ADR 0023](../adr/0023-consumer-engine-first-curators-deferred.md)

## Player identity

- **Web player:** the anonymous `runway:playerId` UUID in local storage, sent to the API as `playerId`. Engine chat id: `web:{uuid}`.
- **iMessage player:** the chat id from the Spectrum adapter.
- A player is counted per device or browser. Clearing storage or switching devices counts as a new player.

## Definitions

| Metric | Definition |
| --- | --- |
| Started round | A `runway_start` event |
| Submission rate | `runway_submit` ÷ `runway_start`, same round id |
| Second-round rate | Players with ≥ 2 `runway_start` ÷ players with ≥ 1, in the window |
| D1 / D7 return | Players first seen on day 0 who start a round on day 1 / any of days 1–7, ÷ day-0 cohort (UTC days) |
| Weekly active players | Distinct players with ≥ 1 `runway_start` in the ISO week |
| Share rate | Result shares ÷ verdicts (`runway_verdict`) |
| Share-to-player | New players whose first round came from a `/runway/r/:roundId` share page ÷ shares |
| Fix visit rate | Fix link visits ÷ `runway_fix` |

## Current instrumentation (as of 2026-11-04)

| Event | Emitted | Gap |
| --- | --- | --- |
| `runway_start`, `runway_submit`, `runway_verdict`, `runway_fix`, `runway_refused`, `runway_unavailable` | `apps/api/lib/runway/engine.js` (`source: 'runway'`, `metadata.surface` = `web` or `imessage`) | `metadata.playerHash` = first 16 hex of `sha256(RUNWAY_PLAYER_SALT|chatId)` is attached on every event. Raw chat ids / web UUIDs are never stored. |
| Result share | `runway_share` via `POST /api/runway/rounds/:roundId/share` (`{ channel, playerId }`; channels `native, copy, download, instagram, tiktok, x, whatsapp, imessage, other`) | — |
| Share page visit → new round | `ref` on `runway_start` | `POST /api/runway/rounds` accepts `ref=<roundId>`; recorded only when the round id is valid 12-hex AND `runwayState.getResult(ref)` exists. `ref` also powers the duel flow (`?ref=` → opponent load + versus card); duel completions are not yet a distinct event — a duel player looks like any other referred round |
| Fix visit | Via the ADR 0019 share funnel (`sid` on the fix link) | Works for looks, but has no Runway-specific breakdown |
| Report | `GET /api/runway/metrics?days=14` (`serviceKeyAuth`, same guard as `/api/status/funnel`) | Cohort math is windowed — `cohortWindowCaveat: true` in the response |

Before claiming any metric:

1. ~~Add a hashed player id~~ — done (`lib/runway/player-hash.js`, first 16 hex of `sha256(salt|chatId)`).
2. ~~Emit `runway_share` with `channel`~~ — done (`POST /api/runway/rounds/:roundId/share`).
3. ~~Carry `ref=<roundId>`~~ — done (`POST /api/runway/rounds` body `ref`, verified against stored results).
4. ~~Report endpoint~~ — done (`GET /api/runway/metrics`, `serviceKeyAuth`).
5. **Still required:** compute real figures from traffic — no retention or share figure is claimed yet. Historical events before this instrumentation have no `playerHash` and are excluded from player-based metrics (counted under `eventsWithoutPlayerHash`).

## Fitting-room listing interest (separate from Runway)

Use this read-only breakdown **after both API and web deployment**. The authenticated
`/api/status/funnel` summary combines stages. For a breakdown, bind `$1` and `$2` to
the start and exclusive end of the observation window (UTC timestamps). Use the
five Channel3 IDs in the [demo manifest](../hackthefashion/evaluation-set.json);
the public event endpoint validates UUID format, not catalog membership.

```sql
SELECT metadata ->> 'stage' AS stage,
       metadata ->> 'listingId' AS item,
       COUNT(*) FILTER (WHERE event_type = 'fitting_listing_shown') AS mounts,
       COUNT(*) FILTER (WHERE event_type = 'fitting_listing_click') AS activations
FROM funnel_events
WHERE source = 'web'
  AND created_at >= $1 AND created_at < $2
  AND event_type IN ('fitting_listing_shown', 'fitting_listing_click')
  AND metadata ->> 'stage' IN ('picker', 'result')
  AND metadata ->> 'listingId' IN (
    'a5a3c4cc-d672-42df-99c2-b4eb774f4bbb',
    'c114d46c-b4f6-466f-bcfc-45b49d88a656',
    '60e4f7dd-bdba-4c0a-98d6-713c4fef0cb2',
    '9bacc700-4332-4f7f-be50-a210a7690284',
    '42811725-4f25-4be3-af97-398cb32d7f88'
  )
GROUP BY metadata ->> 'stage', metadata ->> 'listingId'
ORDER BY stage, item;
```

Report raw counts, not a conversion rate. A mount is not a verified view. Reselection,
QA and bots can contribute; delivery can fail and events can straddle a window.
There is no person-level join. The result stage includes cached and fallback responses.
An activation opens an internal listing, not a retailer visit, save or payment.

## Privacy

Player ids are anonymous and are hashed before storage. No photo, IP address or user agent is stored, as set out in ADR 0022 §5.
