# Whole-app review: security and usability (22 December 2026)

**Scope.** Everything at `14158729`: sign-in, access rules, billing, uploads and analysis, scheduled jobs, notifications, the advisor and admin sides, public pages. Security was read area by area, then the sign-in, advisor and analysis fixes were read again by a reviewer who had not written them; what that found is fixed too, and marked **(second read)**. Usability was walked in a browser against a local copy of the stack, in Greek, at phone and desktop widths, signed in as each role.

**Not covered.** Live Stripe, live email or push delivery, a real model provider, and the production Supabase Auth settings. The second reader did not go deep on erasure, the passkey step-up or the emailed reset route. Dark mode was not walked page by page.

**Rule (CLAUDE.md).** Part A ("broken / insecure") gates launch. Part B ("usability") does not. Part C is what remains, and why.

## Part A: broken or insecure, fixed

### Sign-in and accounts
| Finding | Fix | Test |
|---|---|---|
| An address registered at Supabase directly, before any account existed, kept its first password after the owner's first Google sign-in: two people held the new account **(second read)** | The earlier password and sessions end before the account is created; if that fails, no account is created | `account-takeover-regressions` |
| A password session could finish claiming an advisor-prepared wallet once the owner had linked Google to the same identity | The provider's word counts only for a session opened through that provider | `account-claim-proof`, `account-takeover-regressions` |
| Whoever registered an address first kept their password, session and passkey after the inbox owner arrived by emailed link or Google | The first proof of the inbox replaces the password, ends every other session and removes passkeys. If that fails, nothing is marked proven. The person is told their old password is gone | `account-takeover-regressions` |
| Changing the sign-in email took effect at once: a typo locked the owner out, and the "verified" mark moved to an address nobody had proven | The address changes only when its link is opened by the same signed-in account. The old address keeps working until then and is told afterwards | `account-takeover-regressions` |
| Changing the sign-in email needed only an open session, and whoever holds that address can reset the password **(second read)** | It asks for the current password, on the same guess budget as changing the password | `account-takeover-regressions` |
| A failure half way through the change could leave the app and Supabase on different addresses, or an advisor's request ended for nothing **(second read)** | One transaction, with Supabase last; whatever fails, both keep the old address | `account-takeover-regressions` |
| An unproven account could change to an address it did own, then accept an advisor's request sent to the first one | Those requests end with the change. The advisor is told the request expired, not that the customer refused it | `account-takeover-regressions` |
| Someone else's unused registration of an address blocked its owner: «account exists» at sign-up, and no mail from «forgot password» | Signing up replaces an identity that has no account | `account-takeover-regressions` |
| «Ο κωδικός σας άλλαξε» was declared live and never sent; the code behind it had been deleted | Sent on every password change and reset | `change-password-tells-the-owner`, `account-takeover-regressions` |
| Emailed reset codes were counted after the comparison, so parallel guesses went uncounted | Each guess is recorded before it is compared | `account-takeover-regressions` |
| A new advisor could mark their own profile verified during onboarding, and an approved one could change agency name or licence number and keep the mark **(second read)** | Onboarding writes only its own fields; a new name or licence goes back for review | `onboarding-agent-actions` |
| The passkey step-up covered pages but not the API, nor jobs an admin starts by hand | Both answer 403 `STEP_UP_REQUIRED` until it is done. Passkeys are off in production | `proxy-step-up-gate` |
| Three public routes nobody calls (`/api/auth/verify`, `/api/stripe/checkout`, `/api/v1/upload`) | Deleted | `audit:api-auth` |

### Paying and plans
| Finding | Fix | Test |
|---|---|---|
| Paid gap explanations were hidden by the browser only; the policy page, protection page, home page, recommendations and two API routes sent the full text | The lock sits at the shared reader, and a guard finds every file that touches the text | `gap-report-server-lock` |
| Contact-only plans and advisor plans could be bought by calling the endpoint directly | Refused at the single checkout door | `billing-checkout-catalog` |
| Upgrading made a second Stripe customer and gave no credit for the plan being replaced | The customer is reused and the paid remainder credited; a trial or free period earns none | `billing-checkout-catalog`, `billing-integrity` |
| A failed renewal looked like «no plan», and the past-due subscription survived a new purchase and account deletion | It is shown with a link to update the card, replaced by a new purchase and cancelled on erasure | `billing-integrity` |

### Advisors and customers
| Finding | Fix | Test |
|---|---|---|
| An advisor who typed the email of any member who had not clicked the verification link got their name, phone and tax number | Only a row nobody has claimed counts as a prepared customer | `customer-resolution`, `signup-phantom-claim` |
| Any advisor who typed the email of a customer another advisor had prepared saw the name, phone and photo recorded there, and could write their tax number **(second read)** | Both belong to the advisor who prepared the customer. Anyone else sees the email they typed | `agent-consent`, `create-customer-status`, `bulk-import-route` |
| An endpoint no page used, and the notifications page, still sent customer names past that rule | The endpoint is deleted; the name is no longer sent | — |
| Bulk import revealed which addresses already had accounts | The answer is the same either way | `bulk-import-route` |
| The customer could read an advisor's private notes through the proposal endpoint | The conversation is no longer in that response | `proposal-response-route` |
| An advisor could put a task with any link in a stranger's list | Needs an accepted relationship; a task links only inside the app | `task-questionnaire-ownership` |
| After a transfer the previous advisor kept the customer's conversations; after a dismissal, questionnaire answers still went to them | Access and delivery stop with the relationship | `access-ends-with-relationship-change`, `collaboration-private-notes` |
| Exported customer lists could carry a spreadsheet formula in a name | Written as text | `csv-cell` |

