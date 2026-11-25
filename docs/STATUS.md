# Status

## Current phase
**Database work is on hold by the owner's decision (25 November 2026); product work continues on a local stack.** Production's database has been unreachable since 24 November 14:53 UTC (`/api/health` 503; neither Supabase project resolves in DNS). Nothing has been deployed since: PW-ASSET-01 Stage 1 (#419) and the journeys/costs work (#421) are merged into NEW-UI and wait for a database to deploy against. GitHub Actions jobs are not starting at all (each run ends in ~2s with no runner) — most likely the account's Actions minutes or spending limit.

## Done
- **Policyholder journeys and platform costs reviewed** ([journeys](audits/policyholder-journeys-2026-11-25.md), [costs](audits/platform-costs-2026-11-25.md)) and fixed in #421. Launch-gating, now fixed: account takeover of an agent-created account by signing up first (A1); questionnaire link, signed-in password reset and passkey loop (A8–A10); password reset past the first 50 accounts (A11); an agent writing into a wallet nobody accepted (A12); the paywalled «Ανάλυση κάλυψης» and «not yet» forever (A4, A5); all-clear over an empty wallet (A6); the empty state's AI and «EU servers» claims (A7); «0,00 €» for an unread premium (A17); export without extracted data or documents (A14); win-back mail after a deletion request (A15); Brevo without consent (A16); stale-language uploads (A20); orphaned PDFs on delete (A13); upgrade doors that cannot take money or do not unlock (A2, A3).
- **Account takeover closed (security review, same day).** An independent review of the access fixes found three critical routes still open — a direct Supabase signup, a self-minted invite token, an advisor re-pointing a placeholder's address — plus a squatter accepting an advisor. A session now reaches only a *claimed* row (terms accepted on one of the app's own paths, on proof of the inbox); `/auth/claim` completes the rest. All reproductions are regressions. [Review and resolution](audits/access-changes-security-review-2026-11-25.md).
- **Round 2 (#422, same day).** The emailed-code reset follows the link reset's rules (a squatter loses every session); signup gives one answer for any known address (no "this person is an advisor's client" tell); public auth actions validate input; invite tokens never reach Sentry. An expired session during an upload or onboarding says so and returns after sign-in. Family members' home agrees with their wallet. Onboarding queues its first reading and polls; a queued run no executor started is reaped after 30 minutes. A «+» on the phone bar adds a policy. AI pipeline: gap prose only for gaps the rules decided (no call when none fire), gap/clarity prompts carry only the detected branch (and no personal identifiers), English translation only for owners who read English, extraction prompt ordered for caching, a thinking-level knob that changes nothing until set. The proxy skips media, fonts and the Sentry tunnel; a dead SSE route is gone.
- **AI spend is bounded.** Every extraction sits under a reservation and a durable cap (free/Plus basic extraction, deep extraction count, bulk quick parse, agent scans tied to the plan), a spend breaker, capped pipeline output, failed responses metered, failures not re-bought. Score refresh only for wallets in use; session replays off by default.
- **Upload-first onboarding**, formal register throughout onboarding, the auth pages and the welcome email (the register guard now also catches singular verb forms), no «Καλώς ήρθατε, walk-17955» greeting, a signed-in 404, one name for the actions page («Ενέργειες»).
- AI-processing consent version bumped to `2026-11`: the consent text now names the provider and the transfer outside the EU. The gate checks only that a version exists, so no one is re-prompted.
- Earlier: PW-ASSET-01 Stage 1 (#419), founder skills (#413), `scripts/local-stack.sh`.

## In progress
- Nothing building. Waiting on the owner's eval to switch the gap step to flash-lite and set thinking levels (both knobs exist, defaults unchanged). Follow-ups (not launch-gating): empty-home focus, AttentionList caption basis, recommendation notification types, C2 one uploader, B10 Batch API, an English "shown in Greek" note on dashboard recommendations.

## Blocked
- **Both Supabase projects** (production `cquudefwfwrmvpftuhyl`, dev `lzqvtvjggylcujenlelh`): restore is withheld from agents; owner action in the dashboard. Blocks every deploy, the H-012 profile, PW-ASSET-01 Stage 2, and CI's `verify:gap-catalogue`.
- **GitHub Actions not running** — check Settings → Billing → Actions minutes/spending limit.
- Second Vercel project `agentrises-projects/policy-wallet` fails every commit on `maxDuration: 336` under the same status name as the real one; delete or disconnect it.
- Consumer checkout stays restricted pending statutory online withdrawal.

## Top risks ranked
1. If the production project was removed rather than paused, plan rows, the gap catalogue and migration history must be rebuilt (all data is the owner's test data).
2. #421 changed sign-up, invitation, password reset and how a session finds its account, verified on unit tests and an in-memory harness only — never against a real Supabase Auth. Accounts with no recorded terms (made before terms were recorded) now land on /auth/claim and need the emailed link once. Before the next deploy: walk sign-up, Google sign-in, invite and reset on the preview, and query production for placeholders squatted before the fix. The structural fix (`User.authUserId`) needs a migration.
3. The spend caps are first estimates: 10 basic extractions a day, 10/30/40 a month for free/Plus/Pro (`lib/ai-spend/caps.ts`), and a daily breaker at `AI_DAILY_SPEND_CEILING_EUR` (default 30) that sheds lower tiers first. The owner has not set the ceiling in Vercel.
4. Earlier AI consents were recorded against text that did not name the non-EU transfer; whether they must be re-collected is an owner/counsel call (A19 too).
5. Previews are reported to reach the production database (PREVIEW-USES-STAGING-SUPABASE); unverified.

## Next 3 actions
1. Owner: restore production Supabase, confirm `/api/health` healthy, re-enable Actions minutes, then run `Deploy to Vercel` from NEW-UI — and walk sign-up → upload → wallet on the preview first.
2. Owner decisions listed in #421 (pricing buttons for anonymous visitors, «Δημοφιλές» badge, email verification enforcement, spend ceiling, consent re-collection, top-up pricing).
3. Restore dev so CI goes green; then the H-012 profile and PW-ASSET-01 Stage 2.
