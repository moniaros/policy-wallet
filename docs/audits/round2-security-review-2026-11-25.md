# Security review, round 2: journeys + platform-costs series (#422)

- **Date:** 2026-11-25
- **Scope:** `git diff origin/NEW-UI...HEAD` — 91 files, 17 commits, tip `2f988ce`. Line numbers are at `2f988ce`.
- **Mode:** read-only. Reproductions ran outside the repository against the real code; the fixes below ship regressions in `tests/unit` instead.
- **The series' own tests:** the 24 security-relevant unit files it adds or touches pass (258 tests).
- **Reproductions:** 4 files, 17 tests, all passing against the real code; only I/O is faked (in-memory Prisma, Supabase Auth with autoconfirm as in production, mail, rate limits). 

## Verdict

No CRITICAL. Two HIGH:

- **H-1 (introduced by `2f988ce`).** The new queued-run reaper treats a run that is legitimately waiting in QStash flow control as abandoned after 30 minutes. It fails the run, **deletes the uploaded document and the policy** when the identity is still a placeholder, and the late delivery then executes the "failed" run anyway. Any signed-in user can trigger the fleet-wide sweep.
- **H-2 (pre-existing, asked about, not fixed).** The emailed-code (OTP) reset can be brute-forced. Concurrent requests multiply the live codes, and production rate limits are per-instance memory.

The auth unification otherwise holds:

- No new path gives anyone a session, a password or a claim on an **unclaimed** row.
- The OTP route never completes one.

Two problems remain on the auth side:

- **M-1 (new).** The OTP request reopens the M3 enumeration that signup closed.
- **M-2 (new for the OTP path).** A failed identity replacement leaves a **claimed** row with no identity, which a direct Supabase signup then owns.

| ID | Sev | Finding | Introduced by this diff? |
|---|---|---|---|
| H-1 | HIGH | Queued-run reaper fails QStash-backlogged runs, deletes placeholder uploads, late delivery re-executes the failed run; any user can trigger it | **Yes** (`2f988ce`); the re-execution half is pre-existing, newly reachable |
| H-2 | HIGH | OTP reset brute force: no per-code attempt cap, several live codes per address, `Math.random`, per-(IP,email) in-memory limits | No (pre-existing). Since this diff a successful guess also stamps `emailVerified` |
| M-1 | MEDIUM | `request_otp` answers a claimed row differently from an unclaimed/unknown one; signup is slower for unclaimed rows | **Yes** |
| M-2 | MEDIUM | Delete-then-create identity replacement: a failed `createUser` leaves a claimed row with no identity → C1 squat | **Yes** for the OTP path; link path pre-existing (previous round's H1 fix) |
| M-3 | MEDIUM | The inbox owner's verify click (or a link scanner) stamps `emailVerified` on a squatter's row → squatter can accept advisors; resets only re-password the squatter's identity | No (bypasses the previous round's H1 fix) |
| M-4 | MEDIUM | Health policies visible to family members by default; no H5 decision found | No (outside the diff; the diff adds their count to the home) |
| L-1 | LOW | Scoped extraction cached under the normal version when the model leaves the line blank/unplaceable; cache key ignores scope | **Yes** |
| L-2 | LOW | Two new log lines write Brevo's error, which quotes the recipient address, unredacted | **Yes** |
| L-3 | LOW | Proxy matcher now skips any path ending in a media/font extension and any path *starting* with `monitoring` | **Yes** (defence in depth only; nothing reachable today) |
| L-4 | LOW | Claim/OTP mails have no per-address cap on signup and `request_otp`; each request rotates the owner's live link | Partly |
| L-5 | LOW | Beneficiary names still reach gap/clarity prompts; the Q&A prompt still sends the whole policyholder envelope | No |

---

## Broken / insecure (gates launch)

### H-1 HIGH: the queued-run reaper kills runs QStash has not delivered yet, deletes their uploads, and the late delivery runs them anyway

**Where**

