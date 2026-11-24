# PW-ASSET-01 Stage 1 — adversarial review

**Reviewed:** 2026-11-24 · branch `claude/founder-skill-install-6qkqyh` (`d78227e`, `479dede`, `1cc6330` over NEW-UI `33f9874`), plus the two uncommitted working-tree changes the coordinator named (`/wallet?view=policies` opens on the flat list; five measurement specs open that URL). Reviewer did not write the series.

**Inputs read:** `PW-ASSET-01.md`, `STEP0.md` (amendment A1), `RESULT.md`, `COPY.md`, `DECISIONS.md` (PW-ASSET-01-D1/D2), `HALTS.md` H-012…H-018, `ASSET-REFRAME-SPEC.md`, `LEXICON.md` row 22, `CLAUDE.md`, the full `git diff origin/NEW-UI...HEAD` (52 files), the six wallet and three home screenshots, the three `wallet-*.json` evidence files, and — outside the diff — `lib/wallet/policy-identity.ts`, `lib/wallet/policy-status-view.ts`, `lib/policy-status.ts`, `lib/wallet/premium-footprint.ts`, `lib/wallet/premium-exclusion-note.ts`, `lib/wallet/unreadable-value.ts`, `lib/wallet/document-insights.ts`, `lib/i18n/format.ts`, `lib/flags/config.ts`, `lib/ingestion/ingest-policy-document.ts`, `lib/services/analysis/policy-analysis-orchestrator.service.ts` (every `action_needed` write), `app/api/policies/extract/route.ts`, `app/(protected)/wallet/actions.ts`, `app/onboarding/actions.ts`, `components/wallet/PolicyCard.tsx`, `components/dashboard/home/ProtectionStatusHero.tsx`, `app/globals.css`, `tests/unit/dashboard-counts-are-doors.test.tsx`, `tests/unit/count-instrumentation-registry.test.tsx`, the guard probes.

**What was run:** the five new asset guards plus `count-instrumentation-registry`, `policy-sentinels-unrenderable`, `asset-subject-single-path`, `all-clear-honesty`, `dashboard-counts-are-doors`, `voice-guards`, `greek-string-inventory`, `severity-never-orders`, `premium-term-semantics`, `guard-inventory`, `policy-authorization-single-path`, `gap-readers-exclude-superseded` — all green (256 tests). The full unit suite (`npx vitest --run tests/unit`): **715 files, 8,054 tests, all passing** (299 s), which confirms RESULT §5's claim. Two scratch scripts against the real modules (`lib/assets/*`, `getPolicyStatusView`, `formatCurrency`, the `el` bundle) produced the reproductions quoted below; no repo file was touched. Playwright was not run (another run was in progress, per the brief).

---

## Part A — broken / misleading (gates shipping)

### CRITICAL

#### C1. A policy whose extraction failed or needs review makes the row green «Σε ισχύ έως …», and nothing on the row says so

- **Where:** `lib/assets/asset-status.ts:92-94` admits any member with `isInForceKey(m.key)` and a readable end date; `IN_FORCE_KEYS` (`lib/wallet/policy-status-view.ts:155`) includes `action_needed`. `resolvePolicyStatusKey` (`policy-status-view.ts:93`) maps **stored** `action_needed` and `incomplete` — the states every failure path of the orchestrator writes (`policy-analysis-orchestrator.service.ts:558, 724, 945, 2985, 3647`, each spreading the previous `acordData` so the plate and envelope survive) and onboarding's failure write (`app/onboarding/actions.ts:404`) — to that same key. The row's notes (`lib/assets/asset-view.ts:139-153`) cover only *ending soon*, *unread end date* and *still being read*; there is no note for *needs review*.
- **Reproduction (scratch, real modules, `now` = 2026-11-24):** policy `{ status: 'action_needed', endDate: +200d, acordData: { policy: { expirationDate: +200d }, vehicle: { plateNumber: 'ΙΚΧ-1234' } } }` →
  `getPolicyStatusView` → label «ΑΠΑΙΤΕΙΤΑΙ ΕΝΕΡΓΕΙΑ», tone `warning`;
  `buildAssetView` → statusText «Σε ισχύ έως 12/06/2027», tone `positive`, «1 ασφαλιστήριο», notes `[]`.
  Identical for stored `incomplete`, and for a placeholder identity (`PENDING-…` / `__PENDING_EXTRACTION__`) with a readable plate — the lifecycle's own `action_needed` (`lib/policy-status.ts:197`). With `[action_needed +100d, expired −10d]`: «Σε ισχύ έως 04/03/2027 · 1 από 2», notes `[]`.
