# Status

## Current phase
Expanded insurance glossary verified in production — 6 November 2026, PR #417 (`5d6a2d44`).

## Done
- Added ten terms for reading policies, reporting damage, checking renewals and understanding home and health cover. Revised the premium, renewal and claim payment entries.
- Added a parked-car claim guide and a fictional 240 € → 260 € renewal to the homepage and /product. The copy distinguishes guidance from claim submission and a missing mention from a removed cover.
- Bilingual public pricing now distinguishes the 3/10/25 policy capacity from Family-only deep analysis and gap checks. Agent cards and table agree on 5/50/150/400 analyses per month. Greek prices use the local currency format.
- Agent incentive generalisation removed; the public home example now flags the amount for review. Verified pricing toggles, comparison, product and homepage in Greek and English.
- Clean local checkout and CI: 710 files / 7,975 unit tests passed, production build and deployment succeeded. Dev catalogue: seven valid entitlement rows, 88 migrations current. [Release evidence](audits/public-plan-release-2026-11-06.md).
- Developer tooling only (PR #413, 24 November): eleven `/founder-*` Claude Code skills (founder-skill, MIT, pinned to upstream `fd9385b`) are vendored under `.claude/skills/`. No application code changed; the skills write only to a `founder/` folder.

## In progress
- Glossary release complete. Both locales, all 20 new localized articles and search passed on preview and production. [Release record](audits/glossary-expansion-2026-11-06.md).
- Claim and renewal examples are live. Both public routes and links passed in Greek and English at 320, 390 and 1440 px in preview and production. [Release evidence](audits/public-claim-renewal-examples-2026-11-06.md).

## Blocked
- The CI paid purchase journey skipped without its E2E database secret. Consumer checkout remains restricted pending statutory online withdrawal.

## Top risks ranked
1. Consumer withdrawal flow and documented live-Stripe readiness items must close before enabling paid checkout.
2. Existing entitlement enforcement, token budget sizing and provider/retention evidence follow-ups remain open. See [release checklist](series/PW-CONTENT-02/GO-CHECKLIST.md).
3. Protected account and paid user journeys were outside this public release check.

## Next 3 actions
1. Review new search vocabulary alongside the policy wording when extending the glossary.
2. Finish withdrawal and entitlement follow-ups before enabling paid consumer checkout.
3. Provision the isolated E2E database for the paid journey.
