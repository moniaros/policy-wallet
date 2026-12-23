# Prevention follow-up · 23 December 2026

Integrated NEW-UI at 7d89efc6. Candidate only. [Authoritative ledger](../product-completion-ledger.json).
The 47 historical G01 rows do not verify this change. No clean release rounds recorded.

## Integrated retest · tree-0b2a06ad728af8be44d9

- Resolved the two integration conflicts in the status summary and Greek inventory counts. Preserved the commercial release and all three new prevention strings.
- Reproduced four failed assertions on the prior implementation. A located network-only replacement for a matching insured now retains the original cited frequency and its usage period. Missing or conflicting identities require clarification; an uncited composite term cannot take its citation from another document's array position. Both languages link directly to the expanded policy documents.
- Real local PostgreSQL, synthetic extraction replay and a storage stub: attachments 01 and 02 in both orders retained only the network with an identity warning. Removing the amendment invalidated the composition. With the explicit additional line 'Named insured: Synthetic Person 01' on **both** separate control PDFs, both orders retained the base frequency, contact and 60-day conditions with the new network and distinct sources. No model evaluation or production data.
- **Open acceptance mismatch:** the unmodified PDFs name a policyholder only. The original matrix expects inherited terms. Do not equate that role with the insured or silently count the controls as passes on the originals. Verify the supported reanalysis route and obtain agreed test evidence before release.
- Node 24, 112 route policies, lint, UTF-8, i18n, type check, 89 migrations and optimized build passed. Local canonical plan seed; Sentry configuration retained with external networking blocked, local Inter font cache. 481 focused checks in 32 suites passed. Supplementary isolated database probes passed for attachments, document decisions, saving, role withdrawal, annual and ordinary delivery, retry after outage, cancellation and expiry. No hosted provider or storage certification.
- Browser tests on a local production build with automatic retries off: hub and assistant 21/21 including setup in Chromium and WebKit. Free / Plus / Family, signed-out return to the saved step, usage, policy removal and family downgrade covered. The signup fixture marks the synthetic account verified in the database; it does not test inbox verification.

- With personalization enabled, 13/13 passed including setup, both browsers and four viewport widths. A separate local identity probe passed 3/3 including setup: each browser displayed the clarification and opened the expanded Documents section for the right policy in Greek and English at 320px. These three reports include three setup runs. Zero retries, skips or flaky outcomes.
- The release ledger is stale; retain historical results on their original fingerprint. Reopen locally before the next proof cycle. Hosted preview journeys, full delivery matrix and independent replay remain outstanding.

## Earlier baseline and outstanding scope

| Area | Observed in isolated checks | Outstanding |
| --- | --- | --- |
| A1 | Before: questionnaire-q led instead of the due condition in EL and EN. Now plan, agenda and home lead with the same /wellness fragment. See tests/unit/todo-list.test.ts and policyholder-prevention-plan.test.ts. | Persisted mixed wallet, partial load and tier matrix. |
| A2 | Kit PDFs 01–08 passed validateDocumentWithLocalText, 09 held without AI consent, 10 rejected. Synthetic DB adapter, no model or storage. tests/unit/ingestion/document-gate.test.ts replays a proposed affirmative flag against two PDFs. prevention-personalization.test.ts checks network replacement and source identity. | Authenticated upload, stored citations, removed document and amendment routing through production-equivalent intake. In particular the gate maps insurance_endorsement to other; verify its downstream selection before release. |
| A3–4 | Check-up completion records actual self-reported use; other benefit steps do not. tests/prevention-hub.spec.ts updated for Greek action text. | Real browser, reload, consent, keyboard, layout and recovery evidence. |
| A5 | Before: superseded December row created an event in January. Unit tests cover suppression before creation and on retry, plus ordinary reminders. | Real concurrent claims, route, local delivery receipts and authenticated returns for both engines. |
| A6 | Owner and advisor boundary checks in wellness-prevention-actions.test.ts use mocks. | Full role and revocation matrix, isolated advisor inbox. |
| A7 | scripts/prevention-pilot.ts is offline only. First choice per owner, day 0–30 inclusive, withdrawals excluded, immature windows separate. Synthetic test: 1/3 completed, 1 unknown, 1 reported incomplete; 1 withdrawn, 1 immature. This is not a user result. | Comparable baseline UI evidence, purpose approval and data minimization before any real measurement. |

