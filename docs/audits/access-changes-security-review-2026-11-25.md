# Access changes: security review (journeys audit A1, A8–A12, A16, A18)

CRITICAL: 3

- **Date:** 2026-11-25
- **Reviewed:** `git diff ac40589...claude/journeys-access`. That is six commits, tip `1d2b372`: 8bddf3a, 8584bf8, 5e94d36, f429232, 1c3cded, 1d2b372.
- **Line numbers** are at HEAD `131a8b1`, where the branch is merged. Every cited file is byte-identical between `1d2b372` and `131a8b1` with two exceptions:
  - `app/auth/reset-password/page.tsx` differs in copy only.
  - In `app/(protected)/agent/actions.ts`, merged cost-cap code shifts every line after about L1426 by +52. So `updateCustomerContact` is L2180 on the branch and L2232 at HEAD.
- **No product code was changed.** The working tree moved during this review: another session resolved the in-progress merge and committed `d507c50…131a8b1`. None of those commits touch the code below, except where noted above.

## Verdict

The change hardens one door, the `registerUser` server action. The claim flow it adds (verify link → reset token → `claimUnclaimedRow`) is correctly bound to the inbox.

**A1 is still open, by three independent routes:**

1. **C1.** A session is bound to a `User` row by email alone (`lib/auth-helpers.ts:29-31`). Supabase Auth, not `registerUser`, decides who gets an identity with that email.
2. **C2.** The new rule accepts an invite token as proof of the inbox, and the app hands invite tokens back to whoever creates the invite.
3. **C3.** Any advisor attached to the phantom can change the row's address. That address is what all three "proofs" are about.

**A12** gates every advisor write path for new policies. But acceptance is given by whoever holds the account, and holding an account still does not require the inbox (H1).

| ID | Severity | Finding | Introduced by the series? |
|---|---|---|---|
| C1 | CRITICAL | A direct Supabase sign-up takes any phantom, because sessions bind to rows by email | No. This is the A1 hole left open; the series declares A1 closed |
| C2 | CRITICAL | An invite token counts as proof of the inbox; any signed-in user can mint one for any address and read it back | Yes (`inviteProvesAddress`) |
| C3 | CRITICAL | Any self-registered agent can re-point a phantom's email (`updateCustomerContact`), then complete the new `claimUnclaimedRow` | The final step is new; the edit hole is pre-existing |
| H1 | HIGH | Pre-registering an address satisfies A12: the squatter presses «Αποδοχή» and receives the advisor's documents | Root cause pre-existing; it defeats the new A12 gate |
| M1 | MEDIUM | The `/auth/callback` A1 guard keys on `email_confirmed_at`, which autoconfirm stamps on every identity; adopting a phantom there records no terms | Yes (the guard) |
| M2 | MEDIUM | A claim completed through the "found" branch of `resetPasswordWithToken` records no terms and keeps the advisor's AI attestation | Yes (the claim is non-atomic) |
| M3 | MEDIUM | Signup now reveals that an address belongs to an advisor's phantom (`verificationPending`) | Yes |
| M4 | MEDIUM | Open redirect: `callbackUrl=/\host` passes the step-up guard (reachable while signed in since A10) and the sign-in guard | Step-up exposure: yes. Sign-in: pre-existing |
| M5 | MEDIUM | `isActivatedAccount` reads a fresh real account as a phantom, and a half-claimed phantom as activated | Yes (new canonical predicate) |
| L1 | LOW | Claim and verify tokens in URLs reach Sentry unscrubbed; verification runs on page load; anyone can supersede a live token | Partly |
| L2 | LOW | Public auth actions take payloads without schema validation | Pre-existing |
| L3 | LOW | `sync-all-email-verifications.ts` treats autoconfirm's `email_confirmed_at` as proof | Touched |
| L4 | LOW | The paginated lookup costs O(users) per anonymous request, and every reset fails past 10k users | Yes |

## How the reproductions were run

**What ran for real.** The unit-level reproductions execute the actual code of:

- `app/auth/actions.ts`, `app/auth/verify-email/actions.ts`, `app/auth/callback/route.ts`
- `app/api/v1/invites/route.ts`
- `lib/auth/account-claim.ts`, `lib/invites/redeem-invite.ts`, `lib/tokens.ts`, `lib/auth-helpers.ts`, `lib/services/customer.service.ts`
- `app/(protected)/agent/actions.ts`, `app/(protected)/agent/relationship-actions.ts`

**What was faked.** Only I/O:

- Prisma, as an in-memory store.
- Supabase Auth with autoconfirm, as in production: `signUp` returns a confirmed identity.
- Email and rate limits.
- The registration flag, set open (its production default).