- **The new arm.** `lib/services/analysis/policy-analysis-orchestrator.service.ts:1097-1103` adds a stale arm `{ status: "queued", executionLeaseId: null, createdAt < now − 30 min }`. The guarded update re-applies the same rule (`:1137-1140`).
- **Discard on reap.** Every reaped run then goes through `discardFailedPolicy` (`:1203-1211`). A policy whose identity is still the placeholder is deleted, bucket object first (`lib/services/policy-discard.ts:132-205`). Every document upload with nothing typed carries that placeholder until extraction runs (`lib/ingestion/ingest-policy-document.ts:296-308`).
- **Why "queued, no lease, 30 min" is a normal state.** Deep runs are published with `flowControl: { key: "ai-analysis", parallelism: 5 }` and `retries: 5` (`lib/services/analysis/analysis-queue.ts:44-54`).
  - A message waits in QStash, undelivered and therefore lease-less, until one of five fleet-wide slots frees.
  - A run takes about 258 s (`app/api/v1/jobs/execute-analysis/route.ts:8-23`), so throughput is about 70 runs an hour.
  - Any burst of more than about 35 deep runs across **all** users puts the tail past 30 minutes. One agent bulk-uploading 40 policies is enough, as is a launch spike.
  - QStash's retry backoff (about 12 s, 2.5 min, 30 min, 6 h, 24 h — Upstash's documented `min(86400, e^(2.5·n))` s, quoted from memory, not verified here) also lands deliveries after 30 minutes when an early delivery failed before taking the lease. The commit's "far past any queue redelivery" (`tests/unit/reap-stale-analyses-job.test.ts`) does not hold.
- **Who reaps.**
  - The 15-minute QStash schedule and the daily cron (`app/api/v1/jobs/reap-stale-analyses/route.ts:15-19, 38-41`).
  - The owner's home on every render (`app/(protected)/dashboard/PolicyholderHome.tsx:155`) and `/wallet` (`app/(protected)/wallet/page.tsx:74`).
  - **Any signed-in user, fleet-wide:** `POST /api/v1/jobs/process-policy` runs `reapStaleRuns({ graceMs: 2 min, limit: 25 })` with no policy scope (`route.ts:42-45`), before its own ownership check (`:65`), at 5 calls a minute per user.
- **The late delivery.**
  - `executeRun` returns early only for `blocked` / `completed` / `completed_with_warnings` (`:1289-1295`).
  - The reap nulled the lease, so `tryAcquireRunLease` succeeds (`:1001-1019`), the `failed` run is set `running` (`:1382-1394`), and the pipeline runs: model calls and token spend.
  - If the person pressed «retry» in between, `createRun` saw nothing in flight and queued a second run. That makes two executors on one policy, double spend, and two runs superseding each other's `gap_instances`.

**Reproduction** (`reaper.repro.test.ts`, real orchestrator, `policy-discard.ts` and `reap-own-stale-runs.ts`; 5/5 pass)

1. **Any user's sweep deletes the upload.**
   - Setup: a run `queued` 31 minutes ago with no lease, on a policy with placeholder identity.
   - Call `reapStaleRuns({ graceMs: 2*60*1000, limit: 25 })`, process-policy's exact arguments.
   - Result: `{"staleCandidates":1,"reaped":1,"discarded":1}`. `deleteFile(".../policies/owner-1/pol-A.pdf")` is called and the policy row is gone.
2. **The home render does the same.** `reapOwnStaleRuns(owner)`, as the home calls it, deletes the policy and its file.
3. **Control:** at 29 minutes the run stays `queued`.
4. **The late delivery runs it.** A reaped run on a typed-identity policy (kept, `action_needed`), then `executeRun("run-D","el",{ throwOnLeaseHeld: true })` as the QStash consumer calls it. The pipeline is entered with the run `running`.
5. **Control:** a `completed` run does not enter the pipeline.

**Fix (minimal)**

- **Scope the queued arm.** Apply it only to runs handed to `after()`. `enqueueAnalysisRun` already returns whether QStash took the run (`app/onboarding/actions.ts:425`); record that on the run.
  - Leave QStash-published runs to the `failureCallback` (`/api/v1/jobs/analysis-failed`), which already reaps by run id when QStash gives up.
- **Never discard on the queued arm.** No executor ever touched the document.
- **Refuse terminal runs.** Add `failed` to `executeRun`'s early return (`:1289-1295`).
- **Scope the pre-flight.** Give process-policy's reap `policyIds: [policyId]` and move it after the ownership check.

