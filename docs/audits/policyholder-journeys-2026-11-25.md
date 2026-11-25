# Policyholder journeys: review and challenge (25 November 2026)

**Scope.** Every policyholder journey, walked through the code from the first visit to account deletion: pages, server actions, API routes, components, emails, the proxy and the cron jobs. I read the code and ran probes. Nothing was run against data, because both databases are down (STATUS, 24 Nov). The yardstick is CLAUDE.md's invariants. I edited no product code. The only file written is this report.

**Method and its limits.**
- I read the code at `ac40589`.
- The proxy's redirect decisions were **executed, not inferred**. A throwaway Vitest probe in the session scratchpad (not committed) ran the real `proxy()` with a mocked Supabase session, the same technique as `tests/unit/proxy-step-up-gate.test.ts`. The results are quoted where they are used.
- `SCAN_ALL=1 node scripts/check-i18n-hardcoded.js` passed over the full tree.
- Not exercised: model output, real emails, Stripe, or any rendered page. Wording about what a screen "shows" is derived from the component tree and the copy keys at the cited lines.

**Rule (CLAUDE.md).** Part A ("broken / misleading", gates launch) and Part B ("UX friction", does not gate) are separate backlogs.

---

## Part A: Broken or misleading (gates launch)

### A1. Anyone can take over an account an agent pre-created, by signing up first with that person's email
- **Journey:** 1 (signup), 3 (a policy an agent uploaded), 7 (agent invitation).
- **What happens:**
  - An agent adds a customer by email. This creates a password-less "phantom" `User` row and attaches policies to it (`lib/services/customer.service.ts:359-370`, `app/(protected)/agent/actions.ts:1046-1230`).
  - Anyone who knows that email address and signs up first gets that row. `registerUser` finds the existing row by email and adopts it: it rewrites `name`, `roles` and `preferredLanguage`, then signs the visitor in (`app/auth/actions.ts:237-256`, `:355-365`).
  - Supabase has no auth user for a phantom, so `signUp` succeeds. Supabase's own "Confirm email" is **off** in production (`docs/status-archive-2026-07.md:151`, `docs/operations/DEMO_DEPLOY_RUNBOOK.md:93`), so the password sign-in works at once.
  - The app's own verification gate is a flag that defaults to off: `auth.enforce_email_verification` has `defaultValue: false` (`lib/flags/registry.ts:156-166`, `lib/auth-helpers.ts:109-116`).
  - The visitor lands in a wallet holding the real customer's agent-uploaded policies.
  - The same autoconfirm explains a second symptom. `getSignupCheckpointState` counts `supabaseUser.email_confirmed_at` as "verified" (`app/auth/signup/confirmation/actions.ts:20`). In production the «Επαλήθευση email» card on the confirmation page therefore never appears, and nothing ever asks a new user to verify.
- **Why it matters:** this discloses a policyholder's insurance documents (possibly with health data) to whoever registers their address first. It is also an account-ownership defect: the real person later finds their account owned by someone else.
- **Fix:**
  1. In `app/auth/actions.ts`, adopt an existing row **only** if (a) a valid, unconsumed invite `token` was presented and `invite.inviteeEmail` equals the email, or (b) the address is verified.
  2. Otherwise create no session over that row: send the verification link, and do the merge in `app/auth/verify-email/actions.ts` once the link is clicked.
  3. In `app/auth/signup/confirmation/actions.ts`, base `verified` on `dbUser.emailVerified` alone.
  4. Decide whether `auth.enforce_email_verification` should be on in production.
  5. Add a guard test: "signup over a phantom without token or verification creates no session".
- **Effort:** M.

### A2. The paid funnel ends in «Δοκιμάστε ξανά» on a deployment that cannot take money
- **Journey:** 1 (pricing → signup) and 9 (plan and billing).
- **What happens:** paid checkout is deliberately refused on non-live Stripe keys: `createCheckoutSession` throws `CHECKOUT_UNAVAILABLE` (`lib/billing.ts:63-64`). Only the signed-in public pricing card knows this (`components/pricing/PricingCard.tsx:126-136`). Every other step of the path ignores it:
  1. **Anonymous visitors** have the refusal stripped. `plan={session ? plan : { ...plan, checkoutUnavailableReason: undefined }}` (`app/(public)/pricing/PricingPageClient.tsx:380-386`) shows a live button, which sends them to `/auth/signup?plan=ph-pro…` (`:185-191`).
  2. **The confirmation page** promises «Το πλάνο σας … Θα ενεργοποιηθεί μετά τα πρώτα βήματα.» (`app/auth/signup/confirmation/page.tsx:144`) and shows the trial disclosure (`:51-55`).
  3. **The home page** then shows `CarriedPlanCard` with «Ενεργοποίηση {plan}». It calls `/api/v1/billing/checkout` and, on refusal, says «Δεν ήταν δυνατή η έναρξη της πληρωμής. Δοκιμάστε ξανά.» (`components/monetization/CarriedPlanCard.tsx:36,47,102`).
  4. **Every in-app upgrade door behaves the same way.** `UpgradeModal` shows live buttons and toasts «Η μετάβαση στην πληρωμή απέτυχε. Δοκιμάστε ξανά.» (`components/monetization/UpgradeModal.tsx:50,147-165,247-279`). `/upgrade` and `/account/plan` go through `upgradeSubscription` and return «Αποτυχία έναρξης της πληρωμής» (`app/(protected)/account/actions.ts:50-68`).
  5. None of these reads `publicCheckoutAvailability()`.
- **Why it matters:** the person is promised activation, offered a trial, and told to retry something that cannot succeed. Every paywall in the product (deep analysis, sharing, monitoring, Q&A) ends here. This is the "seam between two changes" class that CLAUDE.md's journey rule exists for.
- **Fix:**
  - Expose `publicCheckoutAvailability()` to the client through `getClientPlanFacts()` (it already feeds `PlanFactsProvider`).
  - In `UpgradeModal`, `CarriedPlanCard`, `/upgrade`, `PlanSection` and the confirmation plan card, replace the buy button with the same `CHECKOUT_UNAVAILABLE` sentence the pricing card uses, and drop «Θα ενεργοποιηθεί…».
  - Map the `CHECKOUT_UNAVAILABLE` error code to that sentence, never to «Δοκιμάστε ξανά».
  - Decide whether anonymous visitors should see the notice too. The "the public site never says a door is closed" decision is what creates this dead end two screens later.
  - Add a guard test that every `fetch("/api/v1/billing/checkout")` / `upgradeSubscription` caller reads availability.
