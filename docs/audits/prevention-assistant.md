# Personalised prevention · production and local verification, 19 December 2026

The [active objective](prevention-objective.md) ends at G01. The [ledger](../../PRODUCT_COMPLETION_LEDGER.md) maps each requirement to evidence. The earlier nine-module release and its production results belong to a different revision.

## Initial local runtime and scope

| Question | Observed |
|---|---|
| Source | Branch `codex/policyholder-prod-check`, base `3b055a60`, local application and test fingerprint `tree-f57af92792c02e6d7aa3`. Reviewed recent changes `eb3ffcda` and `bebd3a98`. Preserved the existing billing review note in STATUS. |
| Local build | Node 24.21.0, Next 16.3.6 production build, localhost port 3191. The isolated copy matched all 2,850 selected source, test, public asset and configuration files byte for byte. |
| Data | Loopback PostgreSQL, local authentication and Mailpit. Prisma schema valid and 89 migrations current. Existing progress, usage, policy document, review entry and subscription tables suffice. No migration. |
| Configuration | Both prevention flags set to 1 locally. Registration enabled for local fixtures. Checkout paused. No provider keys required for this pass. |
| Deployment | NEW-UI was at `3b055a60` during the initial local checks. See the production retest below for subsequent releases. |
| External dependencies | Synthetic extraction records, citations and document metadata exercised the application boundary. Live model accuracy, insurer eligibility, a real PDF download, internet mail and payment processing remain outside these results. Commercial launch remains a separate decision. |

## What was broken

- Conditions appeared in the review without manageable progress. The prevention plan now resolves the source, schedules the step and feeds the same identifier into the agenda and review signals. A quotation needs a document link, verification and matching text. A date must be valid, explicitly present and match the extracted date. Multiple dates, uncertain terms and recurring periods do not create calculated deadlines. Original-language excerpts stay in their source language.
- The procedure field displayed by the interface could disappear during extraction. The schema, citation allowlist and term resolver now retain it. Network and eligibility evidence stays tied to the benefit. The owner can record use separately from preparation. Limits and personal records cannot establish an insurer balance.
- Old or duplicate records could keep actions alive. The same owner, insurer and policy number select the current upload. Document removal, changed source, term expiry, completed renewal decisions and elapsed appointments are checked in the relevant read, write and delivery paths. Different beneficiaries and policies retain separate identities. An old dismissal can be reopened explicitly.
- Reminders could fall after an appointment. Browser and server validation enforce the earlier boundary from appointment, clause, period and expiry. The user can set tomorrow, snooze by one day, move the appointment, cancel the reminder, dismiss, complete or reopen. Health choices require affirmative consent. A reminder is always a separate choice.
- Household activity was disconnected. Family owners can see a dated appointment and inspect the associated policy's beneficiary wording. Calendar access is checked again for each recipient. Guest data excludes the person's private notes, dependant names and documents. Invitations and record editing stay in the existing family view.

## Design review and retest

| Finding | Change and evidence |
|---|---|
| The [old first screen](prevention-images/before390.png) gave three similarly weighted choices without a date or direct route to personal and household work. | The [new phone view](prevention-images/en390.png) leads with a dated clause and provides direct section links. The [desktop view](prevention-images/en1280.png) pairs the queue with the tracker. |
| The [first revision](prevention-images/first1280.png) split the last letter of Unconfirmed. The subsequent four-link phone layout overflowed by 4 pixels at 320. | A two-column filter grid and wrapping navigation passed width checks in [English](prevention-images/en320.png) and [Greek](prevention-images/el320.png), including expanded states. |
| The chronology error announced both a date range and a contradictory error. A lone condition left half the desktop blank. | The [condition editor](prevention-images/condition.png) puts dates alongside the source and announces one specific correction. The test verifies both the alert and disabled action, then saves a corrected date. |
| One rationale for every suggestion was unhelpful. | Each [optional action](prevention-images/suggestions.png) now has a specific reason. Motor and home reminders use owner-selected dates. Assistance is phrased as a question if coverage is unknown. |
| A family association could be mistaken for proof of coverage. | The [owner view](prevention-images/el-family.png) shows sourced wording or a clarification prompt. A separate account tested grant, access, policy denial and withdrawal. |

The initial Greek clear-choice test targeted the old completion label. The corrected test locates the explicit reopen button, verifies persistence and clears the choice. The source fixture now creates its own document row. The Greek terminology guard caught three wording issues before the updated inventory was regenerated.

## Customer decisions