**Negative controls.** Each control refuses the same flow when the attacker lacks the key ingredient:

- an invite token minted for a different address;
- no re-pointed address;
- an identity without `email_confirmed_at`.

So the passing results are not vacuous.

**Results.** 13 tests, all passing at `131a8b1`. The files sit outside the repo, because the brief allowed no tree changes:

- `/tmp/claude-0/-home-user-policy-wallet/097d3dfa-f6b8-54c3-9f35-bebdade504c5/scratchpad/repro/access-claim.repro.test.ts`: C1, C2, C3, H-callback, M-consent, M-edge, M-enum.
- `/tmp/claude-0/-home-user-policy-wallet/097d3dfa-f6b8-54c3-9f35-bebdade504c5/scratchpad/repro/controls.repro.test.ts`: the negative controls and traces.
- `/tmp/claude-0/-home-user-policy-wallet/097d3dfa-f6b8-54c3-9f35-bebdade504c5/scratchpad/repro/prehijack.repro.test.ts`: H1.
- Run them with `export PATH=/opt/node24/bin:$PATH; npx vitest --run --config /tmp/claude-0/-home-user-policy-wallet/097d3dfa-f6b8-54c3-9f35-bebdade504c5/scratchpad/repro/vitest.repro.config.ts`

The scratchpad is ephemeral. These belong in `tests/unit/` as guards, each with a probe, when the fixes land.

**The series' own tests.** Its eight new test files (88 tests) also pass. They treat `registerUser` as the only door. `signup-phantom-claim.test.ts` even asserts C2's behaviour, as its "control" case.

## CRITICAL

### C1: Any Supabase identity carrying the address *is* the row, and Supabase hands one out without the inbox

**Where**

