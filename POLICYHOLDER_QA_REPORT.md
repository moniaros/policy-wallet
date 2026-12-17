# Policyholder QA record · 17 December 2026

## Production follow-up · 17 December

- A dedicated synthetic account started with three policies. An approved temporary Family entitlement allowed manual entry and one live analysis of a synthetic motor PDF. The form rejected reversed dates. The edited €219.75 manual premium and €387.25 extracted premium persisted through reload, comparison (€607 combined) and portfolio export. Search, renewal dates, reminder history, calendar download, offline assistance and language switching were exercised. The profile was returned to English.
- Local text classification on 19 private PDFs exposed four Greek renewal schedules misclassified as terms. After the fix the local results were nine policies, four renewal schedules, two possible guides or terms documents, one other insurance document and three scans. This test measured classification only. The files stayed local. Regression fixtures are synthetic.
- Release `93052c48` fixed a blocked signed PDF preview and a stale processing label. Chrome showed the synthetic PDF, the authenticated download matched its bytes and anonymous access redirected. Free was restored and verified. All five policy details opened, including the two new test records. Both add paths showed the actual overage and the portfolio export returned 403. The plan dialog responded to keyboard billing changes and Escape.
- A 40-state production sweep exposed clipping of the unlock button on short recommendation previews. A shared grid cell now sizes the preview to fit the controls. Both widths passed a browser layout simulation before release.
- The live catalog displayed €4.99 and €8.99 monthly and €39 and €79 annually. No hosted prices changed. Signup was paused. Checkout, payment settlement, external delivery and physical devices were outside the live pass.

## Original local test pass

Testing used an isolated local Next.js site and Supabase stack, synthetic accounts, private local storage, local mail and mock analysis. The initial local production build passed. No live checkout, production database or real recipient was used.

Two simultaneous manual saves against a one-policy limit yielded one saved record. The other tab showed the limit. An invalid period was rejected. Clearing the premium persisted a null and the corrected expiry appeared in the wallet. The mobile menu returned focus on Escape.

## Browser evidence