- **Effort:** M.

### A3. The upgrade modal sells a plan that does not unlock the feature, and claims «Πιο δημοφιλές»
- **Journey:** 5, 6 and 9 (any paywall).
- **What happens:**
  - `UpgradeModal` always offers two buttons, «Συνέχεια με Family» and «Ξεκινήστε με Plus — {price}» (`components/monetization/UpgradeModal.tsx:247-279`), whatever feature it was opened for.
  - Deep analysis is Family-only. The orchestrator blocks free and Plus with `free_tier_ai_locked` (`lib/services/analysis/policy-analysis-orchestrator.service.ts:640-655`). So from the «Κατανόηση ασφαλιστηρίου» paywall a person can buy Plus and stay locked out.
  - The modal's tag «Προτείνεται · Πιο δημοφιλές · Καλύτερη αξία» (`:40,213`) states a popularity fact. With zero real users it is untrue, and it has no `docs/content/CLAIMS.md` row.
  - `CarriedPlanCard` says «Ενεργοποιήστε το για πλήρη ανάλυση AI…» for **either** carried plan (`components/monetization/CarriedPlanCard.tsx:44`), including Plus, which has no full analysis (`lib/pricing/public-pricing-content.ts:166-171`). Its title «Το πλάνο που επέλεξες σε περιμένει» (`:40`) is also in the informal register D-V10 retired.
- **Why it matters:** this is a purchase decision made on a false premise. It is the exact class PW-CLAIMREG-01 was queued for.
- **Fix:**
  - In `UpgradeModal`, render the Plus button only when `tierUnlocks("plus", FEATURE_GATES[featureKey])`.
  - Delete «Πιο δημοφιλές» (keep «Προτείνεται»).
  - Make `CarriedPlanCard`'s body per plan, read from the plan's claims rather than one sentence.
  - Formal register in the title.
- **Effort:** S.

### A4. Free and Plus customers are told their analysis is "not yet" done, forever
- **Journey:** 2, 4, 5, 6.
- **What happens:**
  - On free and Plus, upload runs only `extractBasicSummary`. It never writes `lastAnalyzedAt` (`lib/services/analysis/policy-analysis-orchestrator.service.ts:473-486`; the only writers are `:3510` and the merge at `lib/services/policy.service.ts:722`). The deep run is refused for these tiers (`:640-655`).
  - Every such policy therefore reads, permanently:
    - on the home row: «Η ανάλυση δεν έχει ολοκληρωθεί» (`app/(protected)/dashboard/PolicyholderHome.tsx:996`, `lib/i18n/translations/el.ts:23`);
    - in the home facts: «{count} δεν έχουν αναλυθεί» (`lib/dashboard/portfolio-summary.ts:97`, `el.ts:2788-2789`);
    - on `/protection`: «Δεν έχει διαβαστεί ακόμη από τους ελέγχους μας.» (`el.ts:1959`);
    - in the gap tally: «Δεν έχουμε ελέγξει ακόμη κανένα ασφαλιστήριο» (`el.ts:2802`).
  - The same wording is used for a consent-blocked or quota-blocked policy (an agent upload over an owner without consent), where nothing will complete either.
- **Why it matters:** "not yet" promises a completion the code will never perform. The customer waits, re-uploads or contacts support. It is also how a cheaper plan reads as a broken product.
- **Fix:**
  - Give the row a third state. Where `!canRunDeepAnalysis(tier)` and the basic summary completed, say what was done («Διαβάστηκαν τα βασικά στοιχεία· ο έλεγχος κενών περιλαμβάνεται στο Family»).
  - Where `acordData.processingErrorCode` is `AI_CONSENT_REQUIRED` / `TOKEN_LIMIT_BLOCKED`, name the block.
  - Drop «ακόμη» from `el.ts:1959,2802` when the tier cannot run it.
  - Files: `PolicyholderHome.tsx:996`, `lib/dashboard/portfolio-summary.ts` (split `neverAnalysed` into `notInPlan` / `blocked` / `pending`), `lib/protection/coverage-status.ts` (`never_analysed` reason), `el.ts`/`en.ts`.
- **Effort:** S–M.

### A5. The add-policy screen marks «Ανάλυση κάλυψης» done on a timer, then offers it as a paywalled button
- **Journey:** 2 (waiting, then the outcome).
- **What happens:**
  - While polling, `AddPolicyClient` ticks four steps by elapsed seconds, not by state: `analyzingStepIndex` gives 0 before 5 s, 1 before 15 s, 2 before 40 s, then 3 (`components/wallet/AddPolicyClient.tsx:72-77,502-503`). After 40 s it shows «Ανάλυση κάλυψης...» and «Δημιουργία πληροφοριών...» as done or active (`el.ts:1451-1454`), whatever the server is doing.
  - At upload only the basic extraction runs (`lib/services/policy.service.ts:479-560`).
  - The success screen then makes «Κατανόηση ασφαλιστηρίου» the primary button (`AddPolicyClient.tsx:580-587`, `el.ts:2564`). On free and Plus that creates a `blocked` run row on every click (`orchestrator:641-653`) and opens the upgrade modal, which then hits A2.
- **Why it matters:** the screen states that coverage was analysed when it was not. The first real action after the first upload is a dead end.
- **Fix:**
  - Drive the stepper from `getPolicyAnalysisStatus`: show only "uploaded → reading", and drop the coverage and insights steps on this screen.
  - For tiers without deep analysis, make «Δείτε το ασφαλιστήριο» the primary button and show the deep analysis as an inline «περιλαμβάνεται στο Family» line (once A2 is fixed).
  - Do not create a run row for a tier-blocked request: check `canRunDeepAnalysis` in `runPolicyAnalysis` (`app/(protected)/wallet/actions.ts:1884`) before `createRun`.
- **Effort:** S.