### H-2 HIGH (pre-existing): the emailed-code reset can be brute-forced

**Where** (`app/api/auth/reset-password/route.ts`)

- **Weak generator.** The code is 6 digits from `Math.random()` (`:40-42`): 900,000 values from a non-cryptographic generator.
- **Limits.**
  - `request_otp`: 5 per (IP, email) per 15 minutes (`:84`).
  - `reset_with_otp`: 8 per (IP, email) per 15 minutes (`:150`).
  - There is no per-address cap and no per-code attempt counter. A wrong guess (`:161-166`) leaves the code live for its full 10 minutes.
- **Several live codes.** The request does `deleteMany` then `create` (`:119-126`). `VerificationToken` is unique on `token` only (`prisma/schema.prisma:181-188`), so simultaneous requests leave several live codes, and `:154-159` accepts any of them.
- **Per-instance limits.** Production runs without Upstash (`docs/audits/platform-costs-2026-11-25.md:131`), so every limit is a per-instance in-memory counter (`lib/rate-limit.ts:160-181`).

**Reproduction.** `auth.repro.test.ts`, "F-OTP":

- Five simultaneous `request_otp` calls for one address leave **5 live codes**.
- A reset with any one of them returns `password_updated`.

**Arithmetic**

- With M source addresses: about 8M guesses per code lifetime, against up to 5M live codes. P ≈ 1 − exp(−40·M²/900,000).
- M = 100 gives about 99% when the code requests interleave fully.
- Even with a single live code, M = 1,000 over a day gives about 57%.
- All the victim sees is reset mail.

**Outcome**

- The attacker sets the password of any claimed account, knowing only its email address.
- **Worse since this diff.** The OTP path now replaces a never-verified identity and stamps `emailVerified` (`lib/auth/password-reset.ts:95-99`). A successful guess therefore also unlocks `acceptAdvisorRelationship` (`app/(protected)/agent/relationship-actions.ts:175`).
- It also turns the owner's later recovery into a re-password of the attacker's identity (`password-reset.ts:101-108`). Whether that ends the attacker's sessions depends on GoTrue (see M-3).

**Fix**

- **Attempt counter.** Keep one on the code row and delete the code after 5 misses, per address rather than per IP.
- **One live code per address.** Replace it atomically.
- **Generator.** Use `crypto.randomInt(100000, 1000000)`.
- **Limits.** Make them per address, and provision Upstash in production.

### M-1 MEDIUM (introduced): the code request tells an advisor's unclaimed customer from a real account (M3 reopened)

**Where**

- **The code route.** `app/api/auth/reset-password/route.ts`:
  - An unclaimed row gets the **unknown-address** message («Αν το email υπάρχει, θα λάβετε κωδικό OTP.», `:93-105`, same as `:107-113`).
  - A claimed row gets «Στάλθηκε κωδικός OTP στο email σας.» (`:136-140`).
  - Before this diff both kinds of row got the second message.
- **Signup.** `registerUser` answers `ACCOUNT_EXISTS` for both (`app/auth/actions.ts:229-247`). For an unclaimed row only, it writes a token and sends a mail **before** answering, so it takes a provider round trip longer.
- **Why the guard missed it.** The shipped regression compares `code` only (`tests/unit/account-takeover-regressions.test.ts:543`).

**Reproduction.** `auth.repro.test.ts`, "F-ENUM":

- **Bodies:**
  ```
  claimed:   {"success":true,"code":"otp_sent","message":"Στάλθηκε κωδικός OTP στο email σας."}
  unclaimed: {"success":true,"code":"otp_sent","message":"Αν το email υπάρχει, θα λάβετε κωδικό OTP."}
  unknown:   {"success":true,"code":"otp_sent","message":"Αν το email υπάρχει, θα λάβετε κωδικό OTP."}
  ```
- **Combined with signup:** `ACCOUNT_EXISTS` plus the second message means an advisor's unclaimed customer.
- **Timing:** with a 300 ms mail, signup answers a claimed row in 0 ms and an unclaimed row in 301 ms.
- **Without signup:** `request_otp` alone is three-way, because an unknown address returns without doing any mail work.