- **Row lookup by email.** `getAuthenticatedUser` (`lib/auth-helpers.ts:29-31`) and `getAuthenticatedUserOrNull` (`:65-67`) both call `db.user.findUnique({ where: { email: normalizeEmail(user.email) } })`. No identity id, no claim state. `app/(protected)/wallet/actions.ts:107`, `:337` and `:858` repeat the pattern.
- **Where the A1 fix lives.** Only in `registerUser` (`app/auth/actions.ts:248-271`).
- **Supabase Auth is reachable directly.**
  - Sign-in runs in the browser with the public anon key (`app/auth/signin/page.tsx:177-181`).
  - `lib/supabase/client.ts` ships `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in the bundle.
  - Project sign-ups must stay enabled, because `registerUser` itself calls `supabase.auth.signUp` through the anon client (`app/auth/actions.ts:273`).
  - "Confirm email" is off in production (`lib/auth/account-claim.ts:9`, `app/auth/signup/confirmation/actions.ts:20`).

**Reproduce** (on a dev or preview project only)

1. **Set up the phantom.** An advisor adds `maria@example.gr` and uploads her health policy. `createCustomer` leaves a row with no password, no `emailVerified`, no `lastActiveAt` and no auth user.
2. **Create the identity.** The attacker has no account and no access to the inbox:
   ```
   curl -s "$NEXT_PUBLIC_SUPABASE_URL/auth/v1/signup" \
     -H "apikey: $NEXT_PUBLIC_SUPABASE_ANON_KEY" -H "Content-Type: application/json" \
     -d '{"email":"maria@example.gr","password":"attacker-pw-1"}'
   ```
   This returns 200 with a session (autoconfirm). The same call works from the browser console on `/auth/signin`.
3. **Sign in.** Use `/auth/signin` with `maria@example.gr` / `attacker-pw-1`. `/wallet` lists Maria's policies; documents, gaps and profile all open through the owner arm of `getPolicyAccess`.

**Outcome**

- Full read and write over the phantom.
- The advisor's `agent-attested:v1:` AI consent stays in force: nothing on this path clears it.
- The first page view stamps `lastActiveAt`. From then on, the real Maria's signup answers `ACCOUNT_EXISTS`, and the squatter can accept the advisor's pending request (A12).
- Executable as test `C1`.

**Also exposed**

- **Interrupted GDPR erasure.** Any row whose auth identity is gone while the row keeps its address is open the same way. Erasure deletes the auth user (`lib/services/gdpr-erasure.service.ts:560`) before a retryable storage step that throws on any failure (`:561`), and only then anonymises the email (`:562`). An interrupted erasure therefore leaves a populated row with no identity bound to it.
- **No-email customers (unverified).** They are keyed on `noemail+<ΑΦΜ>@customers.policywallet.invalid` (`lib/identity/synthetic-email.ts:22-26`), which anyone who knows the tax id can derive. If GoTrue accepts that domain, step 2 works with the ΑΦΜ alone. Check this on a dev project.

**Fix**

- **Bind sessions to identities, not addresses.**
  - Add `User.authUserId` (unique, nullable).
  - Set it only where an identity is created after proof: `registerUser`'s new-row path, `claimUnclaimedRow`, and the callback when the identity is proven.
  - Resolve the row by `authUserId = user.id` in both auth helpers and in the three `wallet/actions.ts` lookups.
  - A session whose identity is not bound to the row gets no row, and is sent to "finish via the link we emailed".
- **Backfill carefully.** Bind only rows that the app's own path created: rows with a `ConsentAudit` of source `signup`, `oauth_signup` or `signup_claim` at or after the identity's `created_at`. Leave the rest unbound, so they go through the emailed claim.
- **Until then:** add a Supabase "Before User Created" auth hook that refuses any non-service-role creation for an address that already has a `public.users` row. The series' own claim path uses `auth.admin.createUser`, so it is unaffected.
- **Before release:** check production for phantoms already squatted this way. Look for auth users created after a phantom row with the same address, with no matching `ConsentAudit` trail from the app.

### C2: An invite token is accepted as proof of the inbox, and the app gives invite tokens to inviters

**Where**

- **The proof rule.** `inviteProvesAddress` (`lib/auth/account-claim.ts:33-43`) accepts any live, unconsumed invite whose `inviteeEmail` matches. It never checks the invite type, the inviter, or how the token travelled.
- **Where the proof is used.** `app/auth/actions.ts:258`. The row is then adopted with `signUp` + `signInWithPassword` (`:273-415`).
- **Doors that return the token to the inviter:**
  - `POST /api/v1/invites` (`app/api/v1/invites/route.ts:82-92`) always returns `token` and `invite_link`. It is auth mode `user`: any signed-in account, for any address.
  - `sharePolicy` (`app/(protected)/wallet/actions.ts`) always returns `link`, for addresses with no row at creation time.
  - `createAgentInvite` (`agent/actions.ts:902`), `requestAiConsent` (`:2217`, which invites the customer's own address) and `inviteAdvisorByEmail` (`relationship-actions.ts:332`) return `inviteLink` whenever delivery fails.
- **The invite page completes the path.** `app/(public)/invite/[token]/page.tsx:87-91` sends any holder of the token to `/auth/signup?token=…&email=<invitee>`, with the address prefilled.

**Reproduce**

1. **Mint a token.** Eve signs up normally (any account), then calls `POST /api/v1/invites` with `{"invitee_email":"maria@example.gr","scope":"portfolio"}`. She gets 200, with `data.token` (32 hex characters) and `data.invite_link`. Maria is emailed as well; that changes nothing.
2. **Use it.** In a private window, Eve opens `data.invite_link` and is redirected to signup with Maria's address prefilled. She enters the password `eve-chosen-pw-1`, ticks the terms, and submits.

**Outcome.** `registerUser` takes these steps:

1. It finds the phantom. The lookup says `absent`, `rowIsActivatedAccount` is false, and `inviteProvesAddress` is true.
2. It calls `supabase.auth.signUp(maria, eve-chosen-pw-1)`.
3. It renames and re-roles the row from the form.
4. It records **Eve's tick as Maria's terms and privacy acceptance** (`ConsentAudit` source `"signup"`).
5. It consumes the invite and calls `signInWithPassword`.

Eve's browser now holds Maria's session. She can read and edit Maria's policies, and accept the advisor's A12 request as Maria.

- **Executable:** `C2` runs end to end through the real route and action. `C2 control` shows that a token minted for another address is refused.
- **Registrations closed:** it still works, because `signupAllowedFor` admits any address that has a row.
- **The advisor too:** the advisor who created the phantom can do the same to their own customer. They can then accept their own A12 request, and grant AI consent "as the customer".

**Fix**

- **Drop the invite arm** from the adoption rule. An invite proves possession of a link, not of an inbox. Every existing unclaimed row goes through the claim email (`verify-email` → `claimUnclaimedRow`), and the invite is redeemed after the person is signed in.
- **Stop echoing tokens.** Remove `token` and `invite_link` from the `POST /api/v1/invites` response. Keep "copy link" fallbacks only for invites that can never adopt an existing row.
- **Fix the tests.** Invert the "control: a live invite sent to THIS address adopts the row and signs in" case in `tests/unit/signup-phantom-claim.test.ts`. Add a guard, with a probe, that drives `/api/v1/invites` → `registerUser`.
- **Fix the docs.** Correct `lib/auth/registration-gate.ts:18-20`: "a link that leaked into the wrong inbox opens nothing for the person holding it" is false for phantom rows today.

### C3: Any advisor attached to a phantom can re-point its address, then claim it through the new path

**Where**

- **The edit.** `updateCustomerContact` (`app/(protected)/agent/actions.ts:2232` at HEAD, `:2180` on the branch; schema at `lib/validations/agent-intake.ts:198-201`) is documented as "a real address for a customer who had none". It actually requires only:
  - a non-ended relationship (pending is enough);
  - a phantom (`:2264`);
  - an unused address.

  It never checks `contactEmailMissing`, or that the current address is the synthetic one.
- **The foothold.** `addCustomerManually` → `createCustomer` (`lib/services/customer.service.ts:337-432`) attaches a `pending_activation` relationship to an existing phantom by email, and returns its `customerId`. Agent sign-up is self-serve.
- **The completion.**
  - `resetPasswordForEmail` (`app/auth/actions.ts:482-523`) mails a reset link to any address that has a row.
  - `resetPasswordWithToken` → `claimUnclaimedRow` (`:558-566`, `:585-664`) then creates a confirmed auth identity for that row.

**Reproduce**

1. Mallory registers as an agent at `/auth/signup/agent`.
2. `addCustomerManually({ name: "Maria", email: "maria@example.gr", phone: "6900000000" })` returns `{ success: true, customerId: "<Maria's row>" }`.
3. `updateCustomerContact({ customerId, email: "inbox@mallory.example" })` succeeds. The phantom's address is now Mallory's.
4. Mallory runs `/auth/forgot-password` for `inbox@mallory.example`. The reset link arrives. She opens it, chooses a password and ticks the terms (the `TERMS_REQUIRED` answer prompts for them).

**Outcome**

- The claim returns `{ success: true, claimed: true }`.
- Signing in as `inbox@mallory.example` resolves to Maria's row, including the policies her real advisor uploaded.
- Mallory's ticks are recorded as Maria's terms acceptance (`signup_claim`).
- Executable as `C3`. `C3 control` shows that step 4 sends nothing without step 3.

**Fix**

- **Restrict the edit.** `updateCustomerContact` should refuse unless the row's current address is the synthetic no-email one (`isSyntheticNoEmailAddress(customer.email) && customer.contactEmailMissing`). Even then, only the advisor whose relationship created the row may edit, and only while no other advisor has a relationship or a policy on it.
- **Invalidate tokens on address change.** On any change of `User.email`, delete outstanding verification and reset tokens for both addresses.
- **Narrow A12's placeholder rule.** A12 currently lets any advisor write into an unclaimed placeholder. Until the person claims the row, only the advisor whose relationship created it should be able to write into it.

## HIGH

### H1: Pre-registering an address satisfies A12's acceptance

**Where**

- `acceptAdvisorRelationship` (`app/(protected)/agent/relationship-actions.ts:161-194`).
- `isActivatedAccount` (`lib/services/credential-signals.ts:62-64`).
- The new-account path of `registerUser` (`app/auth/actions.ts:314-327`), which needs no inbox proof: autoconfirm is on and the verification gate is off by default.

**Reproduce**

1. Eve signs up as `maria@example.gr` before any advisor adds Maria. This works: there is no row yet, and autoconfirm is on. She opens the dashboard, which stamps `lastActiveAt`.
2. Maria's advisor adds her together with her health policy. The answer is `RELATIONSHIP_NOT_ACCEPTED`: Maria is in the advisor's book, but the policy is refused. The advisor sees «has not accepted your connection yet».
3. Eve's home shows «{advisor} asked to connect you as a client». She presses Αποδοχή, and `acceptAdvisorRelationship` sets the relationship to `active`.
4. The advisor retries. `addPolicyForCustomer` returns `{ success: true }`, and the policy (and every later upload) lands in Eve's wallet.

Executable: `prehijack.repro.test.ts`, which runs through the real `addCustomerManually`, `acceptAdvisorRelationship` and `addPolicyForCustomer`.

**Fix**

- **Verified address only.** Acceptance, and any advisor write into an existing account, must come from an address the app itself has verified: the app's link, a magic link, or a provider `email_verified` claim. Never `lastActiveAt` or a password.
- **Until verified,** show the advisor «η διεύθυνση δεν έχει επιβεβαιωθεί» and do not offer Αποδοχή.
- **Structural fix:** the same as C1. No session at sign-up before the inbox is proven.

## MEDIUM

### M1: The callback's A1 guard keys on `email_confirmed_at`, which autoconfirm stamps on every identity

**Where.** `app/auth/callback/route.ts:156-159` and `:162-167`.

**Why**

- **The stamp proves nothing.** Under autoconfirm, GoTrue confirms every new identity, including an OAuth identity whose provider reports `email_verified: false`. Its external-provider flow confirms when the address is verified *or* autoconfirm is on (verify this on a dev project). The series says the same about sign-up in `app/auth/signup/confirmation/actions.ts:20-24`, then trusts the stamp here.
- **The row-side conditions are inverted.** An already verified or activated row *relaxes* the guard, although that is exactly the row that most needs a proven identity.
- **The stamp spreads.** `:162-167` copies it into `emailVerified`, so an autoconfirmed identity also makes the row app-"verified" and "activated".
- **No terms.** Adopting a phantom here records no terms or privacy acceptance for the person. Only the new-row branch does (`:117-142`).

**Reproduce.** Test `H-callback`:

- An identity `{ email: maria, email_confirmed_at: <autoconfirm> }` over the phantom is redirected to `/dashboard`. There is no sign-out, `emailVerified` gets set, and there are zero `ConsentAudit` rows.
- Control: the same identity with `email_confirmed_at: null` is sent to `auth-code-error`.
- Exposure: with only Google live, the practical risk is small. Facebook (phase 2) does return unverified addresses.

**Fix**

- **Read the provider's claim.** For OAuth, use the provider's own `email_verified` from `user.identities[].identity_data`. Magic links prove the inbox by construction.
- **Require it regardless of row state.** Demand that proof whenever the row is not bound to this identity.
- **Stop copying the stamp.** Do not copy autoconfirm's stamp into `emailVerified`.
- **Record terms.** On adopting a phantom, record the terms from the signed intent (or route to a terms step), as the other two claim paths do.

### M2: A claim completed through the "found" branch records no consent and keeps the advisor's attestation

**Where.** `app/auth/actions.ts:568-577`, compared with `:585-664`.

**Why**

- **The claim is non-atomic.** `claimUnclaimedRow` creates the auth identity (`:613`) before it updates the row (`:628`), and consumes the token last.
- **A failure flips the retry.** If anything after `createUser` fails, the token survives, and the retry takes the "found" branch: `updateUserById(password)` returns `{ success: true }`. That branch asks for no terms, leaves `emailVerified` unset, and leaves the `agent-attested:v1:` AI consent in force.
- **Pre-existing identities hit the same branch.** It also completes any never-activated row that already has an identity: one created through Supabase's public `/otp` endpoint (which creates users by default), or by a C1 squatter. The real owner's recovery then leaves the advisor's consent standing.

**Reproduce.** Test `M-consent`:

1. Run forgot-password for the phantom.
2. Submit with terms ticked; `db.user.update` fails once.
3. Resubmit without terms: the result is `{ success: true }`.
4. The row keeps `agent-attested:…`, `termsVersionAccepted` stays null, `emailVerified` stays null, and there are zero `ConsentAudit` rows.

**Fix**

- **Key on the claim, not the identity.** Treat "row not yet claimed" as the condition, not "auth identity absent". In the found branch, if the row is unclaimed (no binding, an agent-attested consent, or no terms record), run the same completion: require terms, clear the attestation, stamp `emailVerified`.
- **Order the writes.** Write the row first and the identity last, or delete the created identity when the row write fails.

### M3: Signup reveals that an address is an advisor's customer

**Where.** `app/auth/actions.ts:253-269`, and `app/(public)/invite/[token]/page.tsx:22-32` and `:87-91`.

**Why.** `registerUser` now answers in three distinguishable ways:

| Address | Answer |
|---|---|
| Live account | `ACCOUNT_EXISTS` |
| Unclaimed advisor-created row | `{ success: true, verificationPending: true }`, with nothing created. This tells the prober that a PolicyWallet advisor holds this person as a client |
| Unknown address | An account is created and the response redirects |

- **The middle answer is new,** and it has no side effect for the prober.
- **Each probe hurts the victim:** it emails the person and rotates their verification token, so an older claim link stops working.
- **The invite page is the same oracle** for anyone holding a self-minted invite (C2's route).

**Reproduce.** Test `M-enum`:

- The phantom returns `{"success":true,"verificationPending":true}`.
- The live row returns `ACCOUNT_EXISTS`.
- Neither makes a `signUp` call.
- The rate limit is 5 per IP per 15 minutes.

**Fix**

- **One answer for every address** ("we sent you an email"), and mail the right next step: a sign-in link, a claim link or a welcome link. That also requires not creating a session at sign-up (C1, H1).
- **Rate-limit per address** for claim emails.

### M4: Open redirect via `callbackUrl=/\host`

**Where**

- **Step-up.** `app/auth/step-up/page.tsx:16` → `StepUpClient.tsx:41` (`router.replace`). Signed-in users can reach it only since A10 exempted `/auth/step-up` (`proxy.ts:185-195`).
- **Sign-in (pre-existing, reachable by any visitor).** The identical `sanitizeCallbackUrl` in `app/auth/signin/page.tsx:38-44` feeds `router.push` at `:128` and `:211`.

**Why**

- Both guards accept anything that starts with `/` but not `//`.
- With Next 16.3.6's own `addBasePath` and `normalizePathTrailingSlash`, `/\evil.example/login` resolves to `https://evil.example/login`.
- `isExternalURL` is then true, and the router performs a hard navigation off-site.