### A6. The home renders an all-clear over an empty or never-assessed wallet
- **Journey:** 4 (empty wallet, Free/Plus portfolio, consent not given).
- **What happens:**
  - The `#prevention` section always renders `AttentionList` (`PolicyholderHome.tsx:1126-1185`). With no items, the list shows a `ShieldCheck` chip and «Τίποτα δεν χρειάζεται την προσοχή σας αυτή τη στιγμή» (`components/dashboard/home/AttentionList.tsx:114-122`, `el.ts:2854`).
  - This happens with zero policies, and with policies nothing has assessed. In the second case the same card's tally says «Δεν έχουμε ελέγξει ακόμη κανένα ασφαλιστήριο — δεν υπάρχει τι να μετρηθεί.» (`el.ts:2802`) directly above the all-clear.
  - The body's hedge («Με βάση τα ασφαλιστήρια…», `el.ts:2855`) does not rescue a title that reassures over nothing.
  - `tests/unit/all-clear-honesty.test.ts` does not cover this component.
- **Why it matters:** this is the CLAUDE.md invariant ("absence of a detected problem … must never render as reassurance"), on the first screen, for exactly the people least protected.
- **Fix:**
  - Pass `portfolioInput.assessed` to `AttentionList`.
  - When `assessed === 0`, render the tally's honest line and no empty-state chip. When `hasPolicies === false`, hide the card.
  - Make the empty title name its denominator («Στα {n} ασφαλιστήρια που ελέγξαμε δεν βρήκαμε κάτι ανοιχτό»).
  - Add the component, with an empty-wallet probe, to `all-clear-honesty.test.ts`.
- **Effort:** S.

### A7. The wallet empty state claims "AI extracts gaps" and "EU servers"
- **Journey:** 2 and 5 (first upload).
- **What happens:**
  - «Ανεβάστε ένα PDF και η AI εξάγει καλύψεις, κενά και ημερομηνίες ανανέωσης.» (`el.ts:1086`) is false twice:
    - gaps come from rules, never from the model (CLAUDE.md, "Rules decide a coverage gap");
    - free and Plus get no gap detection from a PDF at all (A4).
  - The trust line beneath it, «Κρυπτογράφηση AES-256 · Διακομιστές στην ΕΕ · GDPR» (`el.ts:1088`), sits at the moment of upload. The document then goes to a model provider with no regional endpoint and no zero-retention setting (`docs/audits/AI_PROVIDER_DATA_FLOW.md` §3, lines 59-76).
  - The AI-consent modal names no provider and no location (`el.ts:87`).
- **Why it matters:** this is a processing-location claim, read at the point of consent, that the code does not support. It is also a feature claim most plans do not get.
- **Fix:**
  - Rewrite `wallet.emptyState.benefit` to «…διαβάζουμε τα στοιχεία και τις ημερομηνίες του».
  - Change the trust line to what is true («Αποθήκευση στην ΕΕ»), or remove it.
  - Add the provider and location (or a link to `/subprocessors`) to `common.aiConsentBody`.
  - Add rows in `docs/content/CLAIMS.md`.
- **Effort:** S.

### A8. A questionnaire the advisor sends the customer opens their dashboard instead
- **Journey:** 7 and 8.
- **What happens:**
  - `sendQuestionnaire` notifies the **policyholder** with `relatedObjectType: "questionnaire"` (`app/(protected)/agent/actions.ts:1781-1797`).
  - That type resolves to `/tasks/{id}` (`lib/notifications/links.ts:79-80`). `/tasks/[id]` is the customer's answer form (`app/(protected)/tasks/[id]/page.tsx:27-31`).
  - The proxy owns `/tasks` as `agent` (`proxy.ts:73`). **Probe:** a policyholder session at `/tasks/abc` returns `307 → /dashboard`.
  - The bell, the email and the inbox all lead nowhere.
  - Root cause: `docs/transformation/SURFACES.md:295` classifies `/tasks/[id]` as "Agent task detail". `tests/unit/route-ownership-surfaces.test.ts` enumerates SURFACES.md, so the guard enshrines the bug.
- **Why it matters:** the one advisor-to-customer task that collects needs data cannot be answered. The message («Απαντήστε το για να εντοπίσουμε κενά…») asks for something the product then blocks.
- **Fix:**
  - Add `["/tasks/*", "policyholder"]` to `ROUTE_OWNERSHIP` (the page already enforces recipient ownership); a shared owner would also work.
  - Correct SURFACES.md.
  - Add a link-reachability test: every `notificationActionPath` type resolves to a path the recipient's role can reach.
- **Effort:** S.

### A9. «Ξεχάσατε τον κωδικό» in Settings bounces to the dashboard, and an OAuth account can never set a password
- **Journey:** 9 (account security).
- **What happens:**
  - Settings → Security links to `/auth/forgot-password` (`components/settings/sections/SecuritySection.tsx:86-93`).
  - The proxy sends every signed-in visitor on `/auth/*` (except verify-email and confirmation) to their home (`proxy.ts:391-398`). **Probe:** `/auth/forgot-password` returns `307 → /dashboard`. So does `/auth/reset-password?token=…` when the email link is opened in a browser that is still signed in.
  - «Αλλαγή κωδικού» requires the current password (`app/(protected)/account/security-actions.ts:99-103`). A Google-signup account has none. It cannot change, set or reset its password from inside the app.
- **Fix:**
  - Exempt `/auth/reset-password` and `/auth/forgot-password` in `proxy.ts:391-398`, as is already done for verify-email.
  - Better: replace the Settings link with an in-app "send me a reset code" that uses the paginated OTP route (`app/api/auth/reset-password/route.ts`), and add "set a password" for accounts with no password identity.
- **Effort:** S.

### A10. With passkeys enabled, a person with an enrolled passkey gets an infinite redirect loop
- **Journey:** 1 (sign-in). Flag-gated (`PASSKEYS_ENABLED=1`).
- **What happens:** **Probe** with a passkey claim and no step-up cookie:
  ```
  /wallet → /auth/step-up?callbackUrl=/wallet → /dashboard → /auth/step-up?callbackUrl=/dashboard → /dashboard …
  ```
  - `proxy.ts:424-427` sends the person to step-up.
  - `proxy.ts:391-398` sends any signed-in person on `/auth/*` back to the dashboard, step-up included.
  - `tests/unit/proxy-step-up-gate.test.ts:95-96` asserts only that the second hop is not `/auth/step-up?callbackUrl=%2Fauth`, which is true of the loop.
