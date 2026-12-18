# Policyholder review verification

## Review checkpoint · 18 December 2026 UTC

The [acceptance report](PRODUCT_ACCEPTANCE_REPORT.md) records the current decision. Earlier entries retain their original scope.

### Final local candidate eb3ffcda

The [scorecard](PRODUCT_QUALITY_SCORECARD.md) records two consecutive optimized passes and one additional WebKit matrix. All 8,998 unit tests passed across 803 files. Verified the 89 existing migrations, API inventory, ESLint, TypeScript, changed translations, UTF-8 and the production build. The local stack used synthetic profiles, loopback auth, a private database, Mailpit and no live payment or model credentials.

Run the following on an isolated local stack with the prevention flags, local fixtures and checkout pause enabled.

```sh
REVIEW_LOCAL_FIXTURES=1 E2E_CHECKOUT_PAUSED=true ./node_modules/.bin/playwright test \
  tests/personal-review.spec.ts tests/prevention-personalization.spec.ts \
  tests/landing-friction.spec.ts tests/cross-tenant-authorization.spec.ts \
  tests/money-path.spec.ts --project=chromium --project=money-free --workers=1 --retries=0
```

For each plan visit review home, benefits, value, cost, settings, scenarios, help, claim, family and advisor packet. Check the titles, allowed controls, links and overflow. Repeat at 390 and 1280 px in English and 320 and 1280 px in Greek. Test settings again using a form opened before the paid grant expired. Use a separate verified advisor session to check that changing the topic protects the draft, a reply reaches the owner and revocation removes the shared text. Inspect initial main regions as described in the [visual review](PRODUCT_VISUAL_REVIEW.md). The screen matrix, instrumented transport inspection and job replays used separate temporary harnesses. The command above runs the repository browser tests.

The mobile inspection found a Greek label exceeding its control by 15 px despite no page overflow. The permanent owner test now checks all six text bounds and the active topic, plus the active value period. A manual wallet comparison on a priced local fixture recorded a single activity after a valid amount settled. Invalid input and editing the result added no further event. A separate unpriced fixture correctly offered premium entry. The annual check-up path now matches the general tracker for completion, use and a chosen reminder. Unit tests check the generic event payloads and refusal for a non-owner.

### Production retest on eb3ffcda

