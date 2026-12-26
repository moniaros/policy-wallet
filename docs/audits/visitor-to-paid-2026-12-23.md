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

## Owner decisions of 23 December, and what was done

1. **When checkout opens.** Proposal and steps: [Opening the checkout](../planning/CHECKOUT_OPENING.md). A live Stripe key no longer opens sales by itself. Until `CHECKOUT_OPEN=true`, only admins and named test addresses can buy.
2. **Yearly Plus against twelve monthly payments: this page was wrong.** It said €39 a year costs more than twelve payments of €2.99 (€35.88). The live site charges €4.99 a month, so twelve payments cost €59.88 and yearly saves about €21. The €2.99 and €7.99 were prices requested on 17 December (`POLICYHOLDER_QA_REPORT.md`, launch decision 1) and written into the code's fallback prices, but never put on the live plans. The fallback is shown when the database cannot be read, so it could have advertised a price nobody is charged. It is now €4.99 and €8.99, and a test compares it with the recorded production rows without exceptions.
3. **Every free trial and free first reading is once per person**, for policyholders and agents (`lib/billing/once-per-person.ts`). It holds across periods, two open payment pages, a deleted and re-created account and "+tag" spellings of one address. The screens stop offering a trial to someone who had one. A second, unrelated email address is not detected. What is kept after deletion is a one-way code of the address; the privacy policy says so (text to be read by counsel).

**Still open:** whether the monthly prices should become €2.99 and €7.99. If so, yearly Plus must drop below €35.88.

## Eleventh pass (24 December, Athens)

Kept local at first; released on 24 December with the twelfth.

| Where | Before | Now |
|---|---|---|
| Every paid plan while purchases are paused | A mailto link: nothing happens without a mail program, and nobody is told when sales open | An email field on the plan. One email when it opens, then the address is deleted (`lib/billing/plan-opening.ts`) |
| Plan buttons | Three cards, one identical label | Each button names its plan |
| `/pricing` on a phone | The plan finder came before the prices | Prices first, the finder below them |
| Plus description | «Για όλα τα δικά σας ασφαλιστήρια», untrue at a limit of 3 | «Λίγα ασφαλιστήρια, έγκαιρες υπενθυμίσεις» |
| Fallback limits in code | 10 and 25 | 3 and 10, as on the live plans |
| Home plan cards | First lines of each plan, much the same | The three things that set each plan apart |
| Feature table | A red cross for «not included» | A neutral dash |
| Footer on phones | One long column | Two columns |

Checks: 9,670 unit tests, types, lint, i18n, UTF-8, encoding and API inventory pass (two time-limited tests needed a second run on a busy machine). Playwright: payment path 14 of 14 with purchases closed and 14 of 14 open, public pages 81 of 81; two more need the live site, which this container cannot reach. The form was submitted on seven screens against a local database. **Not checked:** delivery of the opening email.

The privacy policy names the new list, its purpose and how long it is kept. **Counsel has not read that text.**

## Twelfth pass (24 December, Athens)

Measured instead of judged by eye: axe on 23 pages at 320 px in both themes, transfer size, and real sign-ups with email read from a local inbox.

| Found | Now |
|---|---|
| An advisor who picked Agent Pro and confirmed from the email landed on the dashboard with the choice forgotten; the setup screen that remembered it was skipped | Sign-up names the plan, and the dashboard links to it until put away (`lib/pricing/carried-agent-plan.ts`) |
| Yearly billing for advisors was advertised on `/pricing`; inside the app every purchase was monthly | Monthly or yearly on `/agent/pricing`, with the period carried from sign-up |
| The plan page offered Plus to someone who had chosen Family | It offers the chosen plan |
| The plain-text part of every email opened with the stylesheet and dropped the links | Readable text with each address on its own line (`htmlToText`) |
| Sign-in and sign-up downloaded the whole app's copy in two languages | Three sections of it: 606 KB of script became 441 KB. Guard: `auth-dictionary-sections.test.ts` with a probe |
| «Όχι τώρα» to AI reading returned to a form whose only button asked again | It says the file was not uploaded and links to adding the policy by hand |
| Plan comparison on phones repeated the plan names in every row, in low contrast | The names stay on screen under the header |

