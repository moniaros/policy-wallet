# Public plan limits, agent comparison and home example — production verification

6 November 2026 · Application commit [318dbb1f](https://github.com/moniaros/policy-wallet/commit/318dbb1fc7dce664793766dde9fbb0f348709a01), merged via [PR #410](https://github.com/moniaros/policy-wallet/pull/410).

## What went wrong
On 25 October the production-branch unit job timed out on the Greek copy length-budget check (5 seconds). The automatic deployment was skipped. Before today's release the live Greek agent table showed 5/50/200/unlimited while its cards showed 5/50/150/400. The old generic incentive row and the unqualified example of underinsurance were also still live. The fixes were already on the production branch; no new application patch, catalogue write or Stripe configuration change was necessary.

## Release checks
- The plan parity and production-row parsing tests passed. Their production input is the recorded October catalogue snapshot, not a new production SQL query. A fresh read of all seven **development** plan rows confirmed the monthly/annual personal prices and policy/agent caps; all seven entitlement blobs parsed and all 88 migrations were up to date.
- Local API-auth, lint, changed i18n, UTF-8 and strict type-check passed. A clean checkout and the [production CI](https://github.com/moniaros/policy-wallet/actions/runs/40193439082) each passed 710 unit files / 7,975 tests. CI built the release. Its paid purchase journey explicitly skipped because its E2E database secret was unavailable.
- [Production deployment](https://github.com/moniaros/policy-wallet/actions/runs/42225209229): successful. No account signup, payment, AI document upload or notification was used as a test.

## Browser outcomes on the canonical production domain
Tested the normal public routes without cache-busting parameters, in Greek at 390 px and English at 1440 px, using the same assertions as the local candidate.

| Surface | Verified visitor outcome |
| --- | --- |
| [Pricing](https://www.policywallet.gr/pricing) — individuals | Monthly Plus/Family prices are 4,99 €/8,99 € in Greek (€4.99/€8.99 in English). Switching to annual shows 39 €/79 €. Capacity row: 3/10/25. Full analysis and gap detection: no/no/yes. |
| Pricing — agents & agencies | Switching audience shows **5 / 50 / 150 / 400** analyses per month in both the cards and comparison table. |
| [Compare](https://www.policywallet.gr/compare) and [homepage](https://www.policywallet.gr/) | The comparison no longer assigns an incentive verdict to all agents. It describes the agent's advice role; finding document exclusions no longer carries the Family-only label. The homepage comparison disclosure opens and homepage prices use the locale. |
| [Product](https://www.policywallet.gr/product) | The home example marks the illustrative 180,000 EUR as needing review. It no longer tells the visitor their home is underinsured. |

## Remaining boundaries
The November release fixed what the public pages promise. It does not validate a paid transaction, demonstrate every protected-plan user journey or clear the existing withdrawal/provider-retention launch items. Keep paid consumer checkout restricted until the withdrawal flow is complete.
