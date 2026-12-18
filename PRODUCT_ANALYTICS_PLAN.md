# Commercial measurement

Use the existing internal analytics channel and lifecycle records. No extra third-party pixel. Count the first occurrence per account and metric before joining cohorts. Exclude staff, automated fixtures, imports and complimentary grants from commercial cohorts. Use aggregated counts and restricted internal joins. Never export questions, member names, provider, incident data, policy numbers, files, raw user keys or claim values.

| Milestone | Evidence |
|---|---|
| First policy and successful reading | conv_first_policy_uploaded and first successful policy.analysis_completed per account |
| Discovery and personal action | First conv_review_activity of kind benefit_discovered, step_done, reminder_on or benefit_used |
| Money and renewal | comparison, overlap, report and saving. A report click measures intent. A confirmed amount requires the underlying decision. |
| Assistance | question after an answer, claim on case creation, invite after successful invitation |
| Retention | digest on authenticated opening of the notification destination |
| Conversion | preview and upgrade on the review surface, conv_checkout_started and conv_checkout_completed on checkout, subscription.changed and the paid subscription ledger for actual activation |

Client events are engagement indicators. Refresh, strict mode or a direct link can repeat them. Deduplicate account, event and kind by Athens day for engagement and by lifetime for activation. Use authoritative status transitions for revenue. Follow the existing retention, role restrictions, export and erasure rules.

## Indicators
- Median and p90 time from signup to first successful reading, documented benefit discovery or completed personal action. Seven-day activation is the share of mature signup cohorts reaching one of those events.
- Monthly active policyholders are distinct owners with a substantive event in that calendar month. Exclude passive sends and prompt views.
- For eligible due actions count distinct completions divided by due actions. For documented benefit periods count used divided by eligible periods and report unknown use separately. Use the underlying progress and use records.
- Renewal engagement is the share of owners approaching expiry who compare, download or decide in the last 90 days. Count one decision per policy period.
- Free to paid and Plus to Family use first paid activation within 30 days of cohort entry divided by eligible accounts with 30 days of observation. Report enquiry and intent separately while checkout is paused.
- Retention is the share of expiring paid accounts with continued paid coverage at the next period. Separate voluntary and failed-payment lapses.
- AI cost per active subscriber uses metered EUR spend divided by active paying accounts. Contribution margin by plan is net recognised revenue less model, payment, storage, email and support costs divided by net recognised revenue. See PRODUCT_AI_COST_MODEL.md.
- Sum only the latest positive negotiated differences by original currency and decision year. Report as customer-confirmed savings. Never combine with potential decreases, estimates or utilised benefits.

## Experiments
Test whether seeing a real renewal delta before the Plus offer improves 30-day conversion, whether a single next action improves next-month return, and whether private dependant scheduling drives Family adoption. Pre-register cohort sizes and a decision rule with real traffic. Monitor opt-outs, stale alerts, refunds, unresolved support and cost. No revenue or behavioural impact has been demonstrated by synthetic tests.