The «plan is open» email went through the real sender to a local test inbox in Greek and English, and both addresses were deleted.

Checks of this pass: full unit suite (9,681 tests; ten that described the old layout were updated and re-run), lint, type check, money-free browser tests with checkout closed and open (14 each), 81 public-page browser tests. Not run: `prod-smoke.spec.ts`, which needs the live site, and the agent browser project.

## Thirteenth pass (24 December, Athens)

The earlier passes stopped at payment. This one covers what follows it.

| Found | Now |
|---|---|
| Nothing was written to a new customer about what they bought | One email at the start: plan, price, next charge or end of trial, how to stop, the 14 days (`lib/billing/subscription-notices.ts`) |
| Stopping renewal, in the app or in the Stripe portal, was confirmed only on screen | One email with the last day of access |
| A trial or a yearly renewal could charge with no notice from us | An email 3 days before a trial ends and 14 days before a yearly renewal, from the daily billing job |
| «Update your payment method» and «your subscription ended» had no button | Both open the plan page, also when they go through the event log |
| A stopped renewal could be undone only in the Stripe portal | «Ενεργοποίηση ανανέωσης» on the plan page, which also works while purchases are paused |
| The success page did not name the plan, its price or the next charge | It does, with what the plan adds |
| After a failed charge the plan page put «Upgrade» to the same plan above the card | Only the way to update the card |
| Yearly customers and yearly choices were shown monthly prices | The period they pay, or picked at sign-up |
| The plan page left overlap detection out of a paid plan's list | Listed |
| Confirmation messages in every page's corner were green on pale green, below 4.5:1 | Darker text |

Walked with real sign-ups on a phone in Greek (yearly Plus, Family trial) and on a desktop in English (Family trial): buy, stop, undo, stop in the portal, upcoming charge, failed charge, end. Stripe was a local stand-in, email a local inbox. Repeated webhooks and a second run of the job sent nothing twice. axe found no violations on these pages after the fix above. All 9,705 unit tests (one, on a date format, updated and re-run), payment path 14 of 14 closed and 14 of 14 open, public pages 81 of 81. **Not checked:** a real Stripe payment, a real inbox.

## Fourteenth pass (24 December, Athens)

Advisors after paying, and customers who come back or fall behind.

| Found | Now |
|---|---|
| An advisor's plan page showed no price, and stopping or restarting renewal needed the Stripe portal | Price, trial and the same renewal switch as clients (`RenewalControl.tsx`), without the consumer withdrawal text |
| After a failed charge both home screens said nothing, and could offer to sell the paused plan | A notice that names the plan and leads to the card |
| A former customer was offered the plan picked at sign-up, as if they had never bought | The plan and period they had, and a line that it ended (`lib/billing/latest-contract.ts`) |
| Stopping renewal did not say what the free plan means for a wallet with more policies than it holds | The dialog gives both numbers: everything stays, nothing can be added |
| An advisor in a trial saw no trial terms on the success page | Shown for every plan |

Walked with real sign-ups: an advisor through buy, stop, restart, upcoming charge, failed charge and end (Greek phone, English desktop), and a Plus customer with three policies back on the free plan. Stripe was a local stand-in. **Not checked:** a real Stripe payment, a real inbox.

## Fifteenth pass (24 December, Athens): the turns nobody had walked

Walked with real sign-ups against the local stand-in for Stripe, phone, Greek and English.