The [home check-up](prevention-images/home.png), [policy detail](prevention-images/policy.png), [review](prevention-images/review.png) and [benefit controls](prevention-images/el-benefit-controls.png) provide paths from cover to action. Wallet comparison, history and coverage tools stay available from the monthly review. The pricing and homepage checks showed paused paid registration. Basic tracking remained usable on Free. Plus retained paid renewal review and private monitoring. Family added coordination and access management.

An owner could open an editable [advisor draft](prevention-images/advisor.png) from a dental benefit. Consent was unchecked and no message was sent. The [agent dashboard](prevention-images/agent.png) was inspected independently. No progress-sharing permission was introduced. Reusing the existing records and jobs avoids a second schedule or a page-load AI call. No conversion, retention, savings or clinical outcome has been measured.

## Reproduction and results

Use a disposable local stack only. Both prevention flags, loopback authentication, a local mail sink and the repository's synthetic setup are needed for the browser fixtures. Keep remote service keys and checkout disabled.

| Evidence | Result |
|---|---|
| Production build, type-check, ESLint, changed-text and UTF-8 checks | Passed |
| API auth inventory | 115 routes matched, zero findings |
| Unit suite | 9,047 passed in 804 files, including all 44 catalogue branches with an explicit condition, optional contact preparation and no invented benefits |
| Chromium Playwright | 19 distinct browser scenarios passed across two invocations, plus the authentication setup in each. No retries. Checked 320, 390, 430 and 1280 pixel views across the suite. |
| Accessibility | 64 Chromium main-region scans covering 16 route and role pairs, two languages and two widths. Zero reported axe WCAG 2.0/2.1 A/AA violations, no horizontal overflow. Keyboard disclosure tested separately. This sample is not a conformance certification. |
| Independent navigation replay | Two early stream closures appeared in the combined local server log. Replayed dashboard, review, prevention, family and direct suggestion navigation at 320 and 1280 in Chromium and WebKit. All 20 loads returned 200, with zero page errors, 5xx responses, overflows or additional stream closures. Cause unconfirmed. |
| Scheduler | Two authenticated loopback calls to `/api/v1/jobs/checkup-reminder` returned 200. First pass wrote four review events and delivered one requested Free reminder. Two stale schedules were cancelled. Dismissal stayed silent. Second pass wrote zero and reminded zero. Mailpit and the event store showed exactly one email and one in-app review per eligible paid account. Free automatic monitoring, disabled cadence and outside-window cases stayed silent. Synthetic job fixtures were removed. |
| Ledger | The JSON and Markdown matched. A disposable copy with a different tree was rejected. Reopening invalidated every stale verification in that copy. |

```sh
npm run verify:migrations
npm run audit:api-auth
npm run lint:i18n-changed
npm run lint:utf8
npm run type-check
npm run lint
npm run build
npx vitest --run tests/unit
REVIEW_LOCAL_FIXTURES=1 npx playwright test tests/prevention-assistant.spec.ts --project=chromium --workers=1 --retries=0
REVIEW_LOCAL_FIXTURES=1 npx playwright test tests/prevention-hub.spec.ts tests/prevention-personalization.spec.ts tests/personal-review.spec.ts tests/cross-tenant-authorization.spec.ts --project=chromium --workers=1 --retries=0
node scripts/verify-prevention-ledger.mjs
```

The scheduler and cross-engine replays were separate local probes. Playwright's mixed test creates a fresh synthetic identity and changes its local entitlement between phases. The broader personal review test uses another user and a separate recipient. All saved images use synthetic data.

## Scheduling follow-up · 19 December 2026

On the live site, all three synthetic accounts had the prevention hub with optional personalization off. The initial local tests had both enabled. This hid appointment dates on ordinary actions and the server would ignore the date even if submitted. Scheduling and clearing a date now work independently of personalized questions. The legacy annual check-up keeps its existing reminder workflow.

On `tree-83650159b8729cd943e6`, the optimized local build, CI guardrails, migration verification and 9,048 tests across 804 files passed. Repeated the three-tier browser scenario with personalization enabled on port 3191 and disabled on port 3192. The related browser suite, 64 accessibility scans and two local scheduler passes succeeded. The delivery checks used Mailpit.

## Production retest · 19 December 2026 UTC