**Fix**

- One byte-identical body for every address.
- Do the mail work after the response (`after()`) in every branch of signup and `request_otp`.
- Compare the whole body in the regression test.

### M-2 MEDIUM: a failed identity replacement leaves a claimed row with no identity, and anyone can then take it

**Introduced?** Yes for the OTP path. Pre-existing for the link path.

**Where**

- **Delete before create.** `replaceIdentity` deletes the old identity (`lib/auth/password-reset.ts:60-66`) and only then creates the new one (`:67-78`).
- **When it runs.** `resetClaimedAccountPassword` uses it for every claimed row whose `emailVerified` is null (`:95-99`). That is the normal state of an account whose owner never clicked the optional verify mail.
- **The failure state.** If `createUser` fails, the row stays claimed with no auth identity.
- **Why that is takeover.**
  - Sessions bind to rows by email plus the claim marker (`lib/auth-helpers.ts:30-32, 75-82`).
  - The public anon key plus autoconfirm let anyone mint an identity for the address (review C1).
- **How long the window lasts.** A retry of the code then answers `409 claim_link_sent` (`route.ts:196-203`), so it stays open until the owner completes the emailed link.
- **Realistic triggers.**
  - GoTrue cannot store a password over 72 bytes (bcrypt), while the app accepts 128 (`route.ts:26`) or 256 characters (`app/auth/actions.ts:511`). A Greek passphrase of 37 or more letters is over 72 bytes. Verify on a dev project.
  - A project password policy, such as leaked-password protection.
  - A transient Auth error.
  - A signup racing into the gap between delete and create.

**Reproduction.** `auth.repro.test.ts`, "F-GAP", 4/4 pass:

1. **OTP path.** The owner's reset with a password GoTrue refuses returns 500 `update_failed`. The address has 0 identities and the row is still claimed. A direct `signUp(maria, "attacker-pw-1")` follows, and the attacker's session resolves to the owner's row.
2. **Link path:** the same, through the emailed link.
3. **Race:** an identity created between `deleteUser` and `createUser` makes `createUser` fail, and that identity owns the row.
4. **Control:** after a successful reset, a direct signup is refused.

**Fix**

- **Validate first.** Check `Buffer.byteLength(password) <= 72` (and the project policy) at both boundaries, before anything is deleted.
- **On failure after the delete,** make the row unreachable to sessions straight away. Either null `termsVersionAccepted`, so completion goes through `claimRow` with terms, or recreate the identity with a random password.
- **Structural fix:** `User.authUserId`, already owed.

### M-3 MEDIUM (pre-existing; defeats the previous round's H1 fix): the inbox owner's verify click "proves" a squatter's account

**Where**

- **The mail.** A squatter's signup sends the verify link to the real address (`app/auth/actions.ts:368-377`).
- **No click needed.** The page verifies on load (`app/auth/verify-email/page.tsx:35-47`), so a link scanner that runs JavaScript is enough.
- **The stamp.** `verifyEmailToken` stamps `emailVerified` on any row (`app/auth/verify-email/actions.ts:57-60`) and confirms the squatter's identity (`:72-85`).
- **What the stamp unlocks.** Both H1 gates read that column:
  - `acceptAdvisorRelationship` (`relationship-actions.ts:175`);
  - `resetClaimedAccountPassword`, which then **re-passwords** the squatter's identity instead of replacing it (`password-reset.ts:101-108`).

**Reproduction.** `auth.repro.test.ts`, "F-SQUAT", 3/3 pass:

1. Eve registers `maria@` with her own password. Maria's inbox opens the welcome link, and the row now reads `emailVerified`.
2. The advisor adds Maria and gets `RELATIONSHIP_NOT_ACCEPTED`.
3. **Eve accepts:** `{"success":true}`. The advisor's `addPolicyForCustomer` then succeeds, and the policy lands with Eve.
4. **Maria's recovery doesn't replace Eve.** She resets through her inbox: `deleteUser` is never called, and `updateUserById(Eve's identity, {password})` is.
5. **Control:** without the click, the reset deletes Eve's identity.

**Unverified: Eve's existing sessions.** Whether they survive the re-password depends on GoTrue.

