# Visitor to paid customer, ten passes (2026-12-23)

The whole path was walked ten times on a production build with a local database: public pricing → sign-up → email verification → first questions → first policy → plan choice → checkout → plan settings, and the agent's path from pricing to setup, plan page and a client accepting the invitation. Phone (390 px) was the main width; pricing, sign-in, sign-up, dashboard, plan and upload were also seen at 1366 px, and four signed-in pages in the dark theme. Greek and English accounts, Free, Plus, Family and Agent Starter.

Built on the policyholder redesign (PR 435). No database, plan-row or price change. Consumer checkout stays paused.

## Broken, now fixed

| Where | What a person met | Now |
| --- | --- | --- |
| Agent setup, client invite | «Sent» was shown even when the invite was refused | The failure is stated. If only the email failed, the link is shown to copy |
| Agent setup, logo and profile | Failed saves were silently skipped; going back emptied the fields | The step stays open with a message; entries are kept |
| Agent setup, end | A plan chosen at pricing was forgotten | Setup ends on the agent plan page at that plan |
| Client invite email | Said the advisor was sharing «a policy» when none was shared | Says the advisor invites them to connect; the Article 14 notice is unchanged |
| Sign-up form | After a failed submit, fixing the password moved the page while the terms box was being pressed, so the click could be lost | The message clears while typing and takes the place of the rule line |
| Sign-up confirmation | A verification done in another tab was not noticed | Rechecked when the person returns to the tab |
| Agent sign-up | Promised a «free trial with one client»; Free allows ten | States the real limit |
| Agent pricing | «Popular» badge with no figures behind it | «Recommended» |
| Plan comparison | A Family holder saw Plus as an «upgrade» and a trial of their own plan | «Switch to Plus», with what happens to Family; no trial text on the current plan |
| Feature tables | «Advisor collaboration: Family only», though connecting to an advisor works on every plan | «Κοινοποίηση σε σύμβουλο» / «Sharing policies with an advisor» |
| Stripe checkout | Page language did not follow the person's language | Locale, description and trial message do |
| Upload | A small file showed «0.00 MB» | KB or MB as fits |

## Order and clarity

- Confirmation: the email step first, the chosen plan last.
- Upload with a file chosen: the drop area shrinks and the submit button is on the first phone screen (663 px, was below the fold).
- Full wallet: every «see plans» link opens the plan page with the reason and the way back.
- Plan page on phones: the recommended plan first, Free last; the feature table is readable without sideways scrolling.
- Verification, reset and claim emails share one branded layout: one button, expiry, plain link.
- «Πλάνο» is the one word for a plan; cancelling a renewal reads «Διακοπή ανανέωσης» / «Διατήρηση ανανέωσης».
- Sharing with an advisor needs Family; the advisor page now says so before the person tries.

## Reviewed, no defect found

Insurance Intelligence checkout (`lib/intelligence/billing.ts`, `stripe-subscription.ts`, `plan.ts`, the webhook and the Market Desk page) was read through. No Stripe call was made.

## Open: owner decisions

1. **Consumer checkout is paused.** The path is ready up to Stripe. Live purchases need the owner's decision and the live Stripe settings.
2. **Annual Plus (€39) costs more than twelve monthly payments (€35.88).** The page says so. It is a price decision.
3. **The Family trial is granted at every new checkout.** `createCheckoutSession` does not look for an earlier trial, so someone could cancel and start another. Decide before unpausing.

## Checks

- Unit tests: 9,628 of 9,629 passed on the last full run; the remaining one, the copy guard, passes after the new strings were reviewed and registered. The Greek text snapshot was updated on purpose. Types, lint, i18n, UTF-8, encoding and API inventory pass.
- Playwright: payment path 15 of 15 with checkout open and with it paused, public pages 81 of 81, agent journey 11 of 11, sign-in passes. Two consent-banner tests time out waiting for a quiet network: against a production build the service worker's offline-card request is never reported finished (the endpoint answers in 0.09 s).
- `verify:migrations` does not pass on this container's database, which was not built from migrations. This work changes no schema.
- **Not checked:** the live site (blocked from this container), a real Stripe payment, real email delivery.
