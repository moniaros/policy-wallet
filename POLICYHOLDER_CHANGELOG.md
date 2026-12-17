# Policyholder changes · local release candidate

- Moved mobile actions out of the content area, prioritized wallet search and consolidated billing controls.
- Aligned saved policy facts, source labels, date corrections and incomplete comparisons. Preserved original document evidence.
- Added transactional capacity checks and guarded Free analysis and bulk requests. Kept manual entry available subject to policy capacity.
- Updated pricing defaults, plan descriptions, upgrade feedback and checkout return handling. No hosted catalog, payment configuration or existing subscription was changed.
- Simplified advisor connection, improved message readability and corrected accessibility issues in protection questions, Help and Settings.
- Updated Greek and English text, regression checks and browser fixtures.

See the [audit](POLICYHOLDER_UX_AUDIT.md), [design system](POLICYHOLDER_DESIGN_SYSTEM.md), [fact dictionary](POLICYHOLDER_INFORMATION_STANDARDS.md), [journeys](POLICYHOLDER_USER_JOURNEYS.md) and [verification record](POLICYHOLDER_QA_REPORT.md).

## Verification follow-ups

- Restored legacy coverage, branch, risk and timeline destinations. Corrected the unauthenticated passkey destination, missing-link handover, expired registration messaging and language propagation. Added offline language selection and cached preference.
- Added shared questionnaire progress validation, recipient context, draft failure feedback and a conditional pending-to-completed transition.
- Checked document management permission before parsing uploads. Kept professional comparison reads separate from the personal Free allowance.
- Added AnnualCostNotice across public and signed-in plan surfaces. The Free policy allowance is fixed at one in enforcement, the public catalog and the admin editor. Paid pricing remains catalog-driven. Legacy Free rows and existing portfolios were left intact.
- Verified a production-build offline failure and fixed the first-visit cache write. The roadside card now renders without application scripts and clears on local sign-out.
- Prevented repeat verification requests for the same one-use link. Removed the promise of unrestricted feature access after signup.
- Kept premium currency alongside amount through extraction, editing, batch review and portfolio analysis. Protected human edits during re-analysis and prevented a mismatched renewal from changing price.
- Localized printable portfolio statuses and aligned expiry in the detail view, offline card and report. Limited offline contact display to wallet, dashboard and offline pages.

## Final local review

- Fixed Free replacement capacity, historic extraction checks and competing batch saves. No history was rewritten.
- Corrected passkey availability, storage-restricted sign-in, keyboard file selection, drawer focus and heading structure.
- Kept incomplete batches open and made the third comparison choice reachable. Shared wallet dialog behavior now protects footer actions on small screens.
- Added browser and unit regressions and [mobile dialog evidence](POLICYHOLDER_UX_AUDIT.md#wallet-dialogs-at-320-pixels).

## Checkout, reminders and sharing

- Verified purchase outcomes against saved entitlements and protected newer subscriptions from replay of a superseded grant. Added separate handling for delayed and unverifiable payments.
- Corrected reminder hydration in WebKit, neutral wallet contrast and the position of linked policy sections beneath the phone header.
- Improved permission controls, invitation recovery and access removal after a downgrade. Enforced the permission and plan checks at submission. Used the shared permission resolver for existing grants.
- Added Firefox and WebKit checks in both languages and local checkout simulations against PostgreSQL. No live payment or real invitation was sent.

## Account recovery, invitations and reminders

- Localized invalid and reused reset links, added a replacement request, contained the code dialog on short screens and restored keyboard focus. Reduced sensitive development logging.
- Routed accepted invitations by recipient and type. Consolidated family link issue, acceptance and revocation under an owner lock. Clarified pending, cancellation and access states.
- Restored the selected notification history on reload. Single and bulk actions wait for a successful save. Added tests for refused requests and connection loss.

## First upload and mobile follow-up

Clarified the Free attempt in pricing, help, onboarding and the wallet. Added recovery after lost responses, expired sessions and delayed reads. Removed misleading retry and review links after a discarded policy. Fixed onboarding replacement-file handling, uncovered the file picker and gave longer mobile tab labels more space.
- Unified term prices, currency selection and dates across wallet views and dashboard. Kept policies from distinct insurers separate even with matching numbers.
- Reused the renewal report table for policyholders and restricted differences to supported fields with links to both sources.
- Distinguished future cover from an active or empty wallet. Added boundary tests for the first and last day in Athens.
- Replaced duplicate coverage lists with a shared term table. Separated exclusions and declined options from included cover. Kept numbers, usage counts, percentage clauses and source currencies distinct.
- Corrected the agent review editor for motor sums insured and removed the replacement-cost fallback for home sums. Added accessible control names and expansion state. Historical documents were left untouched.
- Aligned reminder deadlines, restored saved dates in the pilot editor and added feedback to the standard check-up flow. Suppressed premature benefit prompts and protected newer choices from stale cancellations.
- Linked benefit notifications to Prevention & benefits and removed personal policy details from new default check-up reminder copy. Existing delivery records were preserved.

- Added local time selection, stale-time checks, separate deadlines, private calendar titles, distinct filenames and UTF-8 line folding. Combined coincident renewal and expiry dates.
- Aligned check-up evidence across the wallet, details and Prevention. Removed AI verification claims and corrected quick-fact contrast and coverage headings.

- Connected the Documents actions, restored focus on section navigation, and made the desktop action menu keyboard accessible. Removed owner-only controls from shared rows.
- Matched analysis actions to access, document type and the applicable plan. Kept plan prompts separate from errors and made the upgrade copy independent of summary availability.
- Added confirmation and recipient checks to advisor questions. Saved the first automated message with its thread. Matched translated question titles and counts across the policyholder and advisor views.
- Separated missing evidence from missing classification. Rechecked both at send time. Saved the question and linked follow-up together, deferred notifications until commit and gave returning owners a direct link to the current conversation.
- Changed the manifest launch destination to the wallet while retaining the original app ID. Fixed dates when travelling. Added bilingual offline recovery and shared dial links on digital and saved cards. The worker retains only one personal card and the generic fallback.
- Fixed stale contacts across open tabs and a worker restart. Rechecked the saved view in both languages and preserved full-page navigation for offline recovery.
- Added a repeatable browser test that disconnects a disposable site while the worker is active. It covers language switching, cross-tab clearing and recovery in three engines.