- `password-reset.ts:48-49` asserts that only deletion revokes them.
- GoTrue's admin password update may log out all sessions.
- Check on dev. The acceptance bypass does not depend on it.

**Fix**

- **Verify on an explicit POST,** not on page load.
- **Treat the click as a claim.** For a row whose identity was not created on a proven path (every `registerUser` account), route the click to set-password, which replaces the identity. Do not stamp the row whose password someone else chose.
- **Re-gate acceptance** on proof bound to the identity, not the row.

### M-4 MEDIUM (pre-existing, outside the diff): health policies are shared with family members by default

**Where**

- `privateToOwner` defaults to false (`prisma/schema.prisma:405`).
- The family arm opens every non-private policy (`lib/policy-access.ts:157-161`), and so does its set form (`lib/wallet/family-visibility.ts:56-61`).
- The only writer is the owner's edit form (`app/(protected)/wallet/actions.ts:931-934`). Nothing makes a health policy private by default.
- No H5 decision covers this. The only H5 entry, `docs/transformation/DECISIONS.md:1532`, is about assets.

**What the diff changes:** nothing here. It adds the count of these policies to the member's home and exposes no new content.

**Fix.** Default health-family branches to private, or record the owner's decision.

### L-1 LOW (introduced): a line-of-business hint can pin a scoped extraction in the cache

**Where**

- **"Covers" too often.** `extractionCoversItsScope` returns true when the detected line maps to no family (`lib/services/ai/acord-sections.ts:118-126`). `lineOfBusiness` is an optional free string in the extraction schema (`lib/services/ai/extraction-schema.ts:43`).
- **Stored under the normal version.** Such an extraction goes in under the ordinary cache version (`lib/services/analysis/extraction-cache.ts:103-119`).
- **Lookup ignores scope.** The cache lookup never considers it (`:82`), so the next run reuses the result whatever its hint (`orchestrator.service.ts:499, 1777`).

**Impact.** A policy whose first hint was wrong keeps a cached extraction without its real section. The rules then read silence on every re-analysis: `missing` rules fire, and `is_false` rules stay silent. This is per policy and document only; no other user's cache is affected.

**Reproduction.** `cache.repro.test.ts`: scope `motor` with no line is stored as `VERSION-X`, and a later lookup returns it without `property`.

**Fix.**

- Put the scope in the stored version and look up with the current hint's scope.
- Treat "no family" under a non-null scope as not covering.

### L-2 LOW (introduced): recipient address in server logs

**Where:** `app/auth/actions.ts:442` and `:486` log `result.error` raw.

**Why it matters:** `sendEmail` returns Brevo's message unredacted (`lib/email/email-service.ts:125-136`), and its own comment says Brevo quotes the rejected address.

**Fix:** `redactEmails(result.error)`.

### L-3 LOW (introduced; defence in depth): the proxy matcher excludes by suffix on every path

**Where.** The matcher (`proxy.ts:514`) skips the proxy for:

- any path ending in `.mp4`, `.webm`, `.woff2`, `.ttf`, `.otf`, `.avif` or `.ico` (plus the older image extensions);
- any path whose first segment merely *starts with* `monitoring`.

Checked paths:

| Path | Proxy |
|---|---|
| `/wallet/abc.mp4` | skipped |
| `/customers/c1.ttf` | skipped |
| `/admin/users/u1.ico` | skipped |
| `/api/v1/me/data-export/e1.avif` | skipped |
| `/monitoringfoo/admin` | skipped |

**Not exploitable today:**

- every dynamic segment is an id, slug or enum, so a suffixed value is a 404;
- the protected layout enforces session and claim (`app/(protected)/layout.tsx:34`);
- the admin layout enforces the role.

**What is lost on those paths:**

- the passkey step-up, which lives only in the proxy (`proxy.ts:462`);
- the global API limit.

A future filename or catch-all route would silently lose both. Server actions POSTed to such a path also skip the step-up: this is already true for `.png` and not reproduced here.

**Fix.**

- Anchor `monitoring(?:/|$)`.
- Limit the extension exclusion to the static prefixes (`/videos/`, `/fonts/`, `/brand/`, `/icons/`, `/images/`).