[Initial deployment](https://github.com/moniaros/policy-wallet/actions/runs/50477382119) shipped `aa98300a`. The [follow-up deployment](https://github.com/moniaros/policy-wallet/actions/runs/50479145779) shipped `ad9d68b9` after [CI passed](https://github.com/moniaros/policy-wallet/actions/runs/50476482166). Confirmed the commit in each deployment log. The live hub was available with optional personalization off throughout the test.

Signed in to www.policywallet.gr with three isolated synthetic policyholders. Checked the account and plan before each run. Exercised the controls in mobile Chromium and checked navigation and overflow at 320, 390 and 1280 pixels on all three plans.

| Plan | Live observations on the final release |
|---|---|
| Free · Greek | Health actions required consent. A movement reminder and a separate appointment survived reloads. Monitoring settings and the household editor were unavailable. |
| Plus · English | Five home actions appeared. Two identical test terms produced one item with no verified deadline. Scheduling respected policy expiry. Annual check-up reminders, completion and reopening worked. Private Family data was unavailable. |
| Family · English | All six motor steps were present and renewal opened the matching policy review. The vehicle inspection plan persisted. A private dependant appointment linked to the correct record. Changing its date, completing it and reopening it updated the household view. Eligibility required clarification. Roadside use moved through unused, used and unconfirmed filters. |

For the Free health step, Plus leak check, Plus unverified term and Family vehicle inspection, saved tomorrow's reminder, postponed one day, rejected a reminder after the appointment, saved corrected dates, dismissed, completed, reopened and cleared. Verified appointment-only saves without a reminder. Each transition was checked after navigation or reload. The owner could access the Family policy. The other test accounts received HTTP 403 and no private appointment data.

The owner checks used daily monitoring on Plus and weekly monitoring on Family with email off. One Plus in-app alert was recorded on the first release. Family reported no new alert. Repeat checks produced no duplicate. The inbox links opened the review. No production-wide scheduler run, invitation, external email, PDF upload, AI extraction or payment was attempted. Verified document provenance and shared calendar permissions with local fixtures only. The temporary production home policy used unverified synthetic terms.

After testing, removed the synthetic home policy, calendar entry, dependant, usage, progress and monitoring preferences. Expired both temporary non-renewing QA grants. The selected policy, plan, annual check-up, progress, usage and review fields matched the pre-test snapshots on all three accounts. The in-app alert and normal audit history remain. Pricing showed checkout paused and an empty authenticated checkout request returned HTTP 503 for each plan.

Each account reported Free before sign-out. After sign-out the profile endpoint returned HTTP 307 to sign-in and the protected prevention page required authentication.

## Signed-out reminder links · 19 December 2026 UTC

On `ad9d68b9`, a prevention email destination opened the exact task in a signed-in session. The same address in a new browser session reached sign-in with the fragment intact, then lost the task when returning to the wallet. The sign-in page now retains recognised prevention fragments for the validated `/wellness` destination. Other callback destinations remain unchanged.

On `tree-80effacdc67e37c14505`, added a fresh-session browser check for the encoded vehicle inspection link. The three-plan scenario passed with personalization enabled and disabled. Build, migration and CI checks, 9,048 unit tests, 19 related browser checks including setup, 64 accessibility scans and two local scheduler passes succeeded. The accessibility and browser runs were repeated separately after an expired session and an overlapping language change on a shared fixture.

## Scheduled prevention email in production

[CI](https://github.com/moniaros/policy-wallet/actions/runs/50483433104) and the [production deployment](https://github.com/moniaros/policy-wallet/actions/runs/50485088163) succeeded for `d4868d3a`. Verified the deployed revision and the repaired signed-out path on each test account before the scheduled run.

On 20 December 2026 the ordinary `checkup-reminder` cron started at 06:00:49 UTC and finished at 06:00:50 UTC. Three prevention reminders were due. All three succeeded with zero cancellations or failures. No manual production-wide scan was run.

| Synthetic account | Scheduled through the live wallet | Gmail inbox | In-app inbox |
|---|---|---|---|
| Free | Movement step with consent | 1 | 1 |
| Plus | Vehicle inspection | 1 | 1 |
| Family | Road tax reminder ahead of the planned date | 1 | 1 |

All three English emails arrived in the Gmail inbox at 06:00:50 UTC. The generic copy omitted the policy number and task details. Opened each delivered View details link with and without a signed-in session. All six visits and all three in-app links opened the exact task in view. No duplicate event or email was observed. This run covered explicit prevention steps. The separate annual check-up sender and other mail providers were outside this test.

Cleared each test choice and removed the temporary Free policy. Confirmed no pending prevention entries remained. Previous QA review digests were turned off to isolate this run and left disabled. Both temporary non-billing grants expired. The three delivery records per channel and normal audit history remain.

The wallet reported Free for all three accounts after cleanup. Pricing displayed the checkout pause and empty authenticated checkout requests returned HTTP 503. Verified sign-out and protected route redirects for each account.