## Supplemental probes (outside the release rounds)

On the first PR revision, real PostgreSQL was created locally from the Prisma schema (not migration replay).
The scheduled GET route, delivery dispatcher and email adapter wrote to a loopback HTTP inbox with
two concurrent workers and a third replay. Greek and English each recorded exactly one in-app
row and one captured email for each of the two event types. A superseded annual row was cleared.
Originally the annual link went to /wellness#benefit; the ordinary link exposed the action fragment.
New deliveries now use an opaque occurrence reference in the sign-in callback query. Older links
retain the previous behavior. The resolver checks a sent delivery for the signed-in user and
revalidates their choice. On a freshly migrated database, the Greek scan and English 503 recovery
both resolved the captured links to the expected item and policy. Another identity and completed
choices resolved neither. See tests/unit/prevention-return.test.ts. Still verify the actual sign-in
callback, mounted hub and fallback in both browsers before release.
Four synthetic PDFs (01, 03, 05, 06) went through the gate, provider-response replay,
citation location, local DB writes and hub reload. The explicit benefit and duty survived,
the exclusion and ambiguous date stayed suppressed, and a second owner saw no actions.
Removing 05's document removed its duty. No hosted storage, model quality or sign-in was exercised.
Isolated component renders in Chromium had no page overflow at 320/390/430/1280px in EL and EN.
These are partial probes. Re-run the complete journeys after the final copy update.

A subsequent local 503 probe exposed that both events had only a single attempt. The candidate
uses standard bounded retries, a ten-minute conditional channel lease, a fresh preference check and
the existing quiet-hours clock. With two simultaneous retry sweeps, the two failed emails arrived
once each. Completing the ordinary step and disabling annual email before retry yielded zero sends.
Quiet-hour deferrals were captured once each after the window. A crash after provider acceptance
but before recording success still requires transport idempotency; no exactly-once transport claim.
Fresh database probes exercised Free/Plus/Family, former member and advisor revocation.
Chromium and WebKit rendered the hub markup in both languages and four sizes; these isolated
renders had no server action bindings or authenticated navigation. No full round is claimed.

## Resume in an isolated checkout

Use Node 24, locked dependencies, local Supabase Auth/Postgres, local mail and test identities.
Run node scripts/verify-prevention-ledger.mjs --revision and the read-only check, then --reopen on stale evidence.
Keep historical evidence attached to its original revision. Use the external PW-Prevention kit at checkout root.
Run node PW-Prevention/gate.mjs start after all code/test changes, then follow RUNBOOK.md in order.
Require the full auth, lint, i18n, UTF-8, strict typing, migration, unit, build and private material checks.
Run optimized Chromium and WebKit journeys with zero retries and fresh replay before release.
Use node PW-Prevention/gate.mjs verify. A source change resets all three rounds.

Founder: with a synthetic owner, add the documented home duty and a questionnaire. Follow the first home action,
inspect its wording, complete it, reload and verify the questionnaire remains. Check the annual usage record
separately. Advisor: grant one policy, preview the selected question, inspect the isolated recipient inbox,
revoke access and retest. Never include a private health log in the question.

B2C and advisor pilots remain unverified. Sponsored distribution requires organization isolation, membership
withdrawal, approved content, support ownership and protected aggregates with small-cohort suppression.
No schema or flag changes. Roll back via revert of this change; turning the hub off alone does not revert
shared check-up and annual scan logic.