### L-4 LOW (partly introduced): claim and code mails have no per-address cap

**Where**

- **Signup's unclaimed branch** is limited per IP only (`app/auth/actions.ts:180`). Each call rotates the address's verify token (`lib/tokens.ts:14-27`).
- **`request_otp`'s unclaimed branch** (`route.ts:99`) calls `sendClaimLink`, which deletes the address's live reset tokens (`lib/tokens.ts:45`).
- **Contrast:** `claimAccountFromSession` has a per-address cap (`app/auth/actions.ts:643`).

**Impact:** an attacker with many IPs can mail-bomb the owner and keep invalidating the link the owner is about to use.

**Fix:** apply `auth:claim-link:${address}` to both doors.

### L-5 LOW (pre-existing): residual personal data in AI context

**Verified:** the policyholder envelope (name, e-mail, phone, ΑΦΜ) no longer reaches the gap and clarity prompts (`pii.repro.test.ts`).

**Still sent:**

- **Beneficiary names.** Top-level `beneficiaries[].name` is a cross-branch key (`acord-sections.ts:43`), so third-party names still reach both prompts.
- **The whole envelope, in Q&A.** `buildQaPrompt` still sends the full acordData, envelope included (`lib/services/ai/prompts.ts:326`).

**Fix:**

- Drop the `name` field from `beneficiaries` in context, or mark it DEPRECATED like the other names.
- Pass Q&A through `acordContextFor`.

---

## Not security: UX and functional notes (do not gate launch)

- **English deferral: notice present** on `AnalysisCard`, the agent policy page and both reports (`savings-report.ts`, which the branded report also uses).
- **English deferral: notice absent** on `/recommendations` and `/protection/[branch]` (`components/coverage/RecommendationCards.tsx:472, 485`), on `PolicyDetailsClientView`, and in the gaps APIs. These show the Greek placeholder under English labels with no notice. Nothing renders empty: the placeholder invariant holds and is tested.
- **English deferral: decided once.** The decision uses the owner's language at run time. A later switch to English, or an English-reading family member or advisor, gets Greek text with no re-translation path.
- **`SESSION_EXPIRED` for unclaimed rows.** It is also returned for a live session over an unclaimed row, because `getAuthenticatedUserOrNull` returns null for both. Signing in then bounces to `/auth/claim`, so the copy is slightly wrong.
- **Writes on the home's GET render.** The home performs a write (the reap) on every render.
- **`gap_detection` recorded as skipped** when no rule fired. Any surface that reads a skipped step as "not checked" would understate a completed check.

## Checked and sound

- **Onboarding actions.** `triggerOnboardingAnalysis` and `getOnboardingAnalysisStatus` are scoped to the owner (`ownerUserId` from the session; the run is bound to that policy). The poll never starts or buys a run, and its reap is limited to the caller's own analysing policies (`reap-own-stale-runs.ts:33-41`).
- **Onboarding gates.** Consent is checked in `createRun` (`:811-830`) and again in `executeRun` (`:1300-1326`). The document gate path is unchanged, and no server action runs the pipeline inline (guard green).
- **No new claim path.** `registerUser` creates or adopts nothing for an existing row. `resetPasswordWithToken` is Zod-validated and still requires token plus terms for an unclaimed row. The OTP route never completes an unclaimed row. `updateUserPassword` is gone, with no callers.
- **Family visibility:**
  - the home count, `/wallet` and the `computePolicyAccess` family arm use the same set (minus soft-deleted rows);
  - ended memberships are excluded;
  - owner ids never reach the client (`SharedWithYouCard` is a server component);
  - the onboarding redirect is not taken when the count cannot be read.
- **Gap persistence is still rule-decided.**
  - Persistence still decides from rules (`orchestrator.service.ts:3622`) and writes only `ruleDecided`; prose is attached by decided slug.
  - The pre-prose decision reads the same `policy` and the same composer, so it changes only which prose is bought.
  - Intended change: clarity can no longer overwrite the `vehicle`/`property` sections the rules read, so the gaps persisted can differ from older runs.
