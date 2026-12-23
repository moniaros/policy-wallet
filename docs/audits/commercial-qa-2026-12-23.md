# PolicyWallet commercial QA · 23 December 2026

## Release scope

The separate Insurance Intelligence subscription remains €49 per agent each month. The pricing pages show it separately from agency software subscriptions. Checkout remains subject to each product's existing server checks. No change to CRM or personal plan entitlements, payment settings or price rows.

## Launch blockers and data quality

- Production billing remains off. Verify live settings, receipts, refunds, terms and third-party data rights before launch. The previous renewal test covers Stripe test mode only. See [renewal evidence](../insurance-intelligence-stripe.md#renewal-retest).
- The public pricing return used to emit `upgrade_completed` based on a query string. Removed. Count only distinct confirmed invoices when reporting sales. `upgrade_trigger_clicked`, `plan_selected` and `upgrade_started` measure navigation or intent. None proves payment.
- Expiring policies now use the same Athens calendar as the wallet. The final day is included across clock changes. The server counts only the agent's visible policies with a live relationship, deduplicated within the owner. Premium totals for a selected horizon exclude unknown and non-euro amounts. Insurer rankings within that horizon show up to three named carriers. The tracked list can contain fewer entries than policies due. It is filtered independently under the existing permissions.

## Product and usability

- Both public languages and signed-in pricing offer a plan finder. It applies current entitlements and list prices, excludes contact-only plans and never launches checkout directly. It shows a less expensive billing frequency when available. The capacity-specific upgrade screen keeps its existing narrower recommendation.
- The public time calculator divides the monthly price by the visitor's hourly value. The paid retention planner compares two percentages against the same term premiums at unchanged prices. It sends only a whitelisted horizon through the link to renewals. Names, premiums, office inputs and rates stay out of tracking, URLs and report exports.
- Future experiments should compare the cost of acquisition with actual retained revenue. Recheck paid activation and renewal separately for each channel before buying traffic.

## Evidence

- [Protected Preview](https://vercel.com/moniaros-projects/policywallet-intelligence-qa/J3dxxByeVWXBEQKMFLCz8oGbiDge) passed the test-only environment guard. The QA receiver targets this preview. Invalid signatures and unsigned posts returned 400. Public pricing and Intelligence in both languages returned 200 without the gated market edition or renewal planner.
- Local Chromium verified Greek and English at 1360 px and mobile widths of 390 and 320 px. A synthetic signed-in agent in development with an isolated paid-seat fixture saw the planner at all three widths. Three fictional contracts expired in 4, 18 and 40 days. At 80% and 90% retention, a €1,700 30-day base showed a €170 difference. A €500 seven-day base showed a €50 difference. The seven-day list showed only the matching case and linked back to a seven-day planner. The 15-day selector also passed. Revocation hid the report and planner. Fixtures were removed.
- 9,497 unit tests across 844 files, API inventory and authorization, private material checks, i18n, UTF-8, TypeScript, ESLint and the QA build passed. No migrations or production changes.
