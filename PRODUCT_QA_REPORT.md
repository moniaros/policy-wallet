# Policyholder review verification

## Local candidate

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