- **No new model-call path.** The gap call is skipped when nothing fired; translation is gated `eager`; the thinking knob is env-only and allowlisted.
- **Sentry path scrub.** The regex is linear and idempotent, and enumerated from the app tree; it covers raw and `%2F` forms. Not covered: double-encoded `%252F`, and Replay (open since the last round).
- **Shell «+».** Policyholder only, links to `/wallet/add`, and sits inside the `<nav>` landmark.
- **Deleted SSE route.** No remaining references, and the inventory is updated.
- **Out of scope here:**
  - no schema, table or RLS change in this diff;
  - inbound email untouched.

## Answers to the brief

1. **Auth / reset**
   - **New door into unclaimed rows:** none.
   - **Residual ways in without the inbox:**
     - H-2, OTP brute force (pre-existing);
     - M-2, the failed-replacement window (new for OTP);
     - M-3, the verify click (pre-existing).
   - **OTP brute force and race:** yes, H-2.
   - **Enumeration:** yes. M-1 is new, alongside the inherent fresh-vs-known distinction.
   - **Squatter sessions after a reset.** Replaced when `emailVerified` is null. Every other reset only re-passwords, and `emailVerified` can be stamped by the owner's click (M-3) or by a guessed OTP (H-2).
2. **Onboarding**
   - **IDOR:** none.
   - **Consent and gate before any model call:** yes.
   - **Polling someone else's run:** no.
   - **Reaping someone else's run:** yes, via process-policy's pre-flight; with the queued arm that now includes healthy queued runs (H-1).
   - **Reaping a run about to execute:** yes, and the late delivery runs it (H-1).
3. **Family:** nothing new is shown, and it is the same source as `/wallet`. Health default: M-4.
4. **AI pipeline**
   - **Model call without consent or outside the gate:** none.
   - **Gaps persisted:** still decided by the rules.
   - **Cache poisoning:** possible within a single policy (L-1).
   - **PII claim:** true for the policyholder envelope; L-5 for the rest.
   - **English deferral:** see UX notes.
5. **Platform**
   - **Proxy escape:** none exploitable (L-3).
   - **Sentry:** OK, minor gaps noted.
   - **`/wallet/add`:** sound (fixed callback; refuses unclaimed rows).
6. **Shell:** sound.

CRITICAL: 0

## Resolution (same day, before merge)

| ID | Status | What changed |
|---|---|---|
| H-1 | Reverted | The queued-run reaper (`2f988ce`) is reverted (`d84b5e0`). Reaping a queued run needs to know whether a queue still holds it, and the run record does not say. The onboarding screen still ends honestly after five minutes. `executeRun` accepting a `failed` run is older than this series and is left as it was. |
| H-2 | Fixed | Codes come from `crypto.randomInt`, are hashed with their address, only the newest is live, and wrong guesses are counted per address in the database. The fifth in 15 minutes clears every live code, from any IP. Upstash for production rate limits is still an owner item. |
| M-1 | Fixed | The code request gives one body for every address and does its work in `after()`. Signup sends an unclaimed row's claim mail in `after()` too. |
| M-2 | Fixed | A password over 72 bytes is refused before anything is deleted. A failed identity creation after deletion unclaims the row (fail closed). |
| M-3 | Fixed | A verify link proves an address only for a session that is that account. Anyone else signs in and comes back, or sets a new password, which replaces the identity. |
| M-4 | Owner decision | Health policies are visible to family members unless marked private. This is older than the series and needs a product decision, not a code fix. |
| L-1 | Fixed | A scoped extraction that names no line is not cached. |
| L-2 | Fixed | Provider errors are logged with addresses redacted. |
| L-3 | Accepted | Matcher exclusions are by extension and the tunnel prefix. No page or API route is reachable through them, and the cost saving is the point. |
| L-4 | Fixed | Claim mails are capped at 3 per address per 15 minutes. |
| L-5 | Open | Beneficiary names in the gap and clarity context, and the policyholder block in Q&A, are older than this series. Follow-up. |

Regressions: `tests/unit/account-takeover-regressions.test.ts` (code reset, one answer, guess cap, newest code only, identity gap), `tests/unit/signup-phantom-claim.test.ts` (verify-link session rule), `tests/unit/acord-sections.test.ts` (blank line not cached).