- **Worst case, same path:** `UploadPolicySchema` leaves `endDate` optional (`app/(protected)/wallet/actions.ts:67`); ingestion then writes `endDate = daysFromNow(365)` (`lib/ingestion/ingest-policy-document.ts:299`, `lib/constants/time.ts:55`). If the deep run leaves the envelope without `expirationDate`, `resolvePolicyLifecycle` falls back to that column (`lib/policy-status.ts:184`), and the date the green pill quotes is the upload day plus a year.
- **What it contradicts on other surfaces (relocated verdict):** the same policy is amber «ΑΠΑΙΤΕΙΤΑΙ ΕΝΕΡΓΕΙΑ» inside the row's own `<details>` (`components/wallet/AssetGroups.tsx:106-108`), «ΛΕΙΠΟΥΝ ΣΤΟΙΧΕΙΑ — Χρειάζεται έλεγχος πεδίων από το έγγραφο» on the policy page (`lib/wallet/document-insights.ts:145-154`), and — on the home page the series replaced — amber plus «Η ανάλυση δεν έχει ολοκληρωθεί» (`PolicyholderHome.tsx:1088-1089`). On the home page now (`components/assets/HomeAssetsSection.tsx:48-57`) the green pill is the only signal.
- **Invariant:** CLAUDE.md — "Absence of a detected problem is not evidence of no problem — and must never render as reassurance… Before rendering a verdict, an all-clear or a score, establish that the check actually COVERED the situation — and when it did not, say so." The series criterion "never green for an asset whose dates were unreadable" is met literally; the case where the *document* could not be read is not.
- **Why no guard caught it:** `tests/unit/asset-status.test.ts:39` hard-codes `action_needed` into its `IN_FORCE` set, so the 7,380-household walk encodes the defect rather than testing it.

### MAJOR

#### M1. The dashboard's «expired / never analysed / failed» doors land on green asset rows

- **Where:** `components/dashboard/home/ProtectionStatusHero.tsx:30-33` → `/wallet?status=expired|unanalysed|failed`. The wallet filters policies (`components/wallet/PolicyWallet.tsx:111-114`), then shows every asset with *any* matched member (`:188-191`), in the grouped view by default (`:196`), with the whole-asset statement (`:415-431`). The uncommitted `?view=policies` mechanism exists now but these three doors do not use it.
- **Reproduction (fixture `asset-household`):** tap the hero's expired count → `/wallet?status=expired` → heading «Τι έχετε ασφαλίσει (2)», first row **Toyota Yaris · Σε ισχύ έως 22/06/2027 · 2 από 3 ασφαλιστήρια** (green); the expired Generali policy that was counted is inside a closed `<details>`. `?status=unanalysed` on an agent-typed motor policy with a plate: a green row with no "not analysed" note (see C1).
- **Invariant:** B4 "every rendered count navigates to the set it counts" (`tests/unit/dashboard-counts-are-doors.test.tsx` header); CLAUDE.md count consistency. The door is a link, so the guard is green; what it lands on is not the set it counted.

#### M2. The «Λήγει σε {d} ημέρες» branch hides a policy that ends sooner