- **Fix:**
  - Exempt `/auth/step-up` from the signed-in redirect.
  - Make the test follow the chain and assert it terminates on `/auth/step-up` with a 200.
- **Effort:** S.

### A11. The link-based password reset fails for any account past the first 50
- **Journey:** 1 and 9 (recovery).
- **What happens:**
  - `resetPasswordWithToken` resolves the auth user through a private `findSupabaseUserIdByEmail` that calls `listUsers()` without pagination (`app/auth/actions.ts:84`).
  - Past Supabase's default page it answers «Δεν βρέθηκε λογαριασμός για αυτό το αίτημα επαναφοράς.»
  - `lib/supabase/admin.ts:17-23` documents exactly this defect and offers the paginated `getSupabaseAuthUserByEmail`; this caller was never moved to it.
  - The same unpaginated call in `app/auth/verify-email/actions.ts:71` silently skips marking the Supabase user confirmed.
- **Fix:** replace both with `getSupabaseAuthUserByEmail`, and add a guard test that no bare `listUsers()` call exists outside `lib/supabase/admin.ts`.
- **Effort:** S.

### A12. An agent can put policies into a real person's wallet without that person ever accepting
- **Journey:** 3 (an agent-uploaded policy) and 7 (the relationship).
- **What happens:**
  - `addCustomer` creates a `pending_activation` relationship to any existing account by email. It is explicitly "never unilaterally 'active' … not consent from that person" (`lib/services/customer.service.ts:408-424`).
  - `addPolicyForCustomer` accepts **any** non-ended relationship (`app/(protected)/agent/actions.ts:1048-1057`). It writes the policy with `ownerUserId: customerId` and grants the agent `manage` (`:1225-1229`).
  - The customer's quota counts every owned row (`lib/subscription-limits.ts:47-49`). An unsolicited agent can therefore fill a free account's 3 slots, and the customer's own upload then hits the policy limit.
  - The home shows «Συνδεδεμένος: {name}» for the pending relationship (`PolicyholderHome.tsx:172-180,1245`; `el.ts:2835`).
  - There is no accept or decline step anywhere on the policyholder side. The only acceptance doors are the invite link and the typed code; `/agent` offers only "disconnect".
- **Why it matters:** documents the person did not provide appear in their wallet, consume their plan, and are attributed to an "advisor" they never chose. The design comment says acceptance is required; the write path does not enforce it.
- **Fix:**
  - For an activated account (`isActivatedAccount`), require `relationship.status === "active"` before `addPolicyForCustomer` writes into it. Keep the pending path for phantoms only.
  - Exclude agent-created policies on an unaccepted relationship from `canUserAddPolicy`.
  - On the home and `/agent`, show a pending relationship as «Ο/Η {name} ζήτησε να σας συνδέσει» with **Αποδοχή / Απόρριψη**. Accept sets `active`; decline calls `terminateRelationship`.
- **Effort:** M.

### A13. Deleting a policy can orphan its PDF, and the owner's notice prints placeholder identity
- **Journey:** 5 (delete).
- **What happens:**
  - `deletePolicy` calls `deleteFile` for each document, **ignores its boolean result**, then hard-deletes the row (`app/(protected)/wallet/actions.ts:1507-1521`). `deleteFile` returns `false` on a storage error (`lib/storage.ts:202-205`). A failed storage delete leaves a personal-data object no export or erasure can reach, which is the case CLAUDE.md's discard rule forbids ("a failed storage delete keeps the row").
  - The owner's «Ένα ασφαλιστήριο διαγράφηκε» notice interpolates the raw columns: `Το ασφαλιστήριο ${policy.policyNumber} (${policy.insurerName})` (`:1587`). Deleting a failed upload, the most common reason to delete, puts `__PENDING_EXTRACTION__` / `Unknown Insurer` into it.
  - In production the outbound boundary scrubs this to «Το ασφαλιστήριο διαγράφηκε από το πορτοφόλι σας.», which tells the owner nothing about **which** policy (`lib/wallet/policy-identity.ts:195-213`). In dev and test `assertRenderableText` throws after the row is already gone (`:327-337`).
  - The grantee notice two lines above already uses `policyLabel` correctly (`:1568`).
- **Fix:** collect the `deleteFile` results and abort, keeping the row, if any is `false`, as `lib/services/policy-discard.ts` does. Build the owner message with `policyLabel(policy, branchLabel)`.
- **Effort:** S.

### A14. The data export omits what was read from the documents, and the documents themselves
- **Journey:** 9 (data export).
- **What happens:** `buildUserDataExportPayload` selects policy columns and document **metadata** only (`lib/services/compliance.service.ts:146-171`). Not included:
  - `acordData`: insured persons, beneficiaries, vehicle, coverages and, on health policies, health data, the bulk of what the product holds about the person;
  - the uploaded files, or links to them.
- **Why it matters:** an Art. 15/20 request answered without the personal data the service actually processes.
- **Fix:** add `acordData` (scrubbed through `scrubRenderableText` where it renders prose). Add a `documents[].downloadUrl` minted through the existing authorised document endpoint with the export's TTL. Extend `tests/unit/gdpr-data-export-routes.test.ts`.
- **Effort:** M.

### A15. A person who asked to delete their account keeps getting "we miss you" emails
- **Journey:** 8 and 9.
- **What happens:**
  - `deleteAccount` only creates a `deletionRequest` for review (`app/(protected)/account/actions.ts:137-197`).
  - Nothing in `suppressedChannels` (`lib/notifications/dispatch.ts:150-167`), the churn job (`lib/services/churn-prevention.service.ts:46-86`, which targets exactly the newly inactive), the drip or the digest checks for an open deletion request.
- **Fix:** in `suppressedChannels`, treat an open `deletionRequest` as "all non-transactional channels off", or have `deleteAccount` set the cadence off switch (`maxPerDay: 0`) and `cancelDeletionRequest` restore it. Add a test.
- **Effort:** S.

