# Policyholder experience audit · 17 December 2026

The first question on opening the wallet is “Which policy needs me today?” The next is “Can I trust what I see?” A correct saved fact and a usable next action take priority over adding another summary card. Findings below combine code review, synthetic journeys and rendered screens. See [QA evidence](POLICYHOLDER_QA_REPORT.md) for the limits of each check.

| Priority | User impact and cause | Change or release requirement |
|---|---|---|
| P1 | The first upload could invite a second analysis after the account had used its only attempt. A lost status response left the wallet spinning and onboarding reported an unconfirmed job as queued. | State the cost before submission. Check the actual claim and saved row. Offer manual entry for a discarded upload, editing for a retained one and status recovery for an uncertain response. |
| P1 | Choosing a new file after an onboarding failure could run the previous policy again. | Clear the previous association on selection and keep the picker disabled while a read is active. |
| P2 | Sticky onboarding controls covered the file selector. Equal-width phone tabs crowded the longer Greek labels. | Keep onboarding actions in the reading order. Give each tab room for its label and at least 44 pixels of width. |
| P0 | Repeated family invitations left two valid links. Cancelling one could leave another route into a private wallet. | Serialize changes per owner, reuse a pending link and retire sibling links on acceptance, cancellation and removal. |
| P1 | A used link sent its recipient to an unrelated screen. An expired reset link left an English error in Greek and no next step. | Route the verified invitee to the appropriate workspace. Offer a fresh reset link in the chosen language. |
| P1 | Reminders could show a failed save as successful. The delivery history link opened the inbox. | Await confirmation, preserve earlier successful reads and select the requested tab on the server. |
| P1 | Password recovery extended outside a short screen. Reopening kept the previous details. | Contain scrolling, clear fields on close, return focus and offer a replacement code. |
| P0 | A previous checkout could expire a newer plan on replay. A paid Stripe response alone could display success even when no access was granted. | Limit replay cleanup to earlier records and confirm the exact subscription, report or credit purchase in storage. |
| P1 | Failed requests could leave invitation and revoke controls busy. Downgrading could hide the grant list, and combined legacy permissions could understate edit rights. | Keep revocation available, label actual permissions and recover from delivery errors. |
| P1 | The mobile permission grid split words into single letters. WebKit also replaced the reminders view on first render because of conflicting Greek time punctuation. | Stack choices, increase usable width and format Athens hours consistently. |
| P1 | The navigation bar could cover Save in a batch. A successful save dismissed failures that still needed attention. | Use a full-window dialog and leave unresolved files available after saving. |
| P1 | The comparison was squeezed into a narrow column at 320px. The second choice opened results with no way to add the advertised third policy. | Move the disclosure inside the dialog. Stack facts by policy number on phones and offer another eligible policy directly from results. |
| P1 | Soft-deleted contracts blocked replacement. An account created before lifetime tracking could receive a second initial read. | Separate stored capacity from metered extraction history and check both at the point of use. |
| P1 | Disabled passkeys still appeared as an option. Browser storage errors could derail sign-in. | Check availability on the server and keep password sign-in usable with storage blocked. |
| P2 | Closed navigation remained discoverable and upload depended on a pointer. | Hide inactive controls from assistive technology and provide a focusable file input. |
| P0 | Extraction could lose a currency, treat a missing price as zero or apply a mismatched renewal price. | Carry the currency through extraction and batch uploads, retain corrected facts and reject price changes on a mismatched renewal. |
| P1 | Verification could consume a link twice and show failure after a successful sign-up. | Start once per link and test a replayed page initialization. |
| P1 | Printed status codes and outdated offline dates made the same policy appear inconsistent. | Use translated labels and shared lifecycle rules. Clear the personal card at authentication. |
| P0 | A corrected end date or premium could revert visually when a detail panel read the original extraction. Clearing a premium could leave its old value. | Prefer current saved fields, retain the document as evidence and scope date corrections to the renewal. Verify after reload. |
| P0 | Two simultaneous uploads or manual saves could both pass the same capacity check. Free analysis paths could spend beyond the first extraction. | Serialize the capacity check with insertion. Claim the first provider attempt atomically. Block bulk, extra classification, deep analysis and provider retries for Free. |
| P0 | A portfolio comparison could combine currencies or suggest savings on incomplete evidence. | Only total complete same-currency amounts. Withhold an unsupported ranking. |
| P1 | Outside network coverage the emergency screen could fail instead of showing the saved phone number. | Register the worker on first wallet access, render the saved contacts without external assets and clear the card on sign-out. |
| P1 | The payment return could imply success for an unrelated active subscription. | Require checkout context and distinguish pending from confirmed. Real settlement needs an isolated provider test. |
| P1 | Historic catalog rows disagree with the requested Free allowance and monthly prices. | Align local defaults, keep admin authority over displayed catalog prices and require checkout amount reconciliation before release. Never migrate paid customers implicitly. |
| P1 | The mobile floating action covered content. Review content delayed access to wallet search. | Keep the action in the header, put search before review and return focus on dismissal. |
| P1 | Advisor connection previews and truncated messages obscured what was real. | Remove demo content, wrap messages, label fields and surface clipboard failures. |
| P1 | Required questionnaire choices could be bypassed, while an erased answer still counted. | Validate current answers and pending status at submission. |
| P2 | Contrast in Settings and threads, invalid lists in protection questions and Help overflow impaired reading. | Correct shared styles, native structure and wrapping. Recheck narrow and wide layouts. |
| P2 | Multiple billing switches behaved differently. | One keyboard-operated period control and honest annual comparisons. |
| P3 | Status wording, next steps and support content were inconsistent. | Align Greek and English guidance with the available actions. |