The [production job](https://github.com/moniaros/policy-wallet/actions/runs/50399947747) logged eb3ffcda3572e09c9faa07814376ab81fe17c000. The separate CI run for bebd3a98 was superseded in the queue. Its code was included in the tested descendant. The optional GitHub money-path job was skipped. The disabled-checkout journey ran in both local passes.

On the public site the authenticated empty checkout request returned HTTP 503 with the paused response. The Free calculator showed €57.50 and 10%. An initial auxiliary script expected a retired CSS class on the active scenario. The rerun verified the URL, exactly one aria-current link and policy results for all six topics. The comparison event was present on the analytics channel without the input amount. Plus reproduced the receipt totals, confirmed savings, monthly separation and attachment bytes. Each paid owner signed out, was redirected away from the protected page and signed back in. Both retained the second contact entry and monitoring remained off. Plus retained the renewal checklist and corrected offer. Family retained the private activity.

Both live screen passes returned 40 successful checks per plan, each with ten destinations × Greek and English × 320 and 1280 px. All 240 observations matched the tier and language assertions, with zero horizontal page overflow or logged page errors. The test switched the value period and checked current links and all scenario text bounds. Each locked-plan dialog supported Escape and kept the view. A separate local WebKit pass verified 120 states.

Withdrawing benefit use removed €75.50 from the report while leaving €27.50 of negotiated savings. On Family to Plus, the member input disappeared and correcting €33.40 to €42.75 retained the household label. Free access rejected both open paid forms. Both monitoring preferences stayed off with email false. Each owner could still read six entries and remove them. Basic annual tracking persisted and cleared after downgrade. The review analytics payloads for all twelve event kinds observed on the synthetic accounts contained only source and kind. These were QA events and cannot be counted as customer demand.

Two non-renewing QA grants were extended by 15 minutes while deployment queued, then explicitly expired. The database showed no active plan, review entries or outstanding calendar invitation on any of the three accounts. The Family account retained eight original policies and the others one each. The two exercised annual trackers were available with no intent, completion or reminder. Cleared tracker state, expired grants, prior inbox history and normal audit and analytics records remain. All three browsers verified paused pricing, no monitoring controls and sign-out. No production-wide job, live purchase or customer message was triggered.

### Production exercise starting on 86692822

- The Free wallet showed +€57.50 and 10% for €575 to €632.50. Checked the empty benefit tracker, six scenario choices, emergency assistance and the paused checkout response. No purchase was attempted.
- Plus scheduled and moved a reminder, completed a check-up, saved two visits, rejected a normalized duplicate and returned the original attachment bytes. Confirmed €71.00 then €75.50, separate November and December reports, a €632.50 recorded payment and €17.50 then €27.50 of personally confirmed negotiation savings. A temporary motor policy changed the portfolio total to €845.95. Removing it restored €632.50.
- Family saved a labelled receipt, edited a dependant and rescheduled, completed and reopened a private task. An unverified guest could neither accept the event nor read the policy. Direct policy access returned 403. The owner revoked the invitation.
- Both paid accounts retained claim communications after sign-out and fresh login. The targeted claim opened directly. Checked the Plus download and Family package. Verified monitoring settings, duplicate suppression during the cooldown and an existing inbox link. Both owners turned monitoring off. No external message was sent.

## Local repeat-use and reminder checks · 18 December 2026

Started from f1682656. All new checks used local synthetic accounts, loopback auth, PostgreSQL and a private mail sink. The production evidence below belongs to the previous release. No external email, deployment, payment or hosted data update was part of this pass.

| Area | Observed result |
|---|---|
| Baseline | 48 page checks across new, Free, Plus, Family, agent and admin sessions. Greek and English, mobile and desktop. No horizontal overflow. |
| Build and static checks | 8,995 tests passed in 803 files in a clean local copy. The optimized build, type checking, ESLint, API authentication audit, translation and UTF-8 checks passed. All 89 migrations matched the local database. No migration added. |
| Browser regressions | Chromium passed 14 tests including setup across personal review, prevention, cross-tenant access and public pages. The separate money-free project passed 15 including setup with checkout paused. Repeated the owner journey on the final optimized build with the prior-period test added. |
| Repeat visits | Entered €35.50, rejected a case and whitespace variant of the same visit, then saved a separate €35.50 visit. The report showed €71.00. Editing one to €40 on Plus retained the member label and updated the report to €75.50. |
| Prior period | Reproduced an incorrect total in review-value.test.ts before fixing it. The final browser test showed an expired term’s €81.37 receipt in the preceding year and removed its value on withdrawal. Unit tests cover period rollover, annual completions by policy and year, stale evidence, separate months and one usage signal per benefit. |
| Return visits | Verified sign-out and sign-in, a €575 to €632.50 comparison, replacement and deletion, an expanded linked claim, two saved calls, a calendar-only guest, denial of policy access, guest withdrawal and a private in-app digest with a working link. |
| Matrix | Repeated 120 checks on the final optimized build. Ten destinations × three tiers × English at 390 and 1280 px and Greek at 320 and 1280 px. No horizontal overflow. The stale paid form could not update settings on Free. The earlier optimized pass also returned no axe violations on the ten scanned review views. |
| Delivery | Ran the local checkup-reminder endpoint twice on each optimized build. The final pair returned HTTP 200, first writing four notifications and then zero. One Plus and one Family owner each received one private in-app alert and one mail sink message. Free, opted-out and out-of-window accounts received none. Unit tests cover changed dates, current usage, cancellations and transient lookup failures. |

The initial Greek inventory check detected changed labels. Reviewed the exact delta, refreshed the inventory and reran the suite. A sandboxed migration check could not reach loopback. The run with local access passed. Rapid navigation still logged occasional closed response streams on the optimized server. In a separate instrumented rerun all 26 review POST responses completed with HTTP 200. The browser reported interrupted GETs only. Monitor server logs on staging. Shared rate limiting, real mail transport, independent assistive technology testing and live model quality remain outside this run.

## Production verification of ea35f38d

On 18 December 2026 [CI](https://github.com/moniaros/policy-wallet/actions/runs/50299665641) and [production deployment](https://github.com/moniaros/policy-wallet/actions/runs/50301581091) passed on NEW-UI. Vercel served the new Greek and English headlines. CI skipped the optional money-path browser job. Pricing continued to report sandbox_in_production. The upgrade dialogs showed the paused state and an authenticated checkout request with no plan returned HTTP 503. No checkout session was created and no payment was attempted.

- Three isolated policyholders passed 120 browser checks across Free, Plus and Family, English and Greek, 320 and 1280 pixels on ten review surfaces. The dashboard opened the review and anonymous requests redirected to sign-in. Language preferences were restored.
- Free showed the €57.50 increase (10%) on a €575 baseline. The empty benefit view agreed with this fixture’s missing benefit data. All six scenario topics and emergency details opened. The separate Plus fixture had a documented check-up. A completion saved on the previous build was still recognised after deployment.
- Plus downloaded the renewal questions, retained its checklist and changed the offer from €650 to €660 with €632.50 accepted. The later €27.50 saving replaced €17.50. Annual and monthly downloads kept the €35.50 benefit and €632.50 payment separate. A new manual €213.45 motor policy appeared in the agenda and portfolio (€845.95). Removing that policy cleared the agenda item and restored the total.
- Both paid accounts reopened two dated case notes after a fresh login. The Plus text download and the Family archive included both notes exactly once. Two synthetic PNG files round-tripped byte for byte. Advisor views offered the connection path. No advisor was contacted.
- Family created and edited a dependant, rescheduled a private task, completed it and reopened it. A non-verified test address could not accept an invitation. Direct policy access returned HTTP 403. The owner withdrew the invitation. Acceptance by a verified guest and subsequent revocation were exercised locally. The separate Gmail scheduler accounts were left untouched.
- The Free fixture temporarily received non-billing Plus access to test a Greek monthly alert. It produced one private in-app delivery. Its link opened the matching renewal. Repeat checks produced no duplicate. Daily Plus and weekly Family checks on the two other fixtures respected the earlier delivery cooldown. The email option stayed off. No site-wide scan was run.
- Expired all three temporary grants. Each open monitoring form was rejected after downgrade. The database confirmed preferences stayed off. History remained accessible. Removed the test records, restored the original benefit tracker and verified no active grants, pending calendar invitations or review entries remained on these three accounts. The in-app delivery history was retained. These checks cover app actions and in-app delivery. Hosted scheduled delivery and email are separate checks.
- During verification a pre-release test expected filters on the empty benefit tracker and another attempted completion before the consent control was ready. The reruns checked the correct fixture and waited for the controls. The Plus attachment-free download uses the report label. After targeting that control the text export passed. No application patch was required by these checks.

## Local follow-up to 8a7089cc

Synthetic local data only. Results from older production checks below do not establish readiness of these changes. The test accounts, auth service, database, app and mail capture were on loopback. Live checkout, policy analysis keys and actual customer contact were outside this pass.

| Exercise | Result |
|---|---|
| Repository checks | 8,989 tests passed in 803 Vitest files. Type checking, ESLint, API authentication audit, i18n, UTF-8, migration verification (89 migrations) and the optimized build passed. |
| Baseline and return visits | 48 initial views across new, Free, Plus, Family, agent and admin sessions. English and Greek, desktop and phone. Fresh sign-up reached onboarding. Inspected both public landing pages and 16 post-change dashboard, review, family and claim views. |
| Tier and language matrix | 120 checks on development and again on an optimized local build. Ten review destinations × three plans × English 390/1280 and Greek 320/1280. No horizontal overflow. A paid settings form submitted after a downgrade could not change stored preferences. |
| Multi-person end to end | tests/personal-review.spec.ts creates an eight-policy portfolio, two insurers, a second verified account and multiple document versions. Verified the €57.50 difference, persisted discussion checks, reset after replacement, suppression after deletion, two retained conversations, a private dependant assignment, calendar-only consent, direct policy HTTP 403, withdrawal, sign-out/in, downgrade and retained records. |
| Additional browser sessions | Rescheduled an explicitly shared event and observed the revised date as recipient. Ending access removed the activity. Switched between claim, gap and report drafts. Only the authorised agent saw the selected text. The owner saw the response and follow-up status, then revocation removed the packet. |
| Monitoring | Two guarded local calls to the actual checkup-reminder endpoint returned 200. Job summaries matched stored runs. One Plus and one Family alert each generated one in-app event and one local email with a digest link. The repeat wrote zero. Free, monitoring off and outside-window cases were silent. Searched the mail capture for synthetic identifiers and sensitive text. None appeared. |
| Accessibility | Keyboard and disclosure tests and axe WCAG A/AA checks on ten review surfaces found no automated violations in the scanned view. This does not substitute for assistive-technology testing. |
| Browser regressions | 12 passes including setup for owner review, prevention and wellness. 19 passes including setup for paused payments and cross-tenant checks. 12 passes including setup on the optimized build for public landing, personalised prevention at 320/390/430/1280 and owner review. Runs overlap. |

### Failures during the run

- The database check constraint disallowed using wallet membership for limited calendar access. Replaced that approach with a separate accepted grant. No constraint changed. The multi-user test then passed.
- A Greek copy similarity check incorrectly paired the unchanged footer with a shorter headline. Registered the exact unchanged text with its explanation and reviewed the two new promise strings. Fixed a status guard collision and centralised calendar audience reads. Retested the guards.
- Concurrent local test servers using unrestricted direct Postgres clients exhausted development connections. Restarted the optimized candidate and tests with connection_limit=2 and pool_timeout=20. Reran the same tests successfully. Validate hosted pool capacity separately.
- The initial optimized test inherited an embedded Sentry fallback. Diagnostic traffic from synthetic sessions may have reached the project's telemetry endpoint. Tracing linked the repeated listener warning to the HTTP proxy. Disabled initialization for loopback in the browser, edge and server. On a rebuilt candidate, the instrumented ten-page run counted zero monitoring requests and the warning disappeared.
- Fast navigation or browser teardown occasionally logged a closed React response stream. The trace showed cancelled background GETs. No failed owner POST was observed. A temporary trace had a scope error, a repeated sign-up hit the local throttle and a wait for all network traffic to stop timed out. The final owner test instead verifies the actual preview POST finishes successfully, the Free prompt appears, and records persist. It passed with setup on the optimized build. A separate Free session had no outstanding requests at four one-second samples. Monitor the stream message in staging.
- The local rate limiter uses its in-memory fallback. Multi-instance rate limiting, live model quality, real payment webhooks, hosted cron and actual Gmail delivery for this candidate remain external checks. No external analysis, transaction or customer message was initiated for these checks.

## Previous local candidate for 697108af

All access used local development services, loopback auth and database, synthetic identities and non-Stripe grants. No customer data, real inbox, live charge or external AI was used. Fixtures were independent of the earlier production verification work.

## Journey evidence
| Exercise | Actual observation |
|---|---|
| Baseline | Walked new, Free, Plus, Family, agent and admin sessions in English and Greek, mobile and desktop. The 48 baseline views included onboarding, wallet, prevention, protection, family and dashboards. |
| Prevention | Existing Playwright coverage passed at 320, 390, 430 and 1280 px. Verified use versus completion, filtering, keyboard disclosure, consent and clearing, vehicle reminders and legacy check-up continuity. |
| Value | Recorded €35.50 of utilisation and a €632.50 personal payment. Reload and previous-year filter worked. A €650 offer accepted at €632.50 yielded €17.50 customer-confirmed savings, separate from the premium change. |
| Comparison | Synthetic extraction envelopes with annual €510, €575 and €632.50 schedules produced +€57.50 and 10% on the latest pair. Negotiation text downloaded. Changed vehicle or person suppressed comparison. Structured excess and limit changes were checked in both languages. |
| Document replacement | A separate Playwright fixture replaced €632.50 with €600, changed the result to €25 and removed the comparison after deletion. This test directly changed local document rows. It did not call an external parser. |
| Delivery | Monthly in-app scan wrote once, repeated scan wrote zero. A separate local capture with email enabled wrote one in-app event and one Mailpit message. Repeated scan wrote zero. The message included the review link and omitted the test activity, member, policy number and insurer. Settings and temporary grant were restored. |
| Claims and contacts | Verified the missing-evidence and missing-phone branches. Saved a case, retrieved the uploaded file and compared bytes after reload. Decompressed a local ZIP and matched its summary and two private files. No claim sent. |
| Advisor | A verified synthetic advisor could open the selected text and reply. The owner saw the response. After revocation the advisor could no longer read it. Unrelated family and personal details were absent. |
| Subscription and ownership | A stale paid settings form submitted after a downgrade could not change preferences. Direct action tests cover Free writes, wrong owner, currency, term, forged recipients, revoked attachment, removal and reply. The Free owner retains records. |
| Persistence | tests/personal-review.spec.ts generated a new local account, checked an empty Free view, granted local Family, created policy, member, activity and weekly settings, reloaded, logged out, observed the sign-in barrier, logged in again and verified saved data. Cancelled only its synthetic grant. |
| Rendered UI | 10 destinations × 3 tiers × 4 language and viewport combinations. English 390 and 1280, Greek 320 and 1280. All 120 returned a page without horizontal overflow or application error and passed the selected tier assertions. Checked scenario, contact, claim, calendar, advisor, value, renewal, benefit, review and settings screens. |
| Accessibility | axe-core main-region scan at 390 px in English on ten Family routes found zero WCAG 2 A/AA and 2.1 A/AA violations in the initial states. This does not cover every expanded dialog or assistive technology. |

## Reproduction
Use an isolated local stack with the 89 migrations, development catalogue and test identities. Require loopback DATABASE_URL, DIRECT_URL, NEXT_PUBLIC_SUPABASE_URL and BASE_URL, a local mail sink, no model credentials or live billing, and PREVENTION_HUB_ENABLED=1. Use REVIEW_LOCAL_FIXTURES=1 only in this environment. The opt-in fixture creates disposable accounts and leaves synthetic history for inspection. Use the existing test project setup for authentication.

- Run npm run type-check, npm run lint, npm run audit:api-auth, npm run verify:migrations, npm run lint:i18n-changed, npm run lint:utf8 and git diff --check.
- Run Vitest over tests/unit with the normal Gemini routing selection and blank provider keys. Run Playwright on tests/personal-review.spec.ts, tests/prevention-hub.spec.ts and tests/measure/wellness-prevention.spec.ts with projects chromium and measure, one worker and no retries.
- Build with npm run build on a clean copy. Start the resulting local server and repeat tier and responsive checks. The phase walkthroughs and matrix used ephemeral local browser scripts and synthetic storage state. Credentials and browser sessions do not belong in version control.

## Verification limits
The mixed fixture included motor, home, individual and group health, life, travel, two insurer labels, an overlapping hospital term, an expired term and an uncertain record without benefits. This verifies selected workflows with structured fixtures. It does not establish accuracy on unseen carrier PDFs or an exhaustive cross-product of every insurance line, role, device and state.

The optimized local Next.js server emitted repeated ServerResponse close-listener warnings under rapid navigation. Tracing reached the built-in compression and httpxy paths. Dashboard, wallet, review and settings returned 200. Profile sustained traffic before wider release. The CLI-only in-app scan initially fell back to notification defaults because of an import alias. The full local mail run used the TypeScript loader with dynamic import support and passed. No live throughput or deliverability claim.

## Pre-release checks
- Vitest passed 8,969 tests in 802 files. The full Playwright run passed 12 checks including authentication setup. The owner sign-out and document replacement test also passed against the final optimized local server.
- TypeScript, repository ESLint, changed-text i18n, UTF-8, API authentication audit, migration verification and the optimized build passed. Rechecked ESLint on the review components and translation module after the last button changes. git diff --check was clean.
- A two-session test exposed ambiguous Save buttons for completion and revocation. After distinct labels were added, the authenticated recipient saw completion and reopening, could not see the private dependant label, and lost the shared item after revocation. The separate advisor reply and revocation path passed.
- Verified that 256 synthetic review activity records used the internal analytics channel and contained none of the sampled fixture names, amounts, addresses or notes. Repeat browser tests produce repeated events. All local-review test signups had zero active grants after testing.
- The local gallery loaded all 56 screenshots from synthetic sessions. It is an inspection aid, separate from the running app.

## Production release · 18 December 2026

The first CI run stopped before deployment. An exact pricing comparison expected the monitoring row even with the feature disabled. Added explicit enabled, unset and disabled cases and kept the full comparison for the enabled case. Cancelled the obsolete intervening run with the same failing test. The upgrade dialog also recommended Family for a Plus feature. Corrected its recommendation, annual pricing, trial, contact and checkout plan selection. The final local suite passed 8,975 tests across 802 files, with 15 further Playwright checks on checkout and plan controls passing twice. GitHub's optional money path is disabled. Local tests used synthetic grants, mocked checkout and no charges.

[CI](https://github.com/moniaros/policy-wallet/actions/runs/50272895280) and [deployment](https://github.com/moniaros/policy-wallet/actions/runs/50275063442) succeeded for 697108af. The release verified 89 applied migrations and zero pending on development first, then production. Both checks passed the RLS, policy, key, column and uniqueness checks for review_entries.

Verified on www.policywallet.gr with the existing isolated Free QA login.

- Signed-out review requests returned 307 to sign-in. The dashboard opened the review. Both public pricing languages displayed monitoring and shared calendar information with payments paused.
- Rendered all ten review destinations in English and Greek at 320 and 1280 px. All 40 loaded with the expected headings and no horizontal overflow. The account language was restored. The Free controls remained gated. The personal review dialog offered Plus at €39 annually and household activities recommended Family at €79 annually.
- The Free comparison showed an increase of €57.50 or 10% from a €575 baseline. The benefit filters, check-up link and consent requirement worked. No production reminder was saved.

Paid record changes, sharing, mail capture and the monitoring scan were exercised locally. The live test never elevated the account, ran a production-wide scan, invoked a model, sent external email or changed billing. Observe the next scheduled run separately.

## Paid production retest

On 18 December 2026, [CI](https://github.com/moniaros/policy-wallet/actions/runs/50285220825) and [production deployment](https://github.com/moniaros/policy-wallet/actions/runs/50287218770) passed for cb926528. After the review action test loaded a real rate limiter in CI, isolating the dependency and testing the owner, pause and throttle checks brought the clean local suite to 8,979 passing tests. Development and production reported 89 applied migrations and zero pending.

- **Plus** — The renewal report downloaded. An offer of €650 accepted at €632.50 showed €17.50 saved. Editing the offer to €660 updated savings to €27.50. The €35.50 check-up record and €632.50 confirmed payment remained separate. The private claim persisted and Family file controls stayed unavailable.
- **Family** — Assigned a private activity to a dependant. A temporary membership between two synthetic accounts let the member see only the selected activity in the calendar. The private activity, dependant name and claim details were absent. The shared entry disappeared on revocation. Completing an activity removed it from the review. The case archive contained both original test files, byte for byte.
- **Production delivery** — Checked daily Plus and weekly Family preferences before and after reload. Each signed-in owner ran Check now twice and received one in-app alert. Opening the alert marked it read and showed the relevant seven-day window. An additional Gmail alias received verification and one opted-in Plus review email. Its link opened the authenticated follow-up and the correct renewal. The generic email omitted policy identifiers and notes.
- **Schedule** — The previous three production cron runs succeeded. The new build uses the same account check for manual and scheduled delivery. The full job ran twice on an isolated local production build. It wrote four deliveries on the first pass and zero on the second. Free, opted-out and out-of-window fixtures stayed silent. No production-wide job was triggered. The next scheduled production run and live retry behavior remain unobserved.
- **Cleanup** — All three temporary non-billing grants expired and Free access was verified in the UI. Monitoring was disabled, the temporary membership ended, test review entries and the alias policy were removed, and outbound alerts were paused on the alias. No pending or failed review events remained. Delivery history was retained. No charge or real customer interaction occurred.
