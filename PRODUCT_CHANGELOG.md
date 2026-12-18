# Product changes

## Review improvements · 18 December 2026 UTC

- Reports compare the selected month or year with the preceding period. Missing amounts have a legend. The exported text retains the period breakdown.
- The active scenario is announced and long Greek labels wrap on mobile. Emergency information avoids repeating a policy number.
- Agent actions make room for the name and reason on mobile. The admin latency indicator has stronger contrast.
- Wallet comparison and annual check-up actions use the existing internal analytics event without adding policy or health fields.
- Delayed annual reminders check the owner’s latest saved choice before delivery.

## Benefit tracking · 18 December 2026
- Paid owners can retain separate visits, providers, amounts and evidence within a benefit period. Existing totals remain intact. Duplicate submissions are rejected and a Plus edit preserves the Family label.
- Summarise usage in the right month and include completed check-ups. Refresh the dashboard, prevention and review together. Open a linked claim at the selected case.
- Check current benefit use before sending a reminder and recheck delayed deliveries. A failed eligibility lookup defers delivery until a later sweep. No plan, checkout or production changes.

## Policyholder reviews · production release ea35f38d
- Connected the dashboard, scheduled actions and personal review. Missed follow-ups remain visible without generating duplicate notifications. Changed evidence no longer carries an old reminder into the new reading.
- Improved insured-person and asset matching, signed decreases, repeated coverage terms and fee comparisons. Added a version-aware renewal checklist and adjacent calendar periods to the value report.
- Qualified partial matches in scenario answers. Added dated case communications to private exports and retained records.
- Added in-app calendar-only invitations, member edits, event rescheduling and a comparison of the last two assessment snapshots. Advisor drafts are isolated by topic and replies can retain a follow-up.
- Prevented optimized localhost sessions from reporting to the hosted Sentry fallback.
- Updated the public promise, mobile sign-up field, upgrade explanations, support for narrow displays and regression coverage. No live release, payment configuration change or new migration.

## Policyholder review · production release 697108af

## Customer changes
- Added one review destination with a prioritised next action, 90-day agenda and links to the wallet, prevention, protection, claim preparation, emergency help and advisor workflows.
- Preserved basic tracking and emergency access on Free. Plus adds daily checks, configurable reminders, monthly reviews, receipt details, term comparisons, negotiation reports, personal value and claim records. Family adds private dependant assignments, selected calendar sharing, scoped advisor follow-up and richer case files.
- Added deterministic scenarios with source references where verified. Owner follow-up on Plus has a separate bounded allowance. Case downloads with supporting documents use a ZIP built in the browser. Confirmed amounts remain customer-reported. No automatic insurer submission.
- Extended pricing comparisons, upgrade return paths, delivery history and internal outcome measurement. Existing billing settings and public signup controls are unchanged.

## Implementation and operations
Added one owner journal with typed details and private evidence in the additive review_entries migration. Integrated erasure and export, authenticated access, upload validation, revocation and case cleanup. Reused the notification registry, daily check-up job, gateway, policy-history, household, advisor and protection services. Promoted the existing locked fflate package to a direct runtime dependency for local archives. No new external service.

See PRODUCT_QA_REPORT.md and PRODUCT_RELEASE_READINESS.md. The release went live on 18 December 2026 after the migration and verification passed on both databases. No live payment settings changed and no external email was sent during QA.
