# Status

## Current phase
Public claim guide and renewal examples verified in production — 6 November 2026, PR #415 (`32894f91`).

## Done
- Added a parked-car claim guide and a fictional 240 € → 260 € renewal to the homepage and /product. The copy distinguishes guidance from claim submission and a missing mention from a removed cover.
- Bilingual public pricing now distinguishes the 3/10/25 policy capacity from Family-only deep analysis and gap checks. Agent cards and table agree on 5/50/150/400 analyses per month. Greek prices use the local currency format.
- Agent incentive generalisation removed; the public home example now flags the amount for review. Verified pricing toggles, comparison, product and homepage in Greek and English.
- Clean local checkout and CI: 710 files / 7,975 unit tests passed, production build and deployment succeeded. Dev catalogue: seven valid entitlement rows, 88 migrations current. [Release evidence](audits/public-plan-release-2026-11-06.md).

## In progress
- No open work on these examples. Both public routes and links passed in Greek and English at 320, 390 and 1440 px in preview and production. [Release evidence](audits/public-claim-renewal-examples-2026-11-06.md).

## Blocked
- The CI paid purchase journey skipped without its E2E database secret. Consumer checkout remains restricted pending statutory online withdrawal.

## Top risks ranked
1. Consumer withdrawal flow and documented live-Stripe readiness items must close before enabling paid checkout.
2. Existing entitlement enforcement, token budget sizing and provider/retention evidence follow-ups remain open. See [release checklist](series/PW-CONTENT-02/GO-CHECKLIST.md).
3. Protected account and paid user journeys were outside this public release check.

## Next 3 actions
1. Keep published pricing claims in sync when the production catalogue or feature gates change.
2. Finish withdrawal and entitlement follow-ups before enabling paid consumer checkout.
3. Provision the isolated E2E database for the paid journey.
