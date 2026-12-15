# Status

## Current phase
Production and development databases were restored on the Free plan. The wallet changes are live on NEW-UI at 836ec75c. The marketing redesign is prepared for release via CI. Paid checkout and notification delivery still need end-to-end verification.

## Done
- Dec 15 (marketing) — Restored the original homepage film with interactive examples. Role selection now updates the page, pricing and signup. Greek and English FAQs feed JSON-LD and llms.txt. No database changes.
- Dec 15 (production) — Restored Supabase connectivity and deployed the wallet and error-handling changes recorded below.
- Dec 14 (wallet review, local) — Added owner-only coverage search, same-item comparisons, prior-term premium checks, benefit and date reminders. No database changes. Live sign-in and notification delivery remain unverified while the projects are paused.
- Dec 14 (local, undeployed) — POLICYWALLET-22/23 share the ongoing pooler outage (health still 503). Contact and consent now return 503 for this failure and report one sanitized incident. POLICYWALLET-24/25 share an injected listener stack, filtered in browser reporting only.
- **Policyholder journeys and platform costs reviewed** ([journeys](audits/policyholder-journeys-2026-11-25.md), [costs](audits/platform-costs-2026-11-25.md)) and fixed in #421. Launch-gating, now fixed: account takeover of an agent-created account by signing up first (A1); questionnaire link, signed-in password reset and passkey loop (A8–A10); password reset past the first 50 accounts (A11); an agent writing into a wallet nobody accepted (A12); the paywalled «Ανάλυση κάλυψης» and «not yet» forever (A4, A5); all-clear over an empty wallet (A6); the empty state's AI and «EU servers» claims (A7); «0,00 €» for an unread premium (A17); export without extracted data or documents (A14); win-back mail after a deletion request (A15); Brevo without consent (A16); stale-language uploads (A20); orphaned PDFs on delete (A13); upgrade doors that cannot take money or do not unlock (A2, A3).
- **Account takeover closed (security review, same day).** An independent review of the access fixes found three critical routes still open — a direct Supabase signup, a self-minted invite token, an advisor re-pointing a placeholder's address — plus a squatter accepting an advisor. A session now reaches only a *claimed* row (terms accepted on one of the app's own paths, on proof of the inbox); `/auth/claim` completes the rest. All reproductions are regressions. [Review and resolution](audits/access-changes-security-review-2026-11-25.md).
- **Round 2 (#422, same day).** The emailed-code reset follows the link reset's rules (a squatter loses every session); signup gives one answer for any known address (no "this person is an advisor's client" tell); public auth actions validate input; invite tokens never reach Sentry. An expired session during an upload or onboarding says so and returns after sign-in. Family members' home agrees with their wallet. Onboarding queues its first reading and polls (a run no executor ever starts stays queued until a fix can tell it from a queue backlog — the 30-minute reaper was reverted after review). A «+» on the phone bar adds a policy. AI pipeline: gap prose only for gaps the rules decided (no call when none fire), gap/clarity prompts carry only the detected branch (and no personal identifiers), English translation only for owners who read English, extraction prompt ordered for caching, a thinking-level knob that changes nothing until set. The proxy skips media, fonts and the Sentry tunnel; a dead SSE route is gone. A second independent review (no critical; two high) was fixed before merge: the reset code can no longer be guessed (per-address cap in the database), one answer for every address, no identity-less accounts after a failed reset, and a verify link certifies only its own session. [Round-2 review](audits/round2-security-review-2026-11-25.md).
- **AI spend is bounded.** Every extraction sits under a reservation and a durable cap (free/Plus basic extraction, deep extraction count, bulk quick parse, agent scans tied to the plan), a spend breaker, capped pipeline output, failed responses metered, failures not re-bought. Score refresh only for wallets in use; session replays off by default.
- **Upload-first onboarding**, formal register throughout onboarding, the auth pages and the welcome email (the register guard now also catches singular verb forms), no «Καλώς ήρθατε, walk-17955» greeting, a signed-in 404, one name for the actions page («Ενέργειες»).
- AI-processing consent version bumped to `2026-11`: the consent text now names the provider and the transfer outside the EU. The gate checks only that a version exists, so no one is re-prompted.
- Earlier: PW-ASSET-01 Stage 1 (#419), founder skills (#413), `scripts/local-stack.sh`.

## In progress
- Marketing changes follow the NEW-UI release workflow. Waiting on the owner's eval to switch the gap step to flash-lite and set thinking levels (both knobs exist, defaults unchanged). Follow-ups (not launch-gating): empty-home focus, AttentionList caption basis, recommendation notification types, C2 one uploader, B10 Batch API, an English "shown in Greek" note on dashboard recommendations.

## Blocked
- The marketing preview runs without database credentials. Server-side consent logging and live signup still need a connected preview.
- Second Vercel project `agentrises-projects/policy-wallet` fails every commit on `maxDuration: 336` under the same status name as the real one; delete or disconnect it.
- Consumer checkout stays restricted pending statutory online withdrawal.

## Top risks ranked
1. The marketing redesign has been tested locally. Live signup, consent persistence and paid checkout need verification before release.
2. #421 changed sign-up, invitation, password reset and how a session finds its account, verified on unit tests and an in-memory harness only — never against a real Supabase Auth. Accounts with no recorded terms (made before terms were recorded) now land on /auth/claim and need the emailed link once. Before the next deploy: walk sign-up, Google sign-in, invite and reset on the preview, and query production for placeholders squatted before the fix. The structural fix (`User.authUserId`) needs a migration.
3. The spend caps are first estimates: 10 basic extractions a day, 10/30/40 a month for free/Plus/Pro (`lib/ai-spend/caps.ts`), and a daily breaker at `AI_DAILY_SPEND_CEILING_EUR` (default 30) that sheds lower tiers first. The owner has not set the ceiling in Vercel.
4. Earlier AI consents were recorded against text that did not name the non-EU transfer; whether they must be re-collected is an owner/counsel call (A19 too).
5. Previews are reported to reach the production database (PREVIEW-USES-STAGING-SUPABASE); unverified.

## Next 3 actions
1. Verify both signup roles, consent logging and signup through to the wallet on a connected preview.
2. Owner decisions listed in #421 and #422 (incl. whether family members should see each other's health policies by default — review M-4) (pricing buttons for anonymous visitors, «Δημοφιλές» badge, email verification enforcement, spend ceiling, consent re-collection, top-up pricing).
3. Resume the H-012 profile and PW-ASSET-01 Stage 2.