## Review boundaries

Account pages have both mobile destinations and desktop tabs. Legacy paths that redirect are entry points, not additional completed features. A score removed from the customer interface stays removed. Protection prompts should lead to the relevant document, profile question or advisor. No fabricated score or guarantee should replace missing evidence.

## Before and after

Full-page captures from synthetic accounts at 390 CSS pixels. Open either image for detail. The later portfolio includes two additional mock uploads and a connected test advisor. Amounts and names in these images are examples.

| Journey | Before | After |
|---|---|---|
| Dashboard | ![Dashboard before](docs/evidence/policyholder-2026-12-17/dashboard-before.jpg) | ![Dashboard after](docs/evidence/policyholder-2026-12-17/dashboard-after.jpg) |
| Wallet and search | ![Wallet and search before](docs/evidence/policyholder-2026-12-17/wallet-before.jpg) | ![Wallet and search after](docs/evidence/policyholder-2026-12-17/wallet-after.jpg) |
| Policy details | ![Policy details before](docs/evidence/policyholder-2026-12-17/wallet_item-before.jpg) | ![Policy details after](docs/evidence/policyholder-2026-12-17/wallet_item-after.jpg) |
| Correcting dates and cost | ![Correcting dates and cost before](docs/evidence/policyholder-2026-12-17/wallet_item_edit-before.jpg) | ![Correcting dates and cost after](docs/evidence/policyholder-2026-12-17/wallet_item_edit-after.jpg) |
| Advisor connection | ![Advisor connection before](docs/evidence/policyholder-2026-12-17/agent-before.jpg) | ![Advisor connection after](docs/evidence/policyholder-2026-12-17/agent-after.jpg) |
| Plan selection | ![Plan selection before](docs/evidence/policyholder-2026-12-17/upgrade-before.jpg) | ![Plan selection after](docs/evidence/policyholder-2026-12-17/upgrade-after.jpg) |
| Expired registration session | ![Expired registration session before](docs/evidence/policyholder-2026-12-17/auth_signup_confirmation-before.jpg) | ![Expired registration session after](docs/evidence/policyholder-2026-12-17/auth_signup_confirmation-after.jpg) |
| Web handover without app credentials | ![Web handover without app credentials before](docs/evidence/policyholder-2026-12-17/auth_handover-before.jpg) | ![Web handover without app credentials after](docs/evidence/policyholder-2026-12-17/auth_handover-after.jpg) |

### Wallet dialogs at 320 pixels

| Task | Before | After |
|---|---|---|
| Save a batch | ![Navigation overlaps actions](docs/evidence/policyholder-2026-12-17/batch-before.png) | ![Accessible footer](docs/evidence/policyholder-2026-12-17/batch-after.png) |
| Compare policies | ![Constrained selector](docs/evidence/policyholder-2026-12-17/compare-before.png) | ![Full-width selector](docs/evidence/policyholder-2026-12-17/compare-after.png) |

[See the result for three synthetic motor policies](docs/evidence/policyholder-2026-12-17/compare-result.png). The reference numbers distinguish two contracts from the same insurer.

### Sharing and checkout at 320 pixels

| Before | After |
|---|---|
| ![Permission labels fractured across lines](docs/evidence/policyholder-2026-12-17/sharing-before.png) | ![Stacked choices with the access each grants](docs/evidence/policyholder-2026-12-17/sharing-after.png) |

[Greek sharing form](docs/evidence/policyholder-2026-12-17/sharing-greek.png) · [Unverified checkout in Greek](docs/evidence/policyholder-2026-12-17/checkout-unverified.png) · [Unverified checkout in English](docs/evidence/policyholder-2026-12-17/checkout-unverified-en.png)

### Password recovery at 320 pixels

