# Policyholder review · production release 697108af

## Customer changes
- Added one review destination with a prioritised next action, 90-day agenda and links to the wallet, prevention, protection, claim preparation, emergency help and advisor workflows.
- Preserved basic tracking and emergency access on Free. Plus adds daily checks, configurable reminders, monthly reviews, receipt details, term comparisons, negotiation reports, personal value and claim records. Family adds private dependant assignments, selected calendar sharing, scoped advisor follow-up and richer case files.
- Added deterministic scenarios with source references where verified. Owner follow-up on Plus has a separate bounded allowance. Case downloads with supporting documents use a ZIP built in the browser. Confirmed amounts remain customer-reported. No automatic insurer submission.
- Extended pricing comparisons, upgrade return paths, delivery history and internal outcome measurement. Existing billing settings and public signup controls are unchanged.

## Implementation and operations
Added one owner journal with typed details and private evidence in the additive review_entries migration. Integrated erasure and export, authenticated access, upload validation, revocation and case cleanup. Reused the notification registry, daily check-up job, gateway, policy-history, household, advisor and protection services. Promoted the existing locked fflate package to a direct runtime dependency for local archives. No new external service.

See PRODUCT_QA_REPORT.md and PRODUCT_RELEASE_READINESS.md. The release went live on 18 December 2026 after the migration and verification passed on both databases. No live payment settings changed and no external email was sent during QA.