- **Where:** `lib/assets/asset-status.ts:101-105` returns `endingSoon: 0` whenever the latest in-force policy is itself inside the window. The file header (`:51-55`) and the commit message (`479dede`: "a policy ending sooner … [is] said beside the statement") promise the opposite.
- **Reproduction:** `[expiring_soon 5d, expiring_soon 25d]` → «Λήγει σε 25 ημέρες · 2 από 2 ασφαλιστήρια», notes `[]`. `[expiring_soon 0d, expiring_soon 30d]` → «Λήγει σε 30 ημέρες», nothing about the one ending today. On a car the 5-day one can be the compulsory third-party cover.
- **Invariant:** the series' own rule "what the statement leaves out is said beside it, never folded into it" (`asset-view.ts:16`). (The in-force branch's silence about an *active* member ending in 45 days — `[active 45d, active 300d]` → «Σε ισχύ έως 20/09/2027 · 2 από 2», no note — is COPY.md finding B and Eli's call under H-018; it is not counted here.)
- **Guard gap:** `checkStatusHonesty` never inspects `endingSoon` or `daysUntil`; only the one explicit in-force test does.

#### M3. Home page and wallet resolve the same asset from two clocks

- **Where:** `app/(protected)/dashboard/PolicyholderHome.tsx:967-980` builds the row with the server `now`; `components/wallet/PolicyWallet.tsx:88` builds `views` with the browser's `new Date()`, and `:166` calls `resolveAssetCost(members…)` with its default client `now`. STEP0 §3.5 specified "server-side, passed down; never recomputed on the client".
- **Reproduction:** around Athens midnight (or on a device with a wrong clock) the home row says «Λήγει σε 12 ημέρες» and the wallet row «Λήγει σε 11 ημέρες»; at the 30-day boundary one surface says «Σε ισχύ έως …» (green) and the other «Λήγει σε 30 ημέρες» (red); `isAnnualTerm` and the in-force set for the cost move with it. The client component is also server-rendered, so the two computations happen on hydration too.
- **Invariant:** CLAUDE.md — "Status, expiry and any countdown come from ONE call… Pass the server's values down; never re-derive them." Inherited from the wallet's existing client-side pills, but the series adds a second surface stating the same fact and its own design said it would not do this.

#### M4. Two homes at one postal address are one row, silently

- **Where:** `lib/assets/derive-assets.ts:153-156` links on `${owner}|address:<full address>`; the key (`lib/wallet/policy-identity.ts:636-638, 664-666`) is `property.address` alone — the schema has no floor/unit field.
- **Reproduction:** two home policies, `property.address` «Ερμού 12, Αθήνα 105 63», one 85 τ.μ. and one 120 τ.μ. → **one** asset «2 από 2 ασφαλιστήρια». A family πολυκατοικία with two insured flats is the ordinary Greek case. The related display defect: two *different* full addresses with the same street line render as two rows both labelled «Λεωφόρος Κηφισίας 123» (identifier is the short form, `derive-assets.ts:147` → `policy-identity.ts:477`), indistinguishable on screen; neither case is in RESULT §7.
- **Invariant:** series item 4 "Never merge silently"; ASSET-REFRAME-SPEC §3. STEP0 §3.4 does sanction full-address equality, so this is a design gap rather than a code slip — but it ships under a default-on flag.

#### M5. A policy uploaded twice is «2 ασφαλιστήρια» on the row and one policy in the cost

- **Where:** the count is `members.length` (`asset-status.ts:86`); the cost collapses equal policy numbers to the current term (`lib/wallet/premium-footprint.ts:105-116`).
- **Reproduction:** same `policyNumber` on two in-force rows, 300 € each → «2 από 2 ασφαλιστήρια · 300 €/έτος». `policy_merge_requests` exists because two uploaders' copies of one policy happen.
- **Invariant:** one element, two definitions of "policy" (count-consistency; "a count without its basis is not a finding").

#### M6. The replaced home preview took per-policy signals with it

