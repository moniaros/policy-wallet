# Commercial measurement

Wallet comparisons record at most one comparison activity per mounted wallet review after a user opens the cost section and sees a comparable history or a valid manual result. A manual entry must settle for 500 ms. No input amount leaves the component for analytics. The annual tracker emits step_done and benefit_used on completion and reminder_on for a saved reminder date. Clearing a choice does not rewrite the activity history. Count the authoritative active use records for utilisation. Generic analytics events carry only the source and kind in their message. Never add together raw visit and completion counts to estimate unique users.

For repeat use, measure the share of paid owners with dated receipts in two separate months. Count each account once and exclude corrections and rejected duplicates. This is a proposed aggregate analysis. No new tracking event ships with it.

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

## Follow-up measurement
The benefits view records discovery only for a documented item with resolved activation and current usage evidence. The renewal view emits one comparison signal for a portfolio with a comparable pair. A write to an already enabled monitoring preference does not count as another activation. Calendar invitations use the existing invite metric. These are aggregate funnel signals. Use server records for accepted grants, actual utilisation and amounts. Never send the calendar title, destination email, draft text, log or claim state to analytics.

Test three hypotheses separately by eligibility cohort. Does a dated next action increase 30-day return? Do confirmed use and renewal comparisons increase upgrades at €39? Do accepted calendar-only invitations improve Family retention at €79? Compare to matched pre-release cohorts and watch cancellation, opt-out, failed delivery, support incidents and cost per retained account. Do not infer demand from synthetic QA.