### A16. Every Google/LinkedIn sign-in pushes the person into the Brevo users list without a recorded basis
- **Journey:** 1 (OAuth).
- **What happens:**
  - `app/auth/callback/route.ts:226-236` calls `createBrevoContact` with `BREVO_LIST_ID_USERS` on **every** OAuth login.
  - Email signups never do: their `marketingConsent` is hard-coded `"false"` (`app/auth/signup/SignupForm.tsx:213`).
  - The OAuth path collects no marketing consent.
- **Fix:** remove the call. Sync to Brevo only from a recorded marketing consent, through one path for both signup methods. If the list is transactional-only, document that in `docs/legal/` and rename it.
- **Effort:** S.

### A17. A premium that was never read prints as «0,00 €»
- **Journey:** 5 (wallet list and policy page). Still open: STATUS risk #4.
- **What happens:**
  - The desktop table computes `toNumber(...) ?? toNumber(policy.premiumAmount) ?? 0` and formats it as currency (`lib/wallet/document-insights.ts:72-79`).
  - The policy page does `Number(policy.premiumAmount?.toString() || 0)` (`components/wallet/PolicyDetailsClientView.tsx:269-273`).
  - The upload path stores 0 for an unread premium.
- **Fix:** route both through the "left out" rule the wallet total already uses (STATUS, Done). Render «Δεν διαβάστηκε το ασφάλιστρο» via `lib/wallet/unreadable-value.ts`.
- **Effort:** S.

### A18. An existing user who receives an invitation cannot accept it, and is told so in English
- **Journey:** 7 (agent invitation; also family invites).
- **What happens:**
  1. A signed-out visitor on `/invite/{token}` for an agent or family invite is redirected straight to signup (`app/(public)/invite/[token]/page.tsx:63-65`). The advisor-direction invite offers sign-in; this one does not.
  2. An existing account then gets Supabase's raw English message ("User already registered") from `registerUser` (`app/auth/actions.ts:231`).
  3. The «Έχετε ήδη λογαριασμό; Σύνδεση» link carries no `callbackUrl` (`app/auth/signup/SignupForm.tsx:330-334`), so after signing in the invite is never redeemed.
  4. The relationship stays `pending_activation`, and the family member never joins.
- **Fix:**
  - On `/invite/[token]`, when `inviteeEmail` already has a `User` row with a password identity, redirect to `/auth/signin?callbackUrl=/invite/{token}`.
  - Map Supabase signup errors to bilingual copy, as signin already does (`app/auth/signin/page.tsx:183-197`).
  - Carry `callbackUrl` on the signup page's sign-in link.
- **Effort:** S.

### A19. No policy can be stored without consenting to AI processing (refer to counsel)
- **Journey:** 2 and 3 (consent).
- **What happens:**
  - `/wallet/add` refuses to submit until AI consent is recorded (`components/wallet/AddPolicyClient.tsx:147-152`). The onboarding uploader does the same (`components/onboarding/protection-profile/UploadScreen.tsx:127-135`).
  - «Όχι τώρα» simply closes the modal; there is no store-only path.
  - The document gate itself only needs consent for its middle-band model call (`lib/ingestion/document-gate.ts:560-568`), so storage without AI is technically possible.
- **Why it matters:** making the core service (a document wallet) conditional on Art. 9 AI consent is an Art. 7(4) "freely given" question. This is legal exposure, not a style preference, and is flagged for counsel rather than adjudicated here.
- **Fix:**
  - Offer «Αποθήκευση χωρίς ανάλυση».
  - Store through `ingestPolicyDocument` with the model arm disabled. A middle-band document is held, not classified by a model.
  - Leave the policy `unread` with manual fields.
  - The wallet then says why it is unread.
- **Effort:** M.

### A20. The add-policy path picks the user's language from stale metadata, defaulting to English
- **Journey:** 2 and 8.
- **What happens:**
  - `createPolicy` uses `user.user_metadata?.language || 'en'` (`app/(protected)/wallet/actions.ts:128`). Every other path uses `resolveUserLanguage(dbUser.preferredLanguage)`.
  - The value drives `runBackgroundAnalysis`, and with it the failure and blocked notifications (`lib/services/policy.service.ts:482,521`).
  - A user who switched language in the app (that writes `preferredLanguage` only), or whose metadata lacks the key, gets these in the wrong language.
- **Fix:** one line. Read `preferredLanguage` from the `dbUser` row already loaded at `:97`.
- **Effort:** S.

---

## Part B: UX friction (does not gate)

### B1. Signup → onboarding: a long questionnaire before the first upload, contradictory progress, and "skip" that does not skip
- **What happens:**
  - The confirmation page says «Βήμα 2 από 6» (`app/auth/signup/confirmation/page.tsx:133`) and «Θα χρειαστεί περίπου 2 λεπτά. Θα δεις AI ανάλυση…» (`:120`, informal «δεις»).
  - Onboarding then restarts at «Βήμα 1 από 10»: 10 counted questions plus up to 4 conditional ones (`lib/onboarding/protection-profile/steps.ts:46-80`, `lib/services/protection-profile/vocabulary.ts:45-56`). The map, the upload and the advisor screens follow.
  - The upload, the thing the empty states sell, is screen 15–18.
  - «Παράλειψη προς το παρόν» pushes `/dashboard` (`page.tsx:239-245`), which immediately `redirect("/onboarding")` because nothing recorded the skip (`PolicyholderHome.tsx:293-302`, `lib/services/protection-profile/state.ts:88-95`).
- **Fix:**
  - Delete the step counter on the confirmation page, or merge the page into onboarding (see Challenge).
  - Make «Παράλειψη» call `skipProtectionProfile()`.
  - Offer the upload first for intents «organise» / «understand_cover».
  - Formal register throughout.
- **Effort:** S (copy, skip) / M (reorder).

