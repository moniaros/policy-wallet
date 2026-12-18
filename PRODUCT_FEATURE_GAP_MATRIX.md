# Capability audit and implementation checklist
Baseline f9f9f03e. Evidence and release state for each phase are recorded in PRODUCT_QA_REPORT.md and PRODUCT_EVOLUTION_ROADMAP.md.

| Capability | Current state | Existing implementation | Gap | Proposed change | Dependencies | Priority | Acceptance criteria |
|---|---|---|---|---|---|---|---|
| Health, home, vehicle and seasonal action plan | Existing but incomplete | lib/prevention, wellness | Calendar and obligations | Add contextual tasks and dated agenda | Active policies, chosen dates | P0 | Explain source, edit, defer, complete, reopen |
| Benefit ledger and allowances | Existing but incomplete | PreventionBenefitUse, HealthBenefitUsage | No actual amounts | Link receipts to recorded use | Period and consent | P0 | Unknown stays unknown, dated totals counted once |
| Dashboard | Existing but disconnected | PolicyholderHome | Multiple review surfaces | Link one recurring review | Owner policy state | P0 | One next step, emergency access |
| Period comparisons and changes | Existing but disconnected | premium-history, agent/renewal-review | Term and fee context | Reuse both engines | Matching documents | P0 | 575 to 632.50 gives 10%, uncertain basis flagged |
| Overlap, supplementary cover, negotiation | Existing but incomplete | portfolio-review | No downloadable questions | Source-based report | Same subject and dates | P0 | No cancellation instruction |
| Renewal decisions | Existing but incomplete | PolicyRenewal, wallet upload | No owner decision trail | Record a personal outcome and confirmed savings | Current policy | P0 | Preserve versions, no duplicate gains |
| My Insurance Value | Missing | premium-footprint, Invoice | No combined annual statement | Period ledger and export | Paid subscription | P0 | Separate paid, reported and possible amounts by currency |
| Monthly digest and alerts | Duplicated | daily jobs and notification bus | Missing coordinated cadence | Opt-in private scan | Live plan, dedupe, retry | P0 | Quiet when empty, no details in preview |
| Scenarios and questions | Existing but disconnected | askPolicyQuestion | Single policy | Structured retrieval first | AI consent and budgets | P1 | Evidence or uncertainty, no cross-account access |
| Claim preparation | Missing | ClaimsGuidanceCard | No incident record | Guided case and supporting files | Owner consent | P1 | Track progress, download, never imply submission |
| Household | Requires architectural improvement | family-visibility, WalletMembership | No granular calendar | Selected entries with revocation | Active membership | P1 | No private records disclosed |
| Protection | Existing but incomplete | attention-areas, protection score | Explain missing evidence | Versioned evidence review | Current facts | P2 | Unknown never treated as uninsured |
| Emergency | Existing but disconnected | offline-card, claims-contact | Buried | Direct route to source and dial | Verified numbers | P2 | Free, no new offline sensitive storage |
| Agent | Existing but incomplete | collaboration, agent dashboard | No selected packet | Revocable individual share | Active relationship | P1 | Recipient rechecked on reads and replies |
| Conversion and billing | Existing but incomplete | plan-catalog, subscription-entitlements | Inconsistent previews | One access policy and contextual prices | Live plan facts | P0 | Deny writes after downgrade, retain data |
| Measurement | Existing but disconnected | events, activity log, token usage | Missing outcome taxonomy | Internal counts | Consent and minimisation | P1 | No sensitive payload sent to analytics |
