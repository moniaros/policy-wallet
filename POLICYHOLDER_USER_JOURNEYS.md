# Policyholder journey map

| Starting point and intent | Main action and outcome | Recovery or restriction |
|---|---|---|
| Sign in, register, recover access | Redeem the verification link once or sign in, then resume onboarding or the wallet. | Expired links need a new request. Protected routes require a session. |
| First visit | Explain why a document is useful and offer manual entry. | Consent precedes analysis. Preserve a manual path when analysis is unavailable. |
| Dashboard and wallet | Check dates, find the relevant policy and open its details. | Distinguish an empty portfolio from an empty search. Keep add reachable without covering results. |
| Upload | Choose the document and branch, check consent, review extracted facts. | Explain unsupported, unreadable, wrong-branch, duplicate and capacity outcomes. A declined file must not create a policy. |
| Manual entry and edit | Enter insurer, number, dates and optional premium. Confirm the currency when editing a price. Confirm the saved values after reloading. | Reject invalid periods. Clearing the amount should remove it. Concurrent tabs must respect capacity. |
| Details and comparison | Inspect terms, dates, benefits, documents and source before comparing cost. | Missing values or differing currencies prevent a combined total. |
| Protection and life changes | Choose an area or lens and update relevant answers. | Treat possible gaps as questions. Refer to the contract or ask an advisor. |
| Advisor and requests | Connect, read messages, open a request and review the recipient before submitting. | Keep drafts recoverable. Prevent a second submission. Respect the owner boundary. |
| Activity and reminders | Open a notification, review the underlying item and manage preferences. | Distinguish a saved preference from successful delivery. |
| Upgrade or manage plan | Compare plans, choose a billing period and check the amount before continuing. | An unavailable checkout or unverified return must never imply payment. |
| Account, privacy and support | Manage profile, security, sharing, consent and notifications. Use Help for the next step. | Confirm sensitive actions. Preserve return navigation and existing access checks. |

This map specifies intended behavior. The [QA report](POLICYHOLDER_QA_REPORT.md) distinguishes exercised actions from screen inspection.

## Recovery paths

- **Replace a removed policy.** Enter the new policy manually if the initial read was used. Reopen the wallet and confirm only the new policy occupies the place.
- **Save part of a batch.** Select files by keyboard, review the results and save valid entries. Keep failed items open with specific explanations. Resolve or dismiss the remaining items.
- **Compare three contracts.** Select two policies in one insurance branch. Add an eligible third from the results. Match policy numbers before reviewing prices and limits. Open details, start another comparison or close to return to the launcher.
- **Recover access.** Keep password entry available if browser storage is restricted. Offer passkeys only when enabled and supported. Test enrollment, step-up and a fresh sign-in separately.
- **Share and recover.** Choose view or edit access. Reject an invalid or self-addressed invitation, retry after a network failure without losing the choice, or cancel to reset the form. After a downgrade, inspect existing access and confirm the intended recipient before revocation.
- **Verify a purchase.** A completed but unpaid session may still settle. Check the same checkout for up to a minute and avoid duplicate payment. For a return that cannot be verified, offer account review and help. An older checkout cannot stand in for today's plan.
- **Reset a password.** Request a link, follow it in another browser, set the password and sign in. A reused link offers a fresh request. For email code recovery, request a replacement or close and reopen with an empty form.
- **Manage family access.** Resend or cancel a pending invitation. Join with the intended account. Check shared and private policies separately. End membership and revisit the old link and wallet.
- **Read reminders.** Open delivery history from a saved URL, switch to the inbox and reload. Read one item, then all. A failed bulk action preserves the earlier read. Check email delivery records independently.
- **Recover a first upload.** Read the Free allowance before choosing AI or manual entry. After a network interruption, check the existing job. After five minutes, offer a fresh status check. Sign in if the session expired. When the allowance is used, edit the retained policy or start a manual entry if nothing was saved.
- **Change the file.** A retry with the original file uses the saved policy. Selecting a replacement clears the previous selection and associates the next read with the new file.
- **Check a corrected price.** Compare the saved term amount on the phone card, desktop list, detail and dashboard. Confirm that the original schedule remains available.
- **Review a renewal.** Compare two dated terms, check the premium change, deductible and glass coverage, then open both original PDFs.
- **Check a future policy.** Look for the start date on the detail page. Before that date the price stays out of current totals. If no policy is active, use Cover or Actions to revisit the saved policies.
- **Understand a claim.** Find accidental damage in the portfolio, open the policy and compare the per-claim amount, deductible percentage, minimum and maximum. Check declined and excluded items separately.
- **Verify an agent correction.** An agent with management access checks the insured sum and saves a correction. The owner reloads the policy and checks both the corrected insured sum and unchanged market value.
- **Schedule a benefit reminder.** Open Prevention & benefits and review any unverified terms. Choose a valid day, save, reload, and confirm the date. Cancel with Undo or Clear choice. Open a due reminder from the inbox to return to the benefits section.

- **Export a reminder.** In Wallet, open Perks & dates. Pick the benefit, renewal or expiry, then Add to calendar. Choose a future local date and time within the deadline. Download the file and import it in your calendar. Verify the event time, alert settings and sharing preferences there. This action does not change in-app reminders.

- **Review a policy.** Open Documents from the wallet or its desktop row menu. The disclosure opens and receives focus. In Items to review, a missing source points back to Documents. With a suitable file, Free and Plus show the Family offer. Closing it leaves the analysis history unchanged.
- **Ask about a finding.** A policy owner with collaboration access and a linked advisor expands an eligible finding, chooses Ask your advisor and checks the named recipient and finding. Cancel leaves no record. Send question opens a conversation and follow-up. Open conversation returns to the question after refresh. A second tab reuses the active conversation. If access or evidence changed, refresh before trying again. An unconfirmed send prompts a refresh to check whether the question was saved. A read-only advisor can review the finding without seeing owner-only send or write controls.

- **Get help without a signal.** Open the wallet once online to save available assistance contacts. The app launch URL opens the wallet. Without a connection, check the saved date, switch language and choose the relevant number. Return to the wallet after reconnecting. A previous single-language card gains the switch on its next online refresh.
- **Return to an open assistance card.** An updated number replaces the old link when the wallet refreshes. Signing out clears open cards. Opening the wallet after sign-out requires signing in again.