### Uploads, AI and scheduled jobs
| Finding | Fix | Test |
|---|---|---|
| An older analysis run could overwrite a newer run's findings, and a finished run could be executed again | A run is claimed once, with its lease; only queued or running runs execute | `analysis-run-lifecycle` |
| A run the queue never started stayed «σε ανάλυση» forever | It is closed after 30 minutes without a queue, 24 hours with one, and its document is kept, also when the queue itself reports the failure **(second read)** | `analysis-run-lifecycle`, `reap-stale-analyses-job` |
| Any signed-in user could trigger the clean-up of other people's runs through `process-policy` | It touches only the caller's policy, after the owner check | `process-policy-reaps-own-runs-only` |
| Prompts for questions, gaps and explanations carried names, contact details and tax numbers | Removed before anything is sent | `acord-sections` |
| Session recordings sent to Sentry could carry tokens and addresses in URLs | Scrubbed at any encoding depth | `sentry-replay-scrub` |
| A push subscription could point at any server | Only known push services, checked at registration and at send | `push-endpoint-allowlist` |
| Public forms mailed back what the sender typed, to any address, as often as asked | The reply repeats nothing and goes to an address at most once per quiet day | `form-emails` |

### Personal data
| Finding | Fix | Test |
|---|---|---|
| Deleting one account erased records shared with that person but owned by someone else | They are detached; the owner keeps them | `gdpr-erasure-service` |
| Files sent to an advisor, an advisor's licence and logo, and pending links survived erasure | Deleted | `gdpr-erasure-service` |
| The version on a consent record came from the browser | It comes from the server | `ai-processing-consent-capture` |
| Next.js, Sentry, zod and transitive packages had published advisories, and the weekly audit hid the result | Upgraded; the audit now fails on high or critical | — |

## Part B: usability, fixed
| Finding | Fix |
|---|---|
| The dashboard said nothing was found while findings were open | The all-clear appears only when the check covered the wallet and found nothing |
| Grey text fell below readable contrast on both page backgrounds | Fixed once, in the colour itself |
| On a phone: gap cards, the protection summary, advisor inbox filters and the wallet toolbar broke or cut text; checkboxes were squashed | Laid out for 320 px and up |
| Links in help and branch content sent customers to advisor pages and back | Each role gets its own pages |
| Wide admin tables could not be scrolled from a keyboard | Named, focusable regions |
| Greek text appeared unannounced on English pages; dates were written three ways on one page | Marked «Shown in Greek»; one date format |
| A person signed in to an account with another role was never told | A notice says so |
| Advisors saw «Unknown» for a customer whose name is not theirs to see, and some errors in English or as codes | The email or ΑΦΜ they typed stands in; the messages are in the reader's language |
| The advisor's activity list was always in English, and said a customer had connected as soon as the advisor added them | In the reader's language; «Προσθήκη πελάτη» until the customer accepts |
| On a phone the bottom bar covered the message under an open settings field | It scrolls into view |
| Advisor pages printed what the server returned: «SCAN_FAILED» on an unreadable upload, English on questionnaire templates, and a broken page when a document request or proposal failed | A sentence in the reader's language; `action-errors-are-translated.test.ts` covers every screen outside the admin area |
| With the shared rate-limit store unreachable, every limited request waited 4.3 seconds before the local fallback | One quick retry, then the fallback |
| Switched-off automations in the admin area were faded below readable contrast | Marked with a dashed outline |

## Part C: what remains, and why

**Needs an owner decision**
1. Enforce email verification. Until then an unproven account can use the app, though it cannot accept an advisor.
2. Whether family members see each other's health policies by default.
3. Newsletter sign-up has no confirmation email (Brevo setting plus a template).
4. Whether earlier AI consents must be asked again.
5. Before passkeys are switched on: whether a password reset on a proven address should remove them, and one screen that handles `STEP_UP_REQUIRED` for a page left open past twelve hours.

**Needs access or a migration this review did not have**
1. Row-level security is off on 86 of 97 tables. The app does not depend on it (all access goes through the server), so it is a second layer, not an open door.
2. `recipient_id … ON DELETE CASCADE` on shared records. Account deletion no longer reaches it; the column should still be changed.
3. Binding a `User` row to its Supabase identity by id instead of by email.
4. Rate limits are per server instance without Upstash.
5. Refunds and disputes do not end access; two checkout pages open at once can both be paid. Both need Stripe test mode. Checkout is paused.

**Small, left as is**
- Someone who has only used Google cannot use the Google button after changing their sign-in email: Google vouches for the old address. They sign in with the password the change asked them to set.
- After a customer transfer the new advisor inherits the previous one's private notes. The transfer screen is not reachable today.
- Moderate advisories remain inside Sentry's own dependencies.
- A newer hooks lint rule flags 11 existing lines. The plugin is pinned at the version lint was already using.

## Decisions taken
- The personal-data export still includes explanations the plan locks. The right of access (Art. 15) covers what we hold about someone, paid or not.
- When Stripe cannot be read while a plan is replaced, the remainder is credited: otherwise the customer pays for our failure.
- Asking to move to an address that already has a row gives one answer, whether a person holds it or an advisor prepared it. Sign-up does the same, so neither form reveals which.