| Before | After |
|---|---|
| ![Expired link without a recovery action](docs/evidence/policyholder-2026-12-17/reset-before.png) | ![Greek explanation and replacement link](docs/evidence/policyholder-2026-12-17/reset-after.png) |
| ![Dialog exceeds the short viewport](docs/evidence/policyholder-2026-12-17/code-before.png) | ![Code input focused inside the scrollable dialog](docs/evidence/policyholder-2026-12-17/code-after.png) |

[The same 480px-high screen scrolled to verification, replacement and close controls](docs/evidence/policyholder-2026-12-17/code-actions.png)

### First policy at 320 pixels

| Before | After |
|---|---|
| ![Sticky actions cover the file picker](docs/evidence/policyholder-2026-12-17/onboarding-picker-before.png) | ![Unobstructed file picker and manual entry](docs/evidence/policyholder-2026-12-17/onboarding-picker-after.png) |

[Manual onboarding after a spent attempt](docs/evidence/policyholder-2026-12-17/onboarding-manual.png) · [Connection interrupted](docs/evidence/policyholder-2026-12-17/upload-interrupted.png) · [Manual recovery after analysis failure](docs/evidence/policyholder-2026-12-17/upload-recovery.png)

### Price, coverage dates and renewal evidence

| Priority and cause | Before | After |
|---|---|---|
| P0 · The desktop table read the extraction after an owner corrected the amount and currency. All wallet views now use the saved term price. | [Stale €600](docs/evidence/policyholder-2026-12-17/premium-table-before.png) | [Corrected £500.62](docs/evidence/policyholder-2026-12-17/premium-table-after.png) |
| P0 · The renewal comparison assumed euros, rounded amounts and printed internal fields. It now compares supported terms and links both originals. | [Raw differences](docs/evidence/policyholder-2026-12-17/renewal-old.png) | [Mobile](docs/evidence/policyholder-2026-12-17/renewal-new.png) · [Greek](docs/evidence/policyholder-2026-12-17/renewal-greek.png) · [Desktop](docs/evidence/policyholder-2026-12-17/renewal-desktop.png) |
| P0 · Future cover counted toward active totals and triggered premature expiry warnings. The lifecycle now checks the start before counting cover. | [Premature alert](docs/evidence/policyholder-2026-12-17/future-before.png) | [Wallet](docs/evidence/policyholder-2026-12-17/future-after.png) · [Greek detail](docs/evidence/policyholder-2026-12-17/future-details.png) |
| P1 · Missing prices could determine the portfolio currency. Shared totals now use known prices and distinguish missing amounts from other currencies. | Two unknown prices hid sterling premiums. | [Greek card](docs/evidence/policyholder-2026-12-17/mobile-price-greek.png) · [English card](docs/evidence/policyholder-2026-12-17/mobile-price-english.png) |

### Coverage terms and agent corrections

| Priority and root cause | Evidence and correction |
|---|---|
| P0 · The free-text list placed a green check beside declined and excluded benefits. The exclusions section looked only at a separate array. | [Before](docs/evidence/policyholder-2026-12-17/coverage-before.png) · [After](docs/evidence/policyholder-2026-12-17/coverage-after.png). Group each term once by its stated status. The absence of a free-text exclusion list no longer hides explicit exclusions. |
| P0 · Currency fell back to euros. Percentage deductibles displayed only the minimum. The wallet summary used legacy text even where a structured schedule existed. | [English detail](docs/evidence/policyholder-2026-12-17/coverage-en.png) · [Greek detail](docs/evidence/policyholder-2026-12-17/coverage-el.png) · [English summary](docs/evidence/policyholder-2026-12-17/coverage-summary-en.png) · [Greek summary](docs/evidence/policyholder-2026-12-17/coverage-summary-el.png). Show claim basis, percentage, floor and cap together. |
| P0 · An agent correcting the motor sum insured could overwrite market value. Home replacement cost could appear as the insured sum. | [Before agent edit](docs/evidence/policyholder-2026-12-17/insured-initial.png) · [After edit](docs/evidence/policyholder-2026-12-17/insured-corrected.png) · [Greek result](docs/evidence/policyholder-2026-12-17/insured-corrected-el.png). Keep insured sums separate from valuations. |
| P1 · The comparison used premium currency to rank insurance limits. | A higher limit earns a marker only when all compared limits are present in the same known document currency. The label describes the amount alone. |
| P2 · Empty perks suggested reanalysing exclusions. | Give a relevant next step to check the contract or ask the insurer about services. |

### Benefit reminders