The [route inventory](docs/evidence/policyholder-2026-12-17/README.md) records 93 requested URLs or states in the Greek pass and 89 in the English pass. That includes aliases and redirects. A redirect proves routing only. The public pricing URL always uses its own language. [Before and after images](POLICYHOLDER_UX_AUDIT.md#before-and-after) use synthetic data.

- Captured 96 baseline views. After changes and targeted retesting, the combined matrix contains 651 Greek-pass and 356 English-pass page captures. Each returned a final HTTP 200 without document-width overflow, uncaught browser errors or recorded HTTP errors. This checks rendered states, not every interaction or the accuracy of every translated sentence.
- Axe ran at 320 and 1366 pixels on both passes. The 364 sampled scans reported no violations under the selected WCAG A and AA rules through 2.2. These checks cover visible content in the captured state. They cannot establish WCAG conformance.
- Seven 390px dark-mode pages passed additional axe and width checks. Two successive viewport captures of each settled page matched exactly. This is a stability check, not a comparison with an approved pixel baseline.
- Reviewed mobile captures, desktop layouts, the offline language control, focus return, keyboard billing selection and touch targets. Browser emulation did not enter standalone display mode. Installed-device safe areas, OS prompts and service worker behavior across upgrades remain unverified.

## Functional checks

Results below are separate runs with overlapping setup and cases. Do not sum them as unique tests.

| Run | Result | What was exercised |
|---|---|---|
| Core browser regression | 44 passed | Sign-in, registration fields, invalid login, wallet, protection, legacy links, branch navigation, batch UX, shell widths, mobile review, advisor retry and reminder completion, unrelated-account access denial. |
| Document validation | 13 browser and 3 API checks passed | Non-policy files, wrong branch and correction, spoofed type, corrupt and oversized documents, unreadable scan, valid upload, duplicate, supporting document. A repeated run reached the hourly rejection budget. A separate account completed the run. The three API cases originally skipped on a stale capacity condition passed separately after correction. |
| Prevention | 14 passed | Benefit provenance, eligibility language, consent, keyboard disclosure, period selection and saved progress on an isolated local stack with both feature flags enabled. |
| Free and upgrade paths | 12 passed in the selected rerun | Locked report and PDF, AI question lock, usage, Family-only analysis, billing period sent to intercepted checkout, upgrade entry points and plan return. Earlier separate checks exercised a bogus session and synthetic auto-renewal cancellation. No Stripe charge. |
| Broader browser audit | 68 passed, 1 skipped, 4 failed initially | Help, console checks, accessible controls, mobile layouts and advisor regressions. All four failures were duplicate project runs of two account-isolation cases. Fixed the test server address, response parser, HTTP methods and document authorization order. Both cases passed in the 44-test core run. The landing focus-trap probe can skip when no trigger opens a dialog. |
| Repeat of core subset | 25 assertions passed | This redundant run hit its 160-second time limit on teardown. The larger core run finished cleanly. |

Additional hands-on checks covered a fresh Free account uploading a synthetic PDF, a saved active policy, a consumed initial-extraction marker and HTTP 403 for bulk extraction. The provider was mocked. A questionnaire rejected whitespace, restored its draft on reload, persisted one response and showed completion on reopening. A deliberately failed advisor request retained its text before retry. Annual billing was checked at 320px in both public pricing languages and in the wallet.

## Disconnected browser check

An additional check against the local production build reproduced a generic error screen when the network was disconnected. The service worker had not registered on a first wallet visit and the cached Next page depended on unavailable scripts. The updated worker produced [this offline card](docs/evidence/policyholder-2026-12-17/offline.png) on the first visit. Chrome returned the synthetic assistance number and its correct telephone link with networking disabled. No call was placed. After reconnection and sign-out the cached personal card was absent. The generic offline page remained available. This covers browser offline mode, not a physical installed device. Remote sign-out cannot guarantee immediate removal on a device with no connection.

## Final browser retest

- A fresh local signup created one account. The same one-time link initially submitted twice, showing failure after verification. After the fix one request verified the account, the page showed success and Continue opened onboarding. This used the local verification token directly. Email transport and inbox delivery remain untested.
- Greek and English portfolio exports each showed five policies and localized statuses, rendered at 320px and printed to PDF in Chrome. The paid account received private, uncached HTML. Free access returned 403 and an anonymous visitor was redirected.
- Changed a test premium from €312.40 to £725.36, reopened Dates, checked the saved row and printable report, then restored and verified €312.40. The revised edit form had no width overflow or selected axe findings at 320px and 1366px. The updated audit screenshot uses a tall 390px viewport to keep the fixed navigation below the form.
- Both batch-upload tests passed. Repeating document refusals on a previously used account hit the expected rejection throttle. With a fresh synthetic paid account all 16 browser and API gate checks passed. Downloaded motor and health documents were byte-identical to their source PDFs. A different signed-in user received 404 for both.
- With the optimized site disconnected, dashboard navigation showed one synthetic phone link. Public pricing showed none. Visiting sign-in removed the card and the next wallet visit showed no phone link. The local server logged a listener-count warning during testing. Check this under representative traffic before launch.

## Additional verification after the mobile review

| Check | Local result |
|---|---|
| Admin plan integration | At 320px, both /pricing and /en/pricing displayed all seven local plan rows for an admin with zero page overflow. The three policyholder links targeted ph-free, ph-plus and ph-pro. The Free editor opened from each language. An anonymous browser and a policyholder each had zero admin links or management panels in both languages. |
| Replacement and history | A metered Free read on a removed policy blocked a second read without writing a marker. A manual replacement took the released place. A failed-only history and a possible prior paid period remained eligible. |
| Batch capacity | Free received 403. With nine Plus records, two simultaneous final saves returned 200 and 403. The wallet held exactly ten. |
| Sign-in | A Chromium virtual authenticator completed enrollment, step-up and passwordless sign-in with fresh cookies on an optimized build. With passkeys disabled, the option was absent. Password access worked with local storage refused. |
| Browser regression | All 10 tests passed across restricted storage, shell layout and batch upload. The mixed batch test checks that one unresolved item remains visible. The keyboard file picker opened on Enter. |
| Comparison | At 320px in Greek and English, two and three contracts rendered without modal overflow or selected axe findings. Reset and Escape worked. Focus returned to the Greek launcher. The English desktop dialog also fit at 1366px. |
| Structure | After fixing headings, hidden navigation, landmark nesting and roles, 93 route states at two widths passed seven additional axe rules. These covered main placement and count, page heading, heading order, landmark uniqueness, content regions and allowed roles. |
| Server diagnostics | The local listener warning traced to response piping through the framework proxy and compression. The trace alone cannot establish a leak. Repeat under representative traffic. |

## Cross-browser and purchase review

- Firefox and WebKit each completed the same 93 route states at 320px and 1366px under Greek and English preferences. All 744 final captures passed the selected axe rules, HTTP, page error and width checks. These are browser engines on a computer. Physical devices remain a separate check. See [inventory and rerun details](docs/evidence/policyholder-2026-12-17/README.md#additional-engine-checks).
- WebKit rendered the Greek morning marker differently from the server. Athens 24-hour timestamps fixed the reminders mismatch. Both engines flagged neutral wallet text at 3.88 to 1 and a partially covered target when landing on Dates. Corrected both and retested the affected states in Chromium as well.
- The checkout-return project passed four tests including setup. A synthetic past checkout, fresh plan, webhook and return were exercised against PostgreSQL with the Stripe client replaced locally. One subscription won concurrent delivery. Reopening its superseded return left the newer subscription active. A token purchase delivered 50 credits once. A one-off report stayed available only for its owner. No genuine Stripe signature, charge or settlement was tested. The initial local runner omitted dynamic module resolution. Running with the full TypeScript loader resolved the resulting notification configuration warnings.
- At 320px, Chrome in English and WebKit in Greek rejected an invalid address and a self-invitation. Aborting submission restored editing with the recipient and selected permissions intact. A synthetic Free owner saw an existing access grant without invitation controls, opened the recipient confirmation and cancelled. Access stayed active. Retry after a failed revocation and eventual removal were tested with mocked actions.

## Recovery, invitation and reminder retest

- Used a locally issued reset link in a second browser, signed in with the changed password and confirmed the consumed token could not be reused in a third context. Local email dispatch was disabled. The code dialog used simulated responses. All 12 sign-in and recovery checks passed across Chrome, Firefox and WebKit after correcting focus return in WebKit.
- A different signed-in account could not redeem an advisor invitation. The intended recipient signed in, reached the advisor page and reopened the link without creating a second relationship.
- Before the family change, repeating an invitation produced two active links. Afterward there was one. Cancellation stopped redemption. A new invitation gave access to the shared policy and kept the private one hidden. Ending access removed the shared policy from the member's wallet even after revisiting the accepted link.
- In Chrome, both reminder tabs survived reload at 320px. One read and then all reads persisted in PostgreSQL. The synthetic email row remained untouched. Three component tests covered rejected writes and offline rollback. The original delivery URL in the broad matrix had rendered the inbox. The dedicated retest checked the pressed state and persisted records.
- Rechecked five states including both reminder views, family, sign-in and reset at 320px and 1366px in Chrome, Firefox and WebKit. All 30 captures returned 200 with no recorded errors, horizontal overflow or selected axe findings.

## First-upload recovery retest

- A fresh synthetic Free user entered onboarding at the first upload, chose a motor PDF and consented to analysis. Chrome showed the completed action. The local database contained one active policy and one consumed allowance. The mock confirms the flow only. Automatic approval review prevented a credential-bearing request to the Gemini model catalog. No document was sent to Gemini.

- Forced the local mock extraction service to fail on a synthetic motor PDF. The database showed the attempt claimed and zero stored policies. Chrome at 320px offered manual entry, opened the policy number field and omitted a second upload. In Greek, interrupting a status request showed a status check that recovered the result. The test fault was removed before the final build.
- Onboarding in Greek at 320px and English at 1366px offered the picker with an available attempt. A synthetic spent marker removed the picker and the manual link opened the form. Both states passed the selected axe checks. Component tests covered a replacement file, a lost response, retained and discarded records, timeout and session expiry.
- All 24 responsive checks passed in Chrome, Firefox and WebKit across six widths from 320 to 1440px. Additional Chrome captures of pricing in both languages, upgrade, help and both policy entry routes returned 200 without overflow or recorded errors at 320, 390 and 1366px. The two outer widths passed the selected axe checks.

## Final review of prices, dates and renewal evidence

- Chrome showed an unknown total with two unpriced policies. Adding £312.41 and £120.25 from different insurers under the same policy number gave £432.66 and two entries. A £500.62 correction replaced a stale €600 figure across the dashboard, wallet and detail. Checked Greek and English at 320px and 1366px. The phone actions stayed in one row.
- Two synthetic private PDFs and separately seeded extracted facts produced a £88.17 increase, a deductible change from £150 to £250 and loss of glass cover. Both authenticated links returned the exact source bytes in both languages and sizes, eight downloads altogether. This tests the comparison and its evidence links independently of OCR. See the [before and after views](POLICYHOLDER_UX_AUDIT.md#price-coverage-dates-and-renewal-evidence).
- A term ending today remained visible through its last day. A policy starting in five days previously added €39.57 to current totals. The wallet now retains the individual price and the dashboard excludes it. The 12 wallet, detail and dashboard captures showed the future status without overflow or selected axe findings. On eight further visits to Protection and Actions the link returned to the saved policy list. These checks used both languages at 320px and 1366px. Unit tests cover the Athens midnight handover.
- All 33 responsive shell and mobile review checks passed across Chromium, WebKit and Firefox. Automated scans cover sampled states only.

## Coverage and agent verification

Chrome at 320px and 1366px in both languages showed a £72,500.43 per-claim amount, 12.5% of repair cost, a £301.42 floor and a £1,100.77 cap in the expanded wallet and detail. An explicit USD amount retained its currency. Flood was excluded and the optional personal items benefit was marked as declined. Each appeared once in the detail breakdown. These eight views had no selected axe violations or page overflow. English source names and the original percentage basis were preserved in the Greek interface. [View the evidence](POLICYHOLDER_UX_AUDIT.md#coverage-terms-and-agent-corrections).

At desktop size, two health schedules with EUR premiums and GBP and USD limits received no higher-limit marker. Two sterling limits did. An unknown second denomination suppressed ranking. In separate English and Greek runs at 320px, a synthetic agent with a preconfigured management grant changed the insured value from £25,000.83 to £26,666.58. The database and a separate owner's browser agreed after reload. The £29,900.46 market value stayed unchanged. The Greek editor had a named numeric input and no selected axe findings. The test did not cover issuing a grant from scratch.

## Check-up scheduling and delivery

The pilot editor saved 18 January 2027 for a policy ending 4 January and lost its checked state on reload. With the fix, Chrome at 320px rejected 18 January, accepted 4 January, restored the selected date after reload and cleared it on request in both languages. Health consent stayed unchecked on return. The standard view in an optimized local build passed the same date, reload and cancellation checks in English and Greek across Chrome, Firefox and WebKit. All eight date-picker samples had zero selected axe findings and no document-width overflow.

Two fresh owner accounts scheduled check-up reminders through the standard UI. The test disabled external transports and ran the local scheduler with an injected date. Each account produced zero deliveries before the reminder day, one in-app delivery on that day and no duplicate on repeat. Both inbox links opened the benefits section and marked the event read in PostgreSQL. Default previews contained no insurer, policy number or check-up wording. Existing messages and custom templates were not rewritten. Testing did not establish external delivery. [Screenshots](POLICYHOLDER_UX_AUDIT.md#benefit-reminders).

## Calendar and benefit verification

At 17:10 local time, Chrome produced three files with a past 09:00 event. The corrected picker suggested 17:20, rejected 09:00 and exported 18:30. Chrome, Firefox and WebKit at 320px each downloaded a benefit, renewal and expiry in English and Greek. The independent ical.js parser read 18 events. Each used the chosen time and private classification with an alarm at event start. The renewal description showed 30 December and the expiry showed 4 January. None included the synthetic insurer or policy number. All six expanded views passed the sampled axe and width checks after fixing the chip contrast. Native calendar import, alert delivery and sharing behavior remain unverified.

Chrome also compared the wallet card and open policy detail in both languages at 320px for four synthetic check-up claims. With a verified citation the interfaces agreed on inclusion and non-inclusion. Without one both asked for confirmation regardless of the flag. Unit tests cover missing and malformed values. The launch recommendation below remains unchanged.

## Wallet actions and advisor handoff

- Chrome at 320px exercised Free, Plus and Family in English and Greek. All six document links opened an expanded section with focus. The Family offer opened and closed for Free and Plus. Family exposed the run control. No analysis jobs were created during these navigation checks. Six expanded review scans returned no selected axe violations.
- With Family access the card and detail both withheld manual analysis for an invoice, a form and an advisor renewal offer. A terms booklet, an older unclassified document and the owner's renewal notice kept the action. This checked document selection using synthetic metadata, not provider output.
- At 1366px Chrome, Firefox and WebKit in both languages passed action-menu keyboard checks, including wrapping, Home, End, Escape, opening the offer and returning to the row. Each menu appeared eight pixels from the trigger with no selected axe violations. WebKit's Greek section initially appeared below the viewport. A repeat measurement after navigation settled confirmed focus at 64px below the viewport top in both languages.
- Two synthetic policyholder and advisor pairs exercised the question dialog at 320px in Chrome. Both languages passed the sampled axe checks. Cancel and revoking the grant during confirmation each produced zero conversations and zero follow-ups. A fresh confirmation with valid access created one conversation with one localized event and one follow-up per pair. Both participants could read the question. The read-only advisor saw no send, hide or analysis buttons. No external recipient or real provider was used.
- The advisor workflow now states who receives the question before sending. The commercial release hold still applies. In a third browser test two advisors could see the same synthetic policy. Removing the displayed recipient's access while the confirmation was open yielded no writes. After refresh the new eligible advisor appeared by name. Cancel created nothing. Restoring the first grant and explicitly confirming a fresh request produced exactly one thread with the intended relationship and one follow-up. The same flow passed again with a classified finding meeting the document evidence threshold.
- Two tabs previously created two threads and two follow-ups. With overlapping confirmations at 320px in Chromium in English and WebKit in Greek, each pair produced one thread, one initial message, one linked follow-up and one notification per intended event and channel. Both tabs reopened the saved question after reload. The sampled axe checks returned no violations. See [English](docs/evidence/policyholder-2026-12-17/conversation-en.png) and [Greek](docs/evidence/policyholder-2026-12-17/conversation-el.png).
- Delaying the follow-up write beyond the transaction timeout left zero conversations, follow-ups or notifications. The app displayed an unconfirmed outcome. Retrying once saved one linked pair.
- Downgrading the evidence while confirmation was open produced a refresh prompt and zero writes to all three tables. After reload the finding appeared in a separate group without an advisor action. A separate unclassified fixture displayed only the review count and passed the sampled axe checks. See [before](docs/evidence/policyholder-2026-12-17/finding-review-before.png) and [after](docs/evidence/policyholder-2026-12-17/finding-review-after.png). The examples use synthetic text to exercise state changes.

### Offline launch after browser restart

Chrome with a temporary persistent profile opened the manifest start URL at 320px with a Los Angeles timezone. The [previous launch](docs/evidence/policyholder-2026-12-17/launch-before.png) showed no number while the cached card held one. The expiry of 14 July 2027 appeared as 13 July. After the fix, the online and offline cards both showed 14 July. The [Greek](docs/evidence/policyholder-2026-12-17/launch-el.png) and [English](docs/evidence/policyholder-2026-12-17/launch-en.png) views had no selected axe violations or width overflow. Switching languages by keyboard worked without network access. Reconnection returned to the online wallet. An anonymous launch reached sign-in and an agent reached the advisor dashboard.

A second persistent profile saved a synthetic contact and closed. After shutting down the local site and database, a new Chrome process reused that profile. A direct server request failed as expected. The launch URL and English recovery link each showed one telephone link. The public homepage, pricing and sign-in showed none. A subsequent wallet navigation after sign-in navigation showed no saved number. No call was placed. Chrome reported no installability errors. This verifies a cold browser launch using the manifest URL. Physical installation, OS icon launch and device safe areas remain unverified.

### Open assistance cards and sign-out

A browser test reproduced a phone link persisting after the cached card was cleared. A separate online card and a script-free offline window now each remove that link after a clear. Repeating the test with the Chrome service worker stopped and restarted initially failed for the script-free window. The revised fallback address survived this retest. Metadata-only messages refresh the interactive view. The worker keeps a single saved card and a generic offline page.

On the optimized build an isolated account changed its synthetic contact from a number ending in 0136 to one ending in 0198. Refreshing the wallet updated the other tab without reloading it. The [English](docs/evidence/policyholder-2026-12-17/saved-card-en.png) and [Greek](docs/evidence/policyholder-2026-12-17/saved-card-el.png) views had no selected axe violations or overflow at 320px. Signing out through the menu cleared storage and removed the number from the open tab. Following the wallet link then reached sign-in. Separately, a full-page wallet link opened the saved contact without a connection, switched to English, and returned to the online wallet when reconnected. These checks cover one local browser profile. A disconnected device cannot receive a remote sign-out.

### Cross-browser offline recovery

WebKit and Firefox both loaded the optimized wallet with the synthetic account. Browser offline emulation alone was inconsistent. A disposable loopback proxy then dropped connections, including requests made by the worker. In each engine the fallback displayed the saved telephone link, switched from Greek to English without scripts, and returned to the online wallet when the connection was restored. A second pass cleared the open fallback and cache from another tab while disconnected. Neither test placed a call. Monitoring requests failed during the intentional outage and the local server lacked Vercel's hosted analytics endpoints. These runs verified recovery, not analytics delivery.

The new [offline recovery regression test](tests/offline-recovery.spec.ts) passed on Chrome, WebKit and Firefox. It serves the repository worker and a synthetic contact on an isolated origin. It checks the manifest launch destination, the expiry with a Los Angeles clock, a 320px layout, language selection, privacy on the public pricing path, cross-tab clearing and reconnection. This test exercises the worker without account setup or a live API. The separate optimized-site runs above cover integration with the wallet.

## Launch decision

**Ready for a supervised demonstration with test data. Hold commercial release.** I would show a broker the corrected facts, source document and advisor follow-up. I would not yet make a public promise about checkout, analysis quality or device accessibility.

1. Reconcile hosted plan rows and actual checkout amounts with the requested €2.99 and €7.99 monthly prices. Local defaults and the isolated catalog used these values. The previous commercial snapshot listed €4.99 and €8.99. Existing annual prices remain €39 and €79. Twelve Plus payments are €35.88. The UI discloses the difference. Confirm whether €39 should remain before publishing.
2. Review ambiguous legacy Free accounts with missing usage links or past paid periods. The read-only check covers attributable historical use. No historical records were backfilled. The new claim is taken immediately before provider work, so a failed provider attempt may consume it. A safe support recovery policy is still needed.
3. Validate real Greek and English document quality, recovery after provider failures, actual checkout, webhook settlement and notification delivery with approved external test services. Use real-device passkeys, invite and reset links, installed PWA offline recovery, VoiceOver and TalkBack before broad release.
4. Review historical motor policies edited through the former agent sum-insured field against their source schedules. Do not copy market values into insured sums automatically.
5. Existing notification history can retain the language used when an event was sent. Authored content keeps its original wording. A native-language editorial pass, further installed-browser coverage and exhaustive testing of every nested action, deletion and permission combination are outstanding. The local pass left production data unchanged.

## Engineering checks

The optimized Next.js production build, TypeScript, ESLint and Git whitespace checks passed. Vitest finished with **8,808 tests passing in 787 files**. The private-material suite passed five additional checks. The changed-string, UTF-8, encoding, API authentication, migration, plan, gap catalog, reference data and private-material audits passed locally. The suite includes verification replay, portfolio output, offline rendering, cache clearing and renewal regression tests. Browser tests exercised the development server and local database, with a separate offline check against the optimized build. The original local pass preceded the production release described above.
