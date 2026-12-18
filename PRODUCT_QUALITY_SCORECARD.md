# Quality scorecard

Runtime eb3ffcda · 18 December 2026 UTC

Each result applies to the stated environment and fixture. A missing check stays open. No composite score is assigned.

| Quality question | Acceptance threshold | Evidence |
|---|---|---|
| Did the release compile and pass guardrails? | No build, type, lint, migration, translation or route inventory failures | Optimized build passed. API authentication inventory, TypeScript, ESLint, changed-string and UTF-8 checks passed. All 89 existing migrations matched local Postgres. |
| Did the unit suite pass? | No failing unit tests | 8,998 passed in 803 files on the candidate. |
| Do calculations follow the evidence? | No unconfirmed savings or duplicate benefits | Two €35.50 visits total €71.00. An edit changes that to €75.50. Months remain separate. The €57.50 rise is distinct from the user’s €27.50 negotiated difference. |
| Do permissions follow actual access? | No protected action after loss of access | Cross-tenant HTTP denials, calendar-only withdrawal, stale open settings form and advisor revocation. |
| Can users find and operate the controls? | No missing heading, horizontal page overflow or detected main-region axe findings in the reviewed states | See the [visual findings and scope](PRODUCT_VISUAL_REVIEW.md). The Greek scenario test also checks the bounding box of each label. |
| Can a second engine use the journeys? | Ten views × three plans × four language and viewport combinations | WebKit passed 120 local checks, including selecting the third scenario and confirming the current topic. |
| Do alerts respect preferences? | One eligible notification per channel, no repeat at immediate retry | The loopback job wrote four events for two paid owners and zero on replay. Free, off and out-of-window fixtures stayed silent. The deferred queue sent one current reminder and skipped three stale reminders. |
| Is checkout still paused? | No purchases, no real payment changes | Production checkout returned 503. Plan dialogs displayed unavailable checkout. The sandboxed purchase journey ran against local fixtures. |
| What still needs external evidence? | Separate provider and commercial validation | Scheduled live inbox receipt, live model calibration, production billing events and real retention and conversion cohorts remain outside these results. |

## Final review record

Both consecutive local passes used the same optimized runtime. All 34 changed source and test files since ea35f38d matched byte for byte. Setup tests are included in the Playwright totals. The local server was restarted between runs. The WebKit pass was an additional check.

| Evidence | First pass | Second pass |
|---|---|---|
| Playwright in Chromium with retries disabled | 29 passed | 29 passed |
| Three-tier screen matrix | 120 passed | 120 passed |
| Main-region layout and accessibility | 64 clear | 64 clear |
| Advisor draft isolation, response, revocation | Passed | Passed |
| Reminder job, first and repeated call | 4 then 0 | 4 then 0 |
| Deferred queue, current and obsolete | 1 sent, 3 skipped | 1 sent, 3 skipped |

Two early response stream closures appeared in the first local server log during rapid navigation. The second server produced none. A separate instrumented owner and guest run observed 26 successful review POST responses, 123 cancelled GET requests and no other transport errors. No saved action was lost. Keep monitoring unexpected disconnects.

| Production checks on eb3ffcda | First pass | Second pass |
|---|---|---|
| Free | 40 passed | 40 passed |
| Plus | 40 passed | 40 passed |
| Family | 40 passed | 40 passed |

Each set of 40 is ten review destinations in English and Greek at 320 and 1280 px. The production matrix ran twice. The detailed write, attachment and downgrade journeys were separately verified. See the [acceptance report](PRODUCT_ACCEPTANCE_REPORT.md) for the production decision and dependencies.