### B2. The home's one primary action can be permanently taken by an old policy, with no way to retire it
- **What happens:**
  - Any policy whose recorded end date has passed puts «Έχετε ανανεωτήριο;» in the next-step banner (`PolicyholderHome.tsx:957,1004-1010`). That includes one the customer let lapse, cancelled, or replaced with another insurer.
  - The policyholder cannot mark a policy as ended, not renewed or replaced: `EditPolicyForm` has no status field (`components/wallet/EditPolicyForm.tsx:124-248`). The only way out is to delete the history.
  - The body has a grammar error at count 1: «Σε {count} ασφαλιστήρια…» reads «Σε 1 ασφαλιστήρια» (`lib/i18n/policyholder-flow.ts:11`; en `:30` «for 1 policies»).
- **Fix:**
  - Add «Δεν ανανεώθηκε / Αντικαταστάθηκε από…» on the policy page. Record it in `acordData.lifecycleNote` and exclude such policies from `endedPolicies`.
  - Show the expired banner only for policies ended within the last N days.
  - Add singular and plural keys.
- **Effort:** M.

### B3. «Ζητήστε προσφορά ανανέωσης» is offered to people with no advisor, and goes nowhere
- **What happens:**
  - The button renders for every owner (`components/wallet/PolicyDetailsClientView.tsx:1118,1206`).
  - With no advisor holding a grant, the request is logged and the toast says «…κανένας σύμβουλος δεν έχει πρόσβαση … Κοινοποιήστε το για να λάβετε προσφορά.» (`el.ts:699`; `app/(protected)/wallet/actions.ts:768-775`).
  - Sharing is Family-only, so free and Plus users reach a paywall, then A2.
  - The upload success screen's «Κοινοποίηση στον σύμβουλο» (`AddPolicyClient.tsx:590-597`) has the same problem.
- **Fix:** render the button only when `resolvePolicyAdvisors(policy).length > 0`. Otherwise show «Συνδέστε τον σύμβουλό σας» to `/agent`, with the plan line where applicable.
- **Effort:** S.

### B4. Quota is discovered after the work, not before it
- **What happens:**
  - The home computes `standaloneUpgrade` and never renders it: dead code (`PolicyholderHome.tsx:630-637`). A free user at 3 of 3 sees «Προσθήκη ασφαλιστηρίου» everywhere.
  - On `/wallet/add` they choose a file, possibly consent to AI, submit, and only then get `POLICY_LIMIT_REACHED` (`AddPolicyClient.tsx:176-181`).
  - In onboarding the limit message is discarded. `uploadOnboardingPolicy` returns `{ success:false, error }` with no `gate` (`app/onboarding/actions.ts:141-147`), and `UploadScreen` shows the generic upload failure (`UploadScreen.tsx:101-108`).
  - A `needs_review` row (a document that is not a policy) stays in the wallet and consumes a slot (`UploadScreen.tsx:77-83`).
- **Fix:**
  - Pass `canUserAddPolicy` to `/wallet/add` and to the home add buttons; at the limit, show «3/3 — …» before any file is picked.
  - Return `{ code: "POLICY_LIMIT_REACHED" }` from onboarding and render it.
  - Offer «Διαγραφή» on the needs-review outcome.
  - Delete the dead `standaloneUpgrade`.
- **Effort:** S.

### B5. Three uploaders with three behaviours (see Challenge C2)
- **What happens:**
  - `/wallet/add`: one file, a review screen, then a manual «Κατανόηση ασφαλιστηρίου».
  - The wallet's batch modal: `/api/policies/extract`, then `batch-create` (`components/wallet/BatchUploadModal.tsx:152,378`).
  - Onboarding: `uploadOnboardingPolicy`, then a synchronous reading (`app/onboarding/actions.ts:136-216,290-395`).
  - Each has its own consent handling, its own quota handling and its own failure copy.
- **Fix:** one client uploader component over the single server path. **Effort:** M.

### B6. «τα στοιχεία χρειάζονται έλεγχο» with no way for the policyholder to complete the check
- **What happens:**
  - Every analysed policy's home row reads «Ανάγνωση AI · τα στοιχεία χρειάζονται έλεγχο» (`lib/i18n/policyholder-flow.ts:20`; `PolicyholderHome.tsx:996`).
  - `confirmPolicyReview` is agent-only (`app/(protected)/wallet/actions.ts:401`), and editing does not clear the caveat.
  - Editing the summary keeps the model's `summaryLanguage` tag, and "the tag wins" (`lib/wallet/summary-language.ts:58-62,95`). Greek typed over an English model summary is shown as a language mismatch, with "re-analyse" as the remedy.
- **Fix:**
  - Let the owner confirm («Έλεγξα τα στοιχεία»), recorded separately from agent verification.
  - Re-tag `summaryLanguage` from `detectSummaryLanguage` when `updatePolicy` writes `coverageSummary`.
- **Effort:** S–M.

### B7. One page, three names; recommendations open the wrong page; a label that reads like an offer
- **What happens:**
  - `/recommendations` is «Ενέργειες» in the nav (`el.ts:238`), «Λάβετε προτάσεις» as a quick action (`el.ts:2955`) and «Δείτε τις προτάσεις μου» on the preventive card (`el.ts:2960`).
  - «Λάβετε προτάσεις» in platform voice reads like insurance proposals, which PW-VOICE-01 / IDD watches.
  - Recommendation notifications open `/protection`, not `/recommendations` (`lib/notifications/links.ts:85-86`).
  - «Ρυθμίστε υπενθυμίσεις» opens settings (`PolicyholderHome.tsx:1070`), while the nav's «Υπενθυμίσεις» opens the feed.
- **Fix:** one label («Ενέργειες»); open `/recommendations#{id}` from the notification; rename the quick action «Ρυθμίσεις υπενθυμίσεων». **Effort:** S.

### B8. A 404 inside the app sends the user to the marketing site
- **What happens:** `app/not-found.tsx` links «Αρχική · Home» to `/`. A signed-in person who follows an old reminder for a policy they deleted lands on a 404 whose only button leaves the app.
- **Fix:** add `app/(protected)/not-found.tsx` linking `/wallet` and `/dashboard`. **Effort:** S.

### B9. Family members: the home and the wallet disagree about what they hold
- **What happens:**
  - `/wallet` lists the family's non-private policies (`app/(protected)/wallet/page.tsx:127-139`).
  - The home counts only owned rows (`PolicyholderHome.tsx:166-173`). A member with no policies of their own is sent to onboarding (`:293-302`) and then told the wallet is empty.
