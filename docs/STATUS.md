# Status

## Current phase
PW-ASSET-01 Stage 1 — the home page and the wallet arranged by what is insured — built 24 November 2026. Verified on a local stack only; not on dev or production data.

## Done
- **Policyholder home and wallet (PW-ASSET-01 Stage 1).** A car with three policies is one row: «Toyota Yaris · Σε ισχύ έως 22/06/2027 · 2 από 3 ασφαλιστήρια». Derived at render time, nothing stored; flag `wallet.assets` (default on) turns it off at `/admin/automation/flags`. A row is never greener than the policies inside it; status doors (`/wallet?status=…`) still list policies. Two adversarial reviews: the first sent it back (critical 1), the second found critical 0 and one major, since fixed. [Result](series/PW-ASSET-01/RESULT.md) · [review 1](series/PW-ASSET-01/REVIEW.md) · [review 2](series/PW-ASSET-01/REVIEW-2.md).
- Fixed in passing, both older than the series: at ≤430px a policy card with a long insurer name let «ΑΠΑΙΤΕΙΤΑΙ ΕΝΕΡΓΕΙΑ» push the wallet 12px sideways; and the wallet total added a silent 0 for a policy whose premium was never read (the upload path stores 0) — it now counts that policy as left out.
- `scripts/local-stack.sh` builds a throwaway Postgres + Supabase Auth stack from the repo's migrations, for sessions with no route to dev.
- Developer tooling only (PR #413, 24 November): eleven `/founder-*` Claude Code skills vendored under `.claude/skills/`.
- Earlier (6 November): expanded glossary, claim and renewal examples, bilingual pricing — all verified in production. [Release evidence](audits/glossary-expansion-2026-11-06.md).

## In progress
- PW-ASSET-01 Stage 2 (asset tables, prompts «is this the same car?», person and business assets, the agent's by-asset view) has not started. It needs a database route; see Blocked.

## Blocked
- **Dev database unreachable.** CI's `verify:gap-catalogue` step gets "tenant/user not found" from the dev pooler, so the lint job — and with it CI — is red on every code PR until the dev Supabase project is restored or the secret is repointed.
- **No database route from a cloud session.** The production profile H-012 owes, and every Stage 2 migration, wait on one.
- A second Vercel project (`agentrises-projects/policy-wallet`) fails every commit on `maxDuration: 336` and reports under the same status name as the real one.
- The CI paid purchase journey skipped without its E2E database secret. Consumer checkout remains restricted pending statutory online withdrawal.

## Top risks ranked
1. The asset arrangement has not met real documents. Its rules are tested on a fixture that holds every case the design and two reviews name; a shape nobody named would fall back to the plain list only if it throws.
2. Consumer withdrawal flow and documented live-Stripe readiness items must close before enabling paid checkout.
3. The desktop policy table and the policy page still print «0,00 €» for a premium that was never read; the wallet's «ΑΠΑΙΤΕΙΤΑΙ ΕΝΕΡΓΕΙΑ» pill reads as an instruction (copy review). Both are older than this series and outside it.
4. Previews are reported to reach the production database (queue item PREVIEW-USES-STAGING-SUPABASE); unverified.

## Next 3 actions
1. Open `/dashboard` and `/wallet` in production as a policyholder and read the asset rows against the policies inside them.
2. Restore the dev Supabase project (or repoint CI's catalogue secret) so CI can go green again.
3. Provide a database route, then run the H-012 production profile and start Stage 2.