| Priority and cause | Before | Verified change |
|---|---|---|
| P1 · The generic one-year picker accepted a date after the policy ended. The editing controls forgot the selected date on reload. | [18 January on cover ending 4 January](docs/evidence/policyholder-2026-12-17/reminder-range-before.png) | The picker and server enforce the same range. The last covered day is valid. [English](docs/evidence/policyholder-2026-12-17/reminder-range-en.png) · [Greek](docs/evidence/policyholder-2026-12-17/reminder-range-el.png) |
| P1 · The annual check-up notification exposed policy details in preview text and gave no route back to the benefit. | [Old synthetic notification](docs/evidence/policyholder-2026-12-17/benefit-inbox-before.png) | Generic default copy and a signed-in destination. [English](docs/evidence/policyholder-2026-12-17/benefit-inbox-en.png) · [Greek](docs/evidence/policyholder-2026-12-17/benefit-inbox-el.png) |
| P1 · The standard check-up flow could silently ignore a rejected save and discarded fractions of a euro. | A refused action cleared its message. | Visible failure feedback, precise benefit limit and persistent confirmation. [English](docs/evidence/policyholder-2026-12-17/reminder-saved-en.png) · [Greek](docs/evidence/policyholder-2026-12-17/reminder-saved-el.png) |

### Calendar and check-up evidence

| Priority and location | Cause | Correction |
|---|---|---|
| P1 · [Wallet calendar before](docs/evidence/policyholder-2026-12-17/calendar-before.png) | At 17:10 the fixed 09:00 alert was already past. Expiry and renewal downloaded with the same title and filename. | Choose a future local time. Each reminder carries its purpose and a separate policy date. [English](docs/evidence/policyholder-2026-12-17/calendar-after.png) and [Greek](docs/evidence/policyholder-2026-12-17/calendar-after-el.png) |
| P1 · Annual check-up | Raw extraction flags bypassed the evidence rule on cards and detail. An unverified negative could discourage a policyholder from asking about a benefit. | Use the same evidence check as Prevention. [Greek confirmation label](docs/evidence/policyholder-2026-12-17/checkup-card-el.png) |
| P2 · Quick facts | Muted text on a green chip measured 4.47 to 1. | Inherit the status text color and distinguish the value by weight. |

### Wallet actions and advisor questions

| Priority and location | Cause | Correction |
|---|---|---|
| P0 · [View more details](docs/evidence/policyholder-2026-12-17/gap-action-before.png) | An apparent reading action immediately submitted a request about a finding to an advisor and opened a commercial follow-up. | [Explicit action](docs/evidence/policyholder-2026-12-17/gap-action-after.png) and confirmation with recipient, finding and consequences in [English](docs/evidence/policyholder-2026-12-17/gap-question-en.png) and [Greek](docs/evidence/policyholder-2026-12-17/gap-question-el.png). Recheck the relationship and live finding before sending. |
| P1 · [Analysis before](docs/evidence/policyholder-2026-12-17/analysis-action-before.png) | The same button appeared with or without a policy document, plan access or write privileges. Closing an upgrade offer could leave a false failure and retry button. | [Missing document](docs/evidence/policyholder-2026-12-17/analysis-action-after.png) and [plan required](docs/evidence/policyholder-2026-12-17/analysis-plan-el.png) now lead to different actions. |
| P1 · Documents and [desktop actions](docs/evidence/policyholder-2026-12-17/wallet-actions-el.png) | The list supplied an empty callback. The menu opened outside the keyboard reading order. | Open and focus Documents, focus the first menu option, support keyboard navigation and return to the same row. |
| P1 · Finding count | One finding under review appeared as one gap plus one additional finding. | Both views separate reportable concepts from the review count. |
| P0 · [Advisor request offered during review](docs/evidence/policyholder-2026-12-17/finding-review-before.png) | The request checked ownership but skipped classification and document evidence. | [Disclose separately](docs/evidence/policyholder-2026-12-17/finding-review-after.png) and recheck when sending. [Missing evidence](docs/evidence/policyholder-2026-12-17/finding-evidence.png) also blocks sending. |
| P0 · Duplicate requests | Two simultaneous confirmations could create two conversations and two commercial follow-ups. | Serialize requests per finding, save together and [reopen the conversation](docs/evidence/policyholder-2026-12-17/conversation-en.png). |
| P1 · [Offline launch before](docs/evidence/policyholder-2026-12-17/launch-before.png) | The app launched at the public homepage, hiding the saved assistance number. A device in Los Angeles displayed the previous day for a Greek expiry. | Open the existing protected wallet route and use Athens time. [Greek](docs/evidence/policyholder-2026-12-17/launch-el.png) and [English](docs/evidence/policyholder-2026-12-17/launch-en.png) can be selected offline. |
| P0 · [Saved details after clearing storage](docs/evidence/policyholder-2026-12-17/open-card-before.png) | A tab could keep a prior contact on screen even after storage was cleared. The first fix lost track of the offline window after the background worker stopped. | Refresh open cards on change, identify the fallback by a dedicated URL without personal data, and [clear on sign-out](docs/evidence/policyholder-2026-12-17/open-card-after.png). |