- **Where:** `PolicyholderHome.tsx:1068-1095` renders `HomeAssetsSection` instead of the preview whenever one asset exists; the section shows at most five asset rows and no ungrouped policy (`HomeAssetsSection.tsx:20, 36`).
- **What a policyholder loses:** the per-policy «Η ανάλυση δεν έχει ολοκληρωθεί» line and «Δείτε ανάλυση & στοιχεία» link for every policy; any ungrouped policy (a health policy ending in 10 days is absent from «Τι έχετε ασφαλίσει» — only the sentence «Τα ασφαλιστήρια που δεν εμφανίζονται εδώ βρίσκονται στο πορτοφόλι» remains); and the never-analysed count now sits behind the collapsed `<details id="overview">` (`:1195`). Combined with C1, a never-analysed or failed policy with a plate is green on the first screen with no trace of its state.
- **Invariant:** CLAUDE.md all-clear rule ("names what it checked"); the series' "every policy one tap away" claim holds for grouped policies only.

#### M7. Claims in RESULT.md and the commit message that the code does not support

- RESULT §4: "Agent portfolio view still works and shows the same assets" → "**Works, unchanged.** It shows no assets." That criterion is *not met*; the wording reads as met.
- RESULT §3: "7 tests passing" — `tests/measure/dashboard-assets.spec.ts` defines 6 (3 widths × 2).
- Commit `479dede`: "Guards, each proven red on a committed probe" — `asset-view.test.ts` and `asset-arrangement-fallback.test.ts` have no probe (RESULT §5 itself prints "—"). CLAUDE.md: "A guard without a probe in the repo is not a guard."
- Commit `479dede`: "a policy ending sooner … [is] said beside the statement" — false in the expiring branch (M2).
- RESULT §3 says only the wallet-grouped screenshots predate the final labels; `evidence/home-assets-*.png` also show the pre-review lead («Μέχρι πότε ισχύει η κάλυψη…») and their heading is clipped under the fixed header, so the evidence does not show the shipped copy.
- `docs/STATUS.md` was not updated (CLAUDE.md session workflow).

#### M8. Guards that pass for the wrong reason, and mutations nothing would catch

- `asset-status.test.ts`: `checkStatusHonesty` is one-directional. A resolver returning `unknown` for every household passes all 7,380 checks (only four explicit cases pin outcomes). `action_needed` is hard-coded in force (C1). `endingSoon`, `daysUntil`, and expiring-vs-in-force are not checked by the checker (M2).
- `asset-view.test.ts` asserts `tone` but never `pillClass`; `AssetSummary.tsx:49` renders `pillClass`. Mutation `pillClass: TONE_PILL.positive` (every row green) passes every unit guard — `severity-never-orders` reads tone words in classNames, not this mapping. There is no render test for `AssetSummary`, `AssetGroups` or `HomeAssetsSection`; only the live spec, which was not run against the shipped strings.
- `asset-status-reads-dates-only.test.ts` rule 2 (`:102`) matches the literal `assets.status` access; a second composer receiving `copy: AssetCopy` and reading `copy.status.inForce` is invisible to it (the probe fixture uses `t.assets.status`). Rule 1 does not follow re-exports (stated in the file).
- `asset-derivation.test.ts`: `NEVER_TOGETHER` is a fixed list; the two-flats case (M4) and "first document's make/model wins" (`derive-assets.ts:163-168`, probe: «TOYOTA YARIS 1.0 VVT-i» vs «Toyota Yaris» → first) are outside its universe.
- `asset-arrangement-fallback.test.ts` tests the server wrapper only; the client `try/catch` (`PolicyWallet.tsx:154-178`) and the `AssetGroups` effect (m2 below) are untested.
- Nothing tests the grouped view under a search or status filter (M1), `MAX_ROWS`, `hasUngrouped`, or `ASSET_STATUS_ORDER` beyond "first row is expiring" (swapping expired/unknown/in-force passes).
- `dashboard-counts-are-doors.test.tsx:104` anchors on `id="home-policies-heading"`, now the fallback branch; it stays green while looking at markup the default render no longer shows.

