# Capability audit and implementation checklist

## Follow-up audit · f1682656

| Capability | Current state | Existing implementation | Gap | Proposed change | Dependencies | Priority | Acceptance criteria |
|---|---|---|---|---|---|---|---|
| Reminders after use | Existing but disconnected | prevention/reminders and notifications/retry | Use recorded separately from scheduling | Check current use at dispatch and retry | Owner and current period | P0 | Suppress used, withdrawn and replaced reminders while preserving unrelated dates |
| Benefit receipts | Existing but incomplete | review/Agenda and review/actions | One total loses visit history | Add separate records with explicit consent and replay protection | Paid tracker | P0 | Separate dates, providers and amounts survive refresh |
| Digest and reporting | Existing but disconnected | review/value and signals | Legacy completions and dated receipts can be missing | Use the same evidence for usage and statements | Source version and current use | P0 | One usage signal per benefit with matching detail link, period totals by currency |
| Family downgrade | Existing but broken | review/actions | Editing from Plus clears a saved label | Retain stored member on edit | Current entitlement | P1 | Editing cannot assign or erase a member on Plus |
| Historical totals | Existing but broken | review/value and review/service | A cleared use can return after rollover | Check prior period logs even for expired policies | Owner history | P0 | A withdrawn €81.37 visit disappears from the previous statement |
| Claim follow-up | Existing but incomplete | review/Form and page | Case remains collapsed on arrival | Open and focus the selected case | Existing rendered claim | P1 | The record link expands the matching claim |

All six gaps above were addressed. See the [current ledger](PRODUCT_COMPLETION_LEDGER.md), [test evidence](PRODUCT_QA_REPORT.md) and [release conditions](PRODUCT_RELEASE_READINESS.md).

## Previous audit

Local starting point 8a7089cc. The initial build in 697108af closed many earlier gaps. This table describes the subsequent audit. PRODUCT_EVOLUTION_ROADMAP.md tracks implementation and PRODUCT_QA_REPORT.md tracks new evidence separately.

| Capability | Current state | Existing implementation | Gap | Proposed change | Dependencies | Priority | Acceptance criteria |
|---|---|---|---|---|---|---|---|
| Health, home, vehicle and seasonal action plan | Existing but broken | lib/prevention/plan, catalogue, wellness | Old dismissals hide changed terms | Apply source version to all states | Current hub | P0 | A new source resets stale choices, no invented dates |
| Benefit ledger and allowances | Existing but incomplete | PreventionBenefitUse, HealthBenefitUsage, review/Agenda | Scheduling and availability can conflict | Prioritise usable, current information | Period and consent | P0 | Unknown stays unknown, recorded use counted once |
| Dashboard | Duplicated | PolicyholderHome, Agenda, signals | Follow-ups compete with unrelated tasks | Share priority and routes | Owner state | P0 | One next step, emergency access |
| Period comparisons and changes | Existing but incomplete | premium-history, review/renewal, agent/renewal-review | Multiple subjects and repeated labels | Protect ambiguous comparisons | Matching schedules | P0 | €575 to €632.50 gives 10%, incompatible scope flagged |
| Overlap, supplementary cover, negotiation | Complete and working | portfolio-review, review/Renewals | Regression risk from engine changes | Retest evidence and export | Same subject, intersecting dates | P0 | No cancellation instruction |
| Renewal decisions | Existing but incomplete | PolicyRenewal, wallet upload, ReviewEntry | Preparation state needs persistence | Keep checks by version | Current term | P0 | Preserve versions and decisions, no duplicate gains |
| My Insurance Value | Existing but incomplete | review/Value, Invoice | Separate period views | Compare adjacent periods | Paid subscription | P0 | Separate paid, reported and possible amounts by currency |
| Monthly digest and alerts | Existing but incomplete | signals, monitor, checkup-reminder | Missed follow-ups disappear, reminder tasks omitted | Separate monthly agenda from outbound rules | Plan, dedupe, retry | P0 | Quiet when empty, no details in preview |
| Scenarios and questions | Existing but incomplete | review/scenarios, askPolicyQuestion | Partial matches in compound questions | Bound evidence to question | AI consent and budgets | P1 | Evidence or uncertainty, no cross-account access |
| Claim preparation | Existing but incomplete | review/Assistance, claimFile | Editable single communication note | Dated history | Owner consent | P1 | Retain updates, download, never imply submission |
| Household | Requires architectural improvement | family-visibility, WalletMembership, review/Family | Broad invites and one-way activity completion | Separate recipient scope, editable events | Active consent | P1 | No private disclosure, revocation works |
| Protection | Complete and working | gap-engine, review/Family | Keep independent of task counts | Regression checks | Current facts | P2 | Unknown never treated as uninsured |
| Emergency | Complete and working | review/Assistance, offline-card, claims-contact | Offline data exposure risk | Retain online access rules | Verified numbers | P2 | Free, no new offline sensitive storage |
| Agent | Existing but incomplete | review/Packets, agent dashboard | Generic summary even for specific topics | Select relevant context | Active relationship | P1 | Preview limited to chosen content, recheck recipient |
| Conversion and billing | Existing but incomplete | plan-catalog, subscription-entitlements, review/rules | Target differs from published commitments | Validate gates and return journeys | Live plan facts | P0 | Deny writes after downgrade, retain data |
| Measurement | Existing but incomplete | events, activity log, token usage, review/metrics | Ensure outcomes remain measurable | Audit event coverage | Consent and minimisation | P1 | No sensitive payload sent to analytics |