- **Fix:** include memberships in `shouldEnterProtectionOnboarding`'s count and in a home "shared with you" row. **Effort:** S–M.

### B10. Two emails on day 7 for a new user who never came back
- **What happens:** the drip's day-7 email (cron 09:00; `lib/services/engagement-drip.service.ts:154-222`) and the churn day-7 email (cron 11:00; `lib/services/churn-prevention.service.ts:82-86`, a 6–8-day window) both fire. A weekly digest can join them.
- **Fix:** make churn skip users younger than 14 days, or let the drip own days 0–14. **Effort:** S.

### B11. A session that expires mid-upload reads as «Η προσθήκη ασφαλιστηρίου απέτυχε»
- **What happens:**
  - `createPolicy` throws `new Error("Unauthorized")` (`app/(protected)/wallet/actions.ts:93-98`). Next masks server-action errors in production, so the client's mapper (`AddPolicyClient.tsx:216-219`) sees no "Unauthorized" and shows the generic line. Retrying fails the same way.
  - The onboarding actions call `getAuthenticatedUser()` and redirect mid-upload, losing the chosen file.
- **Fix:** return `{ error: "UNAUTHORIZED" }` (as `uploadPolicyDocument` does), and map it to «Η σύνδεση έληξε — συνδεθείτε ξανά» with a sign-in link carrying `callbackUrl`. **Effort:** S.

### B12. Auth emails and messages that ignore the reader's language
- **What happens:**
  - The OTP reset email is Greek-only (`app/api/auth/reset-password/route.ts:68-83`).
  - `registerUser` returns the English «Account created but auto-login failed…» (`app/auth/actions.ts:361`).
  - `updateUserPassword` returns "Failed to update password" (`:523-536`).
  - `resendVerificationEmail` returns the provider's raw error (`:416`).
- **Fix:** bilingual at source, like `authErr`. **Effort:** S.

### B13. Onboarding reads Family documents inside a server action with no explicit time budget
- **What happens:**
  - `triggerOnboardingAnalysis` runs `createAndExecuteRun` inline (`app/onboarding/actions.ts:370`).
  - `/onboarding` has no `maxDuration`, and `vercel.json` raises limits only for API routes.
  - If the platform cuts the function, the client's catch turns it into «queued» (`UploadScreen.tsx:112`). The run stays `running` until `/wallet` (`app/(protected)/wallet/page.tsx:66-80`) or the daily `reap-stale-analyses` cron reaps it. The dashboard is read-only and never does.
  - Unverified at runtime: **check on a preview before relying on it.**
- **Fix:** enqueue (`enqueueAnalysisRun`) and poll, as `runPolicyAnalysis` does, and let the dashboard reap the caller's stale runs too. **Effort:** M.

### B14. The empty home promises a verdict the product removed
- **What happens:** «Ας δούμε πόσο προστατευμένοι είστε» (`el.ts:2807`) invites a protection score. The score was removed in August (`PolicyholderHome.tsx:424-434`).
- **Fix:** «Ας δούμε τι καλύπτουν τα ασφαλιστήριά σας». **Effort:** S.

### B15. No "add policy" on the phone's bottom bar
- **What happens:** the five tabs are home, policies, cover, actions and prevention (`components/shell/AppShell.tsx:112-118`). The product's primary input, the upload, sits two taps deep on mobile.
- **Fix:** add a persistent add action on `/wallet` at ≤430px, or replace «Πρόληψη» with it. **Effort:** S.

---

## Ranked top 15 (impact on a real policyholder ÷ effort)

| # | Finding | Part | Effort |
|---|---|---|---|
| 1 | A1: signup over an agent-created account takes it over (no verification required) | A | M |
| 2 | A8: questionnaire link bounced to `/dashboard` (proxy owns `/tasks` as agent) | A | S |
| 3 | A6: «Τίποτα δεν χρειάζεται την προσοχή σας» over an empty or never-assessed wallet | A | S |
| 4 | A2: every paid door ends in «Δοκιμάστε ξανά» on non-live Stripe; the confirmation page promises activation | A | M |
| 5 | A4: Free and Plus told «δεν έχει ολοκληρωθεί / ακόμη» forever | A | S–M |
| 6 | A3: upgrade modal sells Plus for a Family-only feature; «Πιο δημοφιλές»; the carried-plan card claims full analysis for Plus | A | S |
| 7 | A5: timer-driven «Ανάλυση κάλυψης ✓», then a paywalled primary button that writes a blocked run per click | A | S |
| 8 | A9: Settings «Ξεχάσατε τον κωδικό» bounces; OAuth accounts cannot set a password | A | S |
| 9 | A7: empty state «η AI εξάγει … κενά» + «Διακομιστές στην ΕΕ» at the moment of upload | A | S |
| 10 | A13: delete ignores the storage result (orphaned PDFs); owner notice prints placeholders | A | S |
| 11 | A15: deletion-pending accounts keep getting churn, drip and digest emails | A | S |
| 12 | A18: invited existing users routed to signup, English error, invite never redeemed | A | S |
| 13 | A12: an agent with an unaccepted relationship writes into a real wallet and uses its quota | A | M |
| 14 | A17: «0,00 €» for an unread premium (table and policy page) | A | S |
| 15 | B2: the home's primary banner is permanently taken by an old policy; no "not renewed / replaced" state | B | M |

Next in line: A10 (flag-gated loop), A11, A14, A16, A20, B1, B3, B4.

---

## Challenge: merge, cut or reorder

- **C1. One plan chooser, not five.** `/upgrade`, `/account/plan`, `UpgradeModal`, `CarriedPlanCard` and the public `/pricing` each render plans and start checkout their own way. A2 and A3 exist because only one of them reads `publicCheckoutAvailability()` and only one knows which plan unlocks what.
  - Keep `/account/plan` as the one page.
  - Make the modal a thin "this feature is in {plan}" with a link there.
  - Delete `/upgrade` (it duplicates `/account/plan` via `PricingComparison`).