### MINOR (broken, low reach)

- **m1.** The two new switch buttons are 40px tall: `.pw-segment` is `min-h-10` (`app/globals.css:991-992`). STEP0 §5 lists sub-44px targets as a metric; RESULT reports none. (`<summary>`, member links and the home row link are `min-h-11`.)
- **m2.** `components/wallet/AssetGroups.tsx:52-60`: `decodeURIComponent(window.location.hash.slice(1))` throws `URIError` on a malformed hash (`/wallet#%E0`) inside a `useEffect`, outside both fail-safes → error boundary, not the plain list. The effect also re-runs on every remount (toggle «Χωριστά» → «Ομαδοποιημένα», or a filter that empties and refills the rows), re-opening and re-scrolling to the hash target.
- **m3.** Fail-safe scope: one throwing policy removes the arrangement for the whole wallet *and* home. The client path logs `console.error` only (`PolicyWallet.tsx:176`); the server log carries `error.message` without a policy id (`lib/assets/assets-flag.ts:30-34`). A concrete thrower: `premiumCurrency` that is not ISO-4217 (the agent action accepts any string, `app/(protected)/agent/actions.ts:1023, 1169`) → `formatCurrency` `RangeError: Invalid currency code` (scratch: `'€'`, `'EURO'`). `StatusSummary` would already throw on such a row, so this is latent and pre-existing, but the series' fail-safe makes it silent.
- **m4.** `policyAssetSubjectKey` tests `family.startsWith('marine')` (`policy-identity.ts:642`), dead code (marine families are `business`), while `rawAssetIdentifier` keys on the branch id (`:480`). A `marine_hull` policy shows a registry number on its card and lands under «Υπόλοιπα ασφαλιστήρια», whose lead says it concerns no boat.
- **m5.** `asset.count` renders `visibleAssetRows.length` under a search or filter (`PolicyWallet.tsx:422`) while its registry definition reads "among the policies this page lists" (`lib/instrumentation/count-keys.ts:170`). Same pattern as `branch.policyCount`; label it or define it.
- **m6.** First-run tour: `preferPolicyList={showTour}` (`PolicyWalletClient.tsx:337-340`) means a home-page `/wallet#asset-…` link lands on the flat list with no target while the tour flag is set.
- **m7.** `hash53` collisions append `x` in first-seen order (`derive-assets.ts:160-161`); the home and wallet derive over different policy sets, so on a collision the same asset could get two ids. Astronomically unlikely; noted because the id is a link target.

## Part B — wording and polish (does not gate)

- **p1.** `assets.lead` «…η τελευταία ημερομηνία λήξης…» sits over rows that print days («Λήγει σε 12 ημέρες») or no date («Δεν είναι σε ισχύ», «Δεν διαβάστηκε η λήξη»).
- **p2.** `[active, cancelled, expired]` → «Σε ισχύ έως … · 1 από 3», no note about the two: the "said beside it" rule holds for three states only (`asset-view.ts:139-153`).
- **p3.** `describeAsset` does not treat «Άγνωστο» / "Unknown" as unreadable (`derive-assets.ts:109-115` covers sentinels and masks only); a document that says so names the row «Unknown Yaris».
- **p4.** The xl `PolicyTable` and its delete column are unreachable in the default grouped view; the grid/list toggle is hidden there (`PolicyWallet.tsx:371`). Deletion remains on the policy page.
- **p5.** Nested pills keep the old vocabulary («ΑΓΝΩΣΤΗ ΔΙΑΡΚΕΙΑ», «ΑΝΑΛΥΣΗ…») beside «Δεν διαβάστηκε η λήξη» / «Η ανάγνωση συνεχίζεται» (COPY.md E; RESULT §7 acknowledges).
- **p6.** The admin flags console prints the raw category word `wallet` as a heading (`app/(protected)/admin/automation/flags/page.tsx:117`) — same as `ai`/`auth`/`extraction`, admin-only.