| Found | Now |
| --- | --- |
| Leaving the payment page landed on Settings (or the origin screen) without a word about the charge | The plans page, or the origin screen, says the purchase was not completed and nothing was charged. The marker is removed from the address after it is read (`components/monetization/CheckoutLeftNotice.tsx`) |
| Changing plan did not say what happens to the plan being replaced | Both plans pages and the plan section say it stops at once and that paid days left become credit, or that the trial stops (`lib/billing/plan-switch.ts`, mirroring `cancelPriorStripeSubscriptions`) |
| A customer whose last charge failed was sold plans as a newcomer, and buying the same plan failed with «Αποτυχία έναρξης της πληρωμής» | The plans pages open with the failed payment and the way to the card, and the refusal names the reason |
| A withdrawal declaration does not stop renewal, and its result did not say so | While renewal is on, the result says it stays on during the review and links to the control. The receipt time is Athens time instead of raw UTC |
| A confirmation link opened a second time, or by a mail scanner first, read «Η επαλήθευση απέτυχε» with no way on | The account's own session is told it is confirmed, or is offered a new link. Everybody else gets one neutral answer and a sign-in that comes back |
| «An account with this email exists, sign in» dropped the plan and billing period picked before the form | The sign-in link leads to that plan on the plans page, with the same billing period |

Not covered: moving from monthly to yearly on the same plan is still a request to support, by design (a second subscription or trial must not start). Credit after a plan change was seen as the request sent to Stripe, not on a real Stripe invoice.

## Sixteenth pass (26 December): what is at stake, a decision, and following it through

The risk tools of PR 446 answer «what would it cost me, what does my policy pay, what do I do about it» for someone signed in. A visitor saw none of that. This pass gives the same sum to a visitor and carries it into the account.

| Found | Changed |
|---|---|
| Nothing on the site let a visitor see a loss in their own amounts | `/loss-test` and `/en/loss-test`: ten events, the visitor's amounts, what they say the policy states, and what they would pay. The sum is `runLossTest`, the one the account uses |
| «I don't know» is the usual answer about a policy | It gives a range and says how much that one unanswered question is worth. It never reads as covered |
| A result with no next step | Three questions for the insurer to copy, written from the customer's side, or for a quote when there is no policy; three or four decisions with one concrete step each; a calendar reminder that names no event and no amount |
| The amounts would be typed again after sign-up | The account buttons keep them on the device for up to seven days. They move into the account once, after the first questions, and never replace saved amounts |
| The way in | Home page, seven insurance pages (opened on their own event), needs-check results, footer, sitemap, and the end of the first questions for someone with no document at hand |
| The agents page did not mention the risk tools | A section on the loss test, the risk plan and clients by area. No plan check exists in their pages, so they are described as included on every plan, on /pricing too (`riskTools`, `agent.riskTools`) |

Faults met while testing, all fixed: a loss that savings absorb showed «0 €», now it shows what the person would pay; the copied questions addressed the insurer as if it were the customer; the amounts moved into the account before the first questions, so an income given there would have been hidden; the account's loss test opened from sign-up showed blanks until a reload; contrast of a chosen decision, of category labels in dark mode, and one pixel of sideways scroll on the agent plan table at 320 px.

Privacy: the amounts are worked out in the browser. The page is left out of error recordings, the address never names the event someone picks, and the one usage event says only that a test was finished. A link from an insurance page does carry its own event.

Limits: what a visitor says about their policy is not carried over, because the account reads the document. Someone who tests on one device and signs up on another types the amounts again.

## Checks

- Unit tests: all 9,653 pass after the owner decisions. The Greek text snapshot was updated on purpose and new strings registered. Types, lint, i18n, UTF-8, encoding and API inventory pass.
- Playwright: payment path 15 of 15 with checkout open, and 15 of 15 with a live-type key in place but not opened, public pages 81 of 81, agent journey 11 of 11, sign-in passes. Two consent-banner tests time out waiting for a quiet network: against a production build the service worker's offline-card request is never reported finished (the endpoint answers in 0.09 s).
- `verify:migrations` does not pass on this container's database, which was not built from migrations. This work changes no schema.
- **Not checked:** the live site (blocked from this container), a real Stripe payment, real email delivery.