- **C2. One uploader.** The server already has one door (`ingestPolicyDocument`); the client has three (B5).
  - Build one `PolicyUploader` component: file first, consent and quota resolved before the file is chosen, status-driven progress.
  - Use it in `/wallet/add` (single or multi), the wallet modal and onboarding.
- **C3. Upload before the questionnaire.** The empty states, the home hero and the mobile audit all say "start with the document" (and `/wallet/add` already does).
  - Onboarding asks up to 14 questions first (B1).
  - Reorder to intent → upload → 3 life-context questions. Move the rest into the home's existing «Εξατομίκευση» disclosure (`PolicyholderHome.tsx:1233-1241`), which already hosts the plan card.
- **C4. Cut the signup confirmation page.** In production it never shows its verification card (A1: autoconfirm), its step count disagrees with onboarding, its plan note is untrue (A2), and its "skip" does not skip (B1).
  - Send email signups straight to onboarding.
  - Show "verify your email" as a non-blocking home banner keyed on `dbUser.emailVerified`.
- **C5. One password-reset mechanism.** The sign-in page's inline OTP (paginated, `/api/auth/reset-password`) and `/auth/forgot-password` → link → `/auth/reset-password` (unpaginated, A11) do the same job.
  - Keep the OTP flow and delete the link flow.
  - Point Settings at an in-app "send reset code" (A9).
- **C6. `/protection`, `/recommendations` and `/wellness` overlap.** All three list "things to look at", and the home's attention card and quick actions open them under different names (B7).
  - Make `/recommendations` a lens of `/protection` (`?lens=actions`), as `/protection?lens=risk` already absorbed `/insights/risk-profile`.
  - Notifications deep-link to the item.
- **C7. Pending relationships need a decision screen, not an assumed "connected".** See A12. Today the only accept doors are an invite link that dead-ends for existing users (A18) and a typed code on `/agent`.

---

## Earlier audits: what is fixed and what is still open

Each item was checked against the code at `ac40589`.

**`policyholder-mobile-ux-2026-10-02`**
- P1 «Καλυμμένο» with zero checks: **fixed**. `covered === 0` gives `not_checked: inconclusive` (`lib/protection/coverage-status.ts:381-383`).
- P1 wrong-policy recommendation: **fixed**. Exact `sourcePolicyId` (`lib/wallet/policy-recommendations.ts:5`).
- P1 duplicate / unactionable notifications: **fixed** for pagination and identity scrubbing (`app/(protected)/notifications/page.tsx` `nextCursor`; `actions.ts:127-129,167`). Older unkeyed rows stay separate by design.
- P1 prioritise the current task: **fixed**. Renewal banner first (`PolicyholderHome.tsx:1085`). New issue on top of it: B2.
- P1 document-first intake: **fixed** (`AddPolicyClient.tsx:692` dropzone before `:798` type).
- P2 visible nav labels: **fixed** (`components/shell/AppShell.tsx:112-118`).
- P2 nested cards: **partly fixed** (disclosures). The always-on `#prevention` card remains and carries A6.
- Health-assessment deletion confirmation: **fixed** (`app/(protected)/wellness/WellnessClient.tsx:55`, `PreventionHubClient.tsx:184`).
- Accident-report phone legal label: **not re-verified** (marked "under review" by the 10-21 audit).

**`policyholder-action-flow-2026-10-21`**
- All listed repairs shipped (release record in that document); nothing open.
- The two persona extensions (employer group-cover modelling, evidence-backed natural-language search) are **still not built**.

**`b2c-b2b-full-review-2026-07`, Part B**
- i18n backlog of 94 literals: **closed**. `SCAN_ALL=1` scan passes.
- Roles `.includes()` sweep: agent/admin scope, not re-checked.

**`b2c-maturity-audit-2026-07`**
- Portfolio-level «last updated» on `/wallet` and per-field extraction dates: **still open** (no implementation found in `components/wallet`).

**`b2c-page-audit-2026-07`, missing features**
- Insurance-education help: **done** (guides and `/lexiko` surfaced, per maturity audit).
- Beneficiary-review prompt, annual insurance check-up, claims-preparation checklist: **still open** (none found). These are roadmap, not defects.

**`docs/transformation/QUEUE.md`**
- P1-08 shell defects: **fixed** (scrim `z-[45]`, `AppShell.tsx:468-473`).
- P1-09b cadence controls: **fixed** (`lib/notifications/cadence.ts`, `dispatch.ts:314`).
- P1-10: **done** per queue.
- V2-P1-03 «Καλή εικόνα»: **fixed** (removed; `components/risk-dna/RiskIntelligenceView.tsx:128`).
- T-016d `/coverage`: **fixed** in the proxy.
- PW-ENTITLE-01: **open**. Share route still grants with no `agentCollaboration` check (`app/api/v1/policies/share/route.ts:110-135`); trial-per-customer and free lifetime analysis are not built.
- FREE-UPSELL-SLOT-ANALYSISCARD: **open** (`app/(protected)/wallet/[id]/AnalysisCard.tsx:740` unreachable).
- TOKEN-TOPUP-COPY-FAMILY-DEAD-END: **open** (`AnalysisCard.tsx:45`).
- REFERRAL-CREDITS-COPY: **open but unrendered**. `components/account/Referrals.tsx` is mounted nowhere.
- SUBSCRIPTION-START-EMAIL: **open** (no `trial_will_end` / start handler).
- SELF-SERVE-DOWNGRADE, PAYMENT-METHOD-WITHOUT-PORTAL: **open** (queue; not re-exercised).

**`docs/STATUS.md` top risk #4**
- «0,00 €» for an unread premium: **open** (A17). The «ΑΠΑΙΤΕΙΤΑΙ ΕΝΕΡΓΕΙΑ» copy review was not re-checked.

---

## Not covered

- Rendered pixels, model output quality, real email delivery and Stripe were not covered. `/wellness` and `/protection` were read for state handling only; their prevention audits (Sept–Oct) were not re-done.
- `docs/STATUS.md` was deliberately **not** updated: the caller restricted this run to this file.
- **Before committing any fix**, run the CI guardrails: `audit:api-auth`, `lint`, `type-check`, `verify:migrations` and the i18n/UTF-8 checks.