---

## Checked and found sound

- **Leaked tokens / locale purity:** the identifier is only ever `policyAssetIdentifier` (mask and sentinel → null → stands alone; probe fixture confirms «(XXXX)» twice → two cards, no label); `description` goes through `containsPlaceholderText` + `isUnreadableValue`; member lines through `policyLabel` / `displayInsurerName`; member status through `t.policyStatus`; dates and money through `formatDate` / `formatCurrency` (`el-GR`, Athens zone). No English, raw key, sentinel or status slug reaches an `el` row; brand names (Toyota Yaris) only.
- **Owner key:** home passes `policy.ownerUserId`, the wallet `row.ownerUserId` — the same string, so `/wallet#asset-<id>` matches; family rows carry a different owner and never merge with the viewer's; soft-deleted rows are excluded on both pages; `privateToOwner` rows are excluded from family rows. Child branches resolve through the family (motorbike/truck → motor, renters → home); a plate on a cyber row is ignored; separator variants, Greek/Latin homoglyphs and name-only pets stay separate; a policy with no `acordData` or an unparsable one stands alone (170 odd shapes do not throw).
- **Count conservation:** Σ `asset.policyCount` + `portfolio.ungroupedPolicyCount` = the policies listed, by construction and asserted in both the unit checker and the live spec; `asset.policyCount` is identical for the same asset on home and wallet (same owner, same rows); only the denominator carries the `data-count`, so «2 από 3» cannot report 2 as the total.
- **Status honesty for the stated cases:** `analyzing`, `unknown_duration`, `cancelled` (scheduled date never quoted), `expired`, renewal-history dates, an in-force key without a date — all probed; never green, dates never invented. Ordering on the home page is calendar order, not severity; tones come from the lifecycle palette (`STATUS_TONE`), not from any finding.
- **Cost:** in-force only (expired and cancelled excluded); one currency, others counted and said; «/έτος» only when every priced policy's term is 335–395 days (six-month term → «για την περίοδο ασφάλισης»); unread premium → «Δεν διαβάστηκε το ασφάλιστρο», never 0 €; mixed-currency and no-amount exclusions use the wallet total's own strings.
- **No new surface, route, table or server action;** nothing persisted; flag off restores the previous lists exactly (`assetGroups` undefined → old branches); `getFlags` is cached 30 s and never throws; admin can switch it without a deploy.
- **Accessibility and layout (static):** `wallet-assets-heading` is assigned exactly once in every rendered state (first `h2` when asset rows exist, else the remainder `h2`; the section is absent when there is nothing to show); `home-assets-heading` is unique; heading levels h1 → h2 → h3; `<details>/<summary>` are native, the summary is the 44px target, member links are 44px; the switch is `role="group"` with `aria-pressed`; the member list is labelled; content of a closed `<details>` is out of the tab order. Horizontal overflow 0 at 320/390/430 per the evidence JSON.
- **Performance:** derivation and composition are O(n) per render and memoised; nothing quadratic at 50 policies; the only per-keystroke work is the pre-existing filter.
- **Frozen file:** `lib/gap-detection.ts` is not in the diff; no asset module imports gap, severity, score, recommendation or risk code (guard rule 1, verified on disk).
- **Other surfaces searched for a contradiction** (emails, notifications, exports, renewal timeline, attention list, agent customer views, policy page): none states a per-asset status, count or cost; the renewal timeline and `NextStepBanner` list the expiring member separately, consistent with the row's «1 λήγει σύντομα». The only cross-surface contradiction found is C1 (policy page / nested pill vs. the row).

---

**Counts:** critical 1 · major 8 · minor 7 · polish 6.

CRITICAL: 1