**Reproduce**

- **Sign-in:** open `https://<app>/auth/signin?callbackUrl=%2F%5Cevil.example%2Flogin` and sign in. The browser lands on `https://evil.example/login`.
- **Step-up** (needs `PASSKEYS_ENABLED=1` and an enrolled passkey): open `/auth/step-up?callbackUrl=%2F%5Cevil.example`. A genuine passkey prompt appears, then the browser goes off-site.

**Fix**

- **One shared helper** for step-up, sign-in and the callback's `next`:
  ```
  const u = new URL(cb, origin)
  if (u.origin !== origin) reject
  return u.pathname + u.search + u.hash
  ```
- **Before parsing,** reject `\` and control characters.

### M5: `isActivatedAccount` misreads both ways

**Where.** `isActivatedAccount` (`lib/services/credential-signals.ts:62-64`). It is used by:

- `rowIsActivatedAccount`;
- A12 (`agent/actions.ts:976`, `:1089-1097`);
- the AI-consent attestation (`:1288`);
- `updateCustomerContact` (`:2264`).

**A real account read as a phantom.** All three signals stay empty for a fresh account:

- `hasPassword` is false for every Supabase account, because the column is null.
- `emailVerified` stays null under autoconfirm until the person clicks the app's link.
- `lastActiveAt` is written only by `getAuthenticatedUser`, fire-and-forget (`lib/auth-helpers.ts:37-44`). `/auth/signup/confirmation` uses `getAuthenticatedUserOrNull`, which never writes it.

So a person who signs up and stops at the confirmation page counts as a phantom. Any advisor can then:

- write policies into the account without acceptance;
- attest AI consent on the person's behalf;
- re-point the address. The person's own session then resolves to no row, which locks them out, and C3's chain takes the account.

**A phantom read as activated.**

- The verify step stamps `emailVerified` (`app/auth/verify-email/actions.ts:53-56`) before any password exists. If the 30-minute set-password window lapses, signup says the account exists, and A12 refuses the advisor.
- A C1 squatter's first page view has the same effect.

**Reproduce.** Test `M-edge`:

1. A fresh sign-up leaves `lastActiveAt` null.
2. An agent's `addCustomerManually` and `updateCustomerContact` both succeed against the real account.
3. The person's session now redirects to sign-in.

**Fix.** Replace the heuristic with an explicit claim marker (`authUserId` or `claimedAt`, as in C1). Write it on every path that creates an identity for the row, including `registerUser`'s new-row path at creation time.

## LOW

### L1: Tokens in URLs, Sentry, and link scanners

- **Tokens in query strings.** Both links carry the token and the address in the query string:
  - the verify link;
  - the claim link (`/auth/reset-password?token=…&email=…&claim=1`), which `verifyEmailToken` mints on page load.
- **Sentry does not scrub them.** `scrubEvent` (`lib/observability/sentry-scrub.ts:97-133`) scrubs only message, tags, exception values and logentry. A browser event's `request.url` and navigation breadcrumbs carry both values to Sentry. Referer is covered (`Referrer-Policy: strict-origin-when-cross-origin`).
- **Verification runs on page load,** in a `useEffect`. A link scanner that executes JavaScript spends the single-use token and stamps `emailVerified`. The person then sees «invalid or expired», and the row now reads as activated (M5).
- **Anyone can supersede a live token.** A later forgot-password request for the address (public, 5 per IP and address per 15 minutes) deletes the claimant's live reset token (`lib/tokens.ts:45`).

**Fix**

- Scrub the `token` and `email` query parameters in `beforeSend` and `beforeBreadcrumb`.
- Verify on an explicit click (a POST), then swap the URL token for an HttpOnly, path-scoped cookie.

### L2: Public auth actions without schema validation

- **Unvalidated input.** `resetPasswordWithToken` and `verifyEmailToken` accept unvalidated payloads. A non-string `email` throws before any handling, which surfaces as a 500.
- **English-only errors** reach a Greek UI (`lib/tokens.ts:66`, `:78`).
- **Brute force is impractical,** because the tokens are UUIDv4.

**Fix.** Validate with Zod at the boundary, and localise the errors.

### L3: An operator script trusts autoconfirm

`scripts/sync-all-email-verifications.ts:52-72` copies `email_confirmed_at` into `emailVerified`.

- **Why it is harmless today:** it joins on `{ id: supabaseUser.id }`, which is a UUID compared with a cuid (`:54`).
- **Why it is a trap:** fixing the join would mark every row verified, squatted phantoms included. That would flip `isActivatedAccount` and the callback guard.

**Fix.** Delete the script, or never read `email_confirmed_at` as proof.

### L4: Lookup cost and ceiling

`lookupSupabaseAuthUserByEmail` (`lib/supabase/admin.ts:49-66`) pages through `listUsers`:

- **Cost:** ⌈N/200⌉ admin calls on every anonymous signup over an existing row, every verify, and every reset.
- **Ceiling:** past 10,000 identities it returns `unavailable`, and every reset then fails with «Η διαμόρφωση ταυτοποίησης… είναι ελλιπής».

**Fix.** Store `authUserId` (see C1), or look users up through a service-role RPC on `auth.users`.

## Checked and sound

- **`acceptAdvisorRelationship`:**
  - It takes the subject from the session and puts `policyholderUserId` in the where clause.
  - It allows only `pending_activation → active`, through a conditional `updateMany`.
  - Another person's relationship id answers `NOT_FOUND`.
- **`claimUnclaimedRow`** is not exported. It is reachable only after `validatePasswordResetToken`.
- **Invite proof** refuses wrong-address, consumed and expired invites (the series' tests and `C2 control`).
- **Verification tokens** last 1 hour and are deleted after use. The deletion is not atomic: two concurrent opens both mint a reset token, but only the last one survives.
- **Reset tokens** last 30 minutes, are consumed on success, and are superseded by newer ones. They are namespaced `password_reset:`, so neither token kind passes as the other.
- **Concurrent claims** serialise on Supabase's unique email. The loser's `createUser` fails, and its retry goes through the found branch (M2).
- **A8.** `/tasks/*` holds only `[id]`, which returns 404 to anyone but `sentToUserId`. `submitQuestionnaireResponse` re-checks the recipient server-side.
- **A9/A10.**
  - The exemptions match whole path segments.
  - `/auth` stays outside the step-up gate.
  - The passkey redirect loop is gone, and no new loop appears (M4 aside).
- **A11.** `unavailable` is kept apart from `absent`; reset and verify fail closed during an outage.
- **A12.**
  - Every advisor-reachable `policy.create` is gated: `addPolicyForCustomer` (including `commitScannedPolicy`) and `addCustomerManually`.
  - `Policy.createdByUserId` is non-nullable, so the `notIn` filter cannot drop the owner's own rows from the quota count.
- **A16.** The only list join left is the newsletter route; `/api/contact` stores a contact without adding it to a list.
- **Logging.** The new log lines carry only `code` and `status`.
- **Outside this series:**
  - no tables or RLS policies changed, so there is no RLS to test;
  - inbound email is untouched;
  - `analysis-runs/[runId]`, `notifyAgentAboutGap` and `createUserTask` are untouched.

## Not security: UX and functional notes (these do not gate launch)

- **Invite adoption overwrites the row.** It replaces the advisor-entered name with the form's name, or the address's local part: «Μαρία Παπαδοπούλου» became «maria» in the C2 run. It also takes `roles` from the form.
- **Half-finished claim.** When the row is verified but has no password and the window has lapsed, signup says «υπάρχει ήδη λογαριασμός» to someone with no password. Only forgot-password recovers.
- **Dual-role users.** Because `/tasks/*` belongs to the policyholder, an agent-role session is bounced from a questionnaire sent to them as someone's customer.

## Answers to the brief

1. **Can anyone end up with a session over, or a password on, a row whose inbox they do not control?** Yes, five ways:
   - C1: a direct Supabase sign-up.
   - C2: a self-minted invite.
   - C3: a re-pointed address plus the claim.
   - M5: a fresh real account read as a phantom.
   - H1: a pre-registered address that receives the documents.

   On the specific paths in the brief:
   - **Bad tokens.** Tokens for another address, expired or consumed tokens, and replays are refused.
   - **Verify link.** It hands back a 30-minute reset token inside a URL. That token is single-use on success, survives failed attempts, is superseded by any newer reset, and is not scrubbed in Sentry (L1).
   - **Forgot-password over a phantom.** This is the intended claim, and it is bound to the inbox, unless the address was moved first (C3).
   - **`resetPasswordWithToken`.** When an identity already exists, it only sets the password (M2).
   - **Races.** Concurrent claims serialise on Supabase's unique email.
2. **Enumeration:** yes, and it is new (M3).
3. **"use server" exports:**
   - `acceptAdvisorRelationship` is correct.
   - `claimUnclaimedRow` is not exported.
   - `resetPasswordWithToken` and `verifyEmailToken` are token-gated but unvalidated (L2).
   - No new export takes a user id.
4. **Proxy exemptions:** no route opens to the wrong role, and there is no redirect loop. The step-up exemption does expose an open redirect (M4).
5. **`isActivatedAccount`:** both mistakes exist, and both are exploitable (M5, H1).
6. **Consent:**
   - All three app paths record consent for whoever submits, but the submitter is not necessarily the person (C2, C3).
   - The callback adoption records nothing (M1).
   - The found branch records nothing and keeps the attestation (M2).
   - C1 never touches consent at all.

CRITICAL: 3

## Resolution (same day, before merge)

Fixed on `claude/founder-skill-install-6qkqyh` before #421 merged. The reproductions above are ported to
`tests/unit/account-takeover-regressions.test.ts` on the same in-memory harness; each now asserts the
refusal **and** the legitimate path beside it, so a green run cannot mean "everything is refused".

| ID | Status | What changed |
|---|---|---|
| C1 | Fixed (interim) | A row is **claimed** once a person accepted the terms on one of the app's own paths (`lib/auth/account-claim.ts` `rowIsClaimed`). `getAuthenticatedUser` / `getAuthenticatedUserOrNull` refuse an unclaimed row; the four email lookups in `wallet/actions.ts` go through them. `/auth/claim` completes the claim on proof of the inbox, or mails the link and ends the session. Guard: `tests/unit/session-row-needs-claim.test.ts` (probe `session-row-unclaimed.ts.txt`). GDPR erasure unclaims before deleting the identity. **Structural fix still owed:** `User.authUserId`, a migration — waits for the database. |
| C2 | Fixed | The invite arm is gone from `registerUser`; `POST /api/v1/invites` returns no token or link. |
| C3 | Fixed | `updateCustomerContact` only adds an address to a synthetic no-email row, for the advisor who created it, and deletes every token for both addresses. A placeholder takes policies, an attested consent or an address only from its creating advisor (`isPlaceholderCreator`). |
| H1 | Fixed | `acceptAdvisorRelationship` needs `emailVerified` (written only on proof); refused, it mails the link. A reset over a row whose address was never proven replaces the identity, ending a squatter's sessions. |
| M1 | Fixed | The callback reads the provider's `email_verified` or the exchanged token's `amr` (`addressProvenBy`), never `email_confirmed_at`, and refuses an unproven sign-in over any existing row. A proven sign-in claims with the signed intent's terms, or goes to `/auth/claim`. |
| M2 | Fixed | The claim deletes any earlier identity and recreates it, requires the terms, and writes the claim last; a retry is the same operation. |
| M3 | Open | Signup still answers `ACCOUNT_EXISTS` for a claimed row and "we emailed you" for an unclaimed one. One answer for every address needs no session at signup; tracked with the structural fix. |
| M4 | Fixed | `lib/auth/safe-redirect.ts` `safeInternalPath` everywhere a callback/next/return path is followed; guard `redirect-sanitiser-single-source.test.ts`. |
| M5 | Fixed | "Activated" is the claim marker everywhere it was the heuristic. |
| L1 | Partly | Sentry scrubs `token`, `email`, `code`, `access_token`, `refresh_token` from URLs, breadcrumbs and transactions. Open: session replay URLs, path tokens (`/invite/[token]`), verify-on-click. |
| L2 | Open | Zod at the public auth actions' boundary. |
| L3 | Fixed | `scripts/sync-all-email-verifications.ts` deleted. |
| L4 | Partly | `registerUser` no longer calls the paginated lookup; reset and verify still do. Removed by `authUserId`. |

**Owner check before the next production deploy:** look for phantoms squatted before this fix — auth
identities created after a placeholder row with the same address and no `ConsentAudit` trail from the app.
Under the new rule such a row is unclaimed (its session is refused), unless the old adoption path
recorded terms for the squatter, which only a database query can tell.
