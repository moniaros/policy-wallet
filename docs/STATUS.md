# Status

## Current phase
**Production's database is unreachable (24 November 2026, 14:53 UTC).** `https://www.policywallet.gr/api/health` answers 503 — `tenant/user postgres.cquudefwfwrmvpftuhyl not found` — and neither Supabase project's hostname (production `cquudefwfwrmvpftuhyl`, dev `lzqvtvjggylcujenlelh`) exists in public DNS any more. Public pages still serve from cache; sign-in, the wallet and the dashboard cannot work. PW-ASSET-01 Stage 1 is **merged (PR #419, `5ceaca4`) and not deployed**: the production build's schema gate could not reach the database and stopped before promoting, so the live site is still the build it was serving before (deployment `dpl_GVwyvc8HaB4mpXQqMbPfE3DKD8rt`).

## Done
- **Policyholder home and wallet (PW-ASSET-01 Stage 1).** A car with three policies is one row: «Toyota Yaris · Σε ισχύ έως 22/06/2027 · 2 από 3 ασφαλιστήρια». Derived at render time, nothing stored; flag `wallet.assets` (default on) turns it off at `/admin/automation/flags`. A row is never greener than the policies inside it; status doors (`/wallet?status=…`) still list policies. Two adversarial reviews: the first sent it back (critical 1), the second found critical 0 and one major, since fixed. [Result](series/PW-ASSET-01/RESULT.md) · [review 1](series/PW-ASSET-01/REVIEW.md) · [review 2](series/PW-ASSET-01/REVIEW-2.md).
- Fixed in passing, both older than the series: at ≤430px a policy card with a long insurer name let «ΑΠΑΙΤΕΙΤΑΙ ΕΝΕΡΓΕΙΑ» push the wallet 12px sideways; and the wallet total added a silent 0 for a policy whose premium was never read (the upload path stores 0) — it now counts that policy as left out.
- `scripts/local-stack.sh` builds a throwaway Postgres + Supabase Auth stack from the repo's migrations, for sessions with no route to dev.
- Developer tooling only (PR #413, 24 November): eleven `/founder-*` Claude Code skills vendored under `.claude/skills/`.
- Earlier (6 November): expanded glossary, claim and renewal examples, bilingual pricing — all verified in production. [Release evidence](audits/glossary-expansion-2026-11-06.md).

## In progress
- **Deploying `5ceaca4`.** Run 280 of `Deploy to Vercel` failed in `scripts/release-prevention-schema.ts` (the production schema check), by design, with the database error above. Nothing was promoted. Once the production Supabase project answers again, re-run that workflow from NEW-UI (Actions → Deploy to Vercel → Run workflow).
- PW-ASSET-01 Stage 2 (asset tables, prompts «is this the same car?», person and business assets, the agent's by-asset view) has not started. It needs a database route; see Blocked.

## Blocked
- **Both Supabase projects are gone from DNS and unknown to the pooler** — paused or removed; which one cannot be told from outside. Restoring a project is deliberately withheld from agents (`.claude/settings.json` denies `restore_project`), so this needs the owner in the Supabase dashboard. Production first: it unblocks the deploy and the live site. Dev second: CI's `verify:gap-catalogue` step fails on it, which also skips the unit-test and build jobs on every code PR.
- **No database route from a cloud session.** The production profile H-012 owes, and every Stage 2 migration, wait on one.
- A second Vercel project (`agentrises-projects/policy-wallet`) fails every commit on `maxDuration: 336` and reports under the same status name as the real one.
- The CI paid purchase journey skipped without its E2E database secret. Consumer checkout remains restricted pending statutory online withdrawal.

## Top risks ranked
1. If the production project was removed rather than paused, its data is only what Supabase's backups hold. Every account and policy is the owner's own test data, so nothing of a customer's is at stake — but the plan rows, the gap catalogue and the migration history would have to be rebuilt.
2. The asset arrangement has not met real documents. Its rules are tested on a fixture that holds every case the design and two reviews name; a shape nobody named would fall back to the plain list only if it throws.
3. Consumer withdrawal flow and documented live-Stripe readiness items must close before enabling paid checkout.
4. The desktop policy table and the policy page still print «0,00 €» for a premium that was never read; the wallet's «ΑΠΑΙΤΕΙΤΑΙ ΕΝΕΡΓΕΙΑ» pill reads as an instruction (copy review). Both are older than this series and outside it.
5. Previews are reported to reach the production database (queue item PREVIEW-USES-STAGING-SUPABASE); unverified.

## Next 3 actions
1. Owner: restore the production Supabase project (`cquudefwfwrmvpftuhyl`), confirm `/api/health` says `healthy`, then re-run `Deploy to Vercel` from NEW-UI.
2. After the deploy: open `/dashboard` and `/wallet` in production as a policyholder and read the asset rows against the policies inside them.
3. Restore the dev project (`lzqvtvjggylcujenlelh`) so CI can go green; then provide a database route for the H-012 production profile and Stage 2.
