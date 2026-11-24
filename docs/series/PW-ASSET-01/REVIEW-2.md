# PW-ASSET-01 Stage 1 — adversarial review, second pass (after the rework)

**Reviewed:** 2026-11-24 · branch `claude/founder-skill-install-6qkqyh` (`d78227e`, `6599bb5` over NEW-UI `33f9874`), the whole `git diff origin/NEW-UI...HEAD` (68 files). Reviewer did not write the series and did not see the first review's rework being produced.

**Inputs read:** `CLAUDE.md`, `PW-ASSET-01.md`, `STEP0.md` (amendment A1), `RESULT.md` (every claim treated as unverified), `COPY.md`, `REVIEW.md`, `ASSET-REFRAME-SPEC.md`, `LEXICON.md` row 22, `HALTS.md` H-012…H-018, `DECISIONS.md` (PW-ASSET-01-D1/D2), `INSTRUMENTATION-PLAN.md`; every file in the diff; and, outside the diff, `lib/wallet/policy-identity.ts` (whole identity section), `lib/wallet/policy-status-view.ts`, `lib/policy-status.ts`, `lib/wallet/premium-footprint.ts`, `lib/wallet/premium-exclusion-note.ts`, `lib/wallet/unreadable-value.ts`, `lib/wallet/insurer-registry.ts`, `lib/wallet/document-insights.ts`, `lib/dashboard/portfolio-summary.ts`, `lib/ingestion/ingest-policy-document.ts`, `app/(protected)/wallet/actions.ts`, `lib/services/analysis/policy-analysis-orchestrator.service.ts` (the `premiumAmount` and `lastAnalyzedAt` writes), `lib/i18n/format.ts`, `lib/flags/config.ts`, `lib/insurance/taxonomy.ts`, `components/wallet/PolicyCard.tsx`, `components/ui/StatusPill.tsx`, `components/dashboard/home/ProtectionStatusHero.tsx`, `tests/unit/dashboard-counts-are-doors.test.tsx`, `tests/unit/count-instrumentation-registry.test.tsx`, `tests/unit/asset-subject-single-path.test.ts`, the seven asset probes.

**What was run.** (1) The six asset guards plus `count-instrumentation-registry`, `policy-sentinels-unrenderable`, `dashboard-counts-are-doors`, `asset-subject-single-path`, `all-clear-honesty`, `voice-guards`, `greek-string-inventory`, `premium-term-semantics`, `severity-never-orders`, `guard-inventory`, `policy-authorization-single-path` — 17 files, **318 tests, all green**. (2) The live spec `tests/measure/dashboard-assets.spec.ts` on the local throwaway stack: **10 passed (3.0 m)**, printing `wallet@320: rows 23 → 18, scrollHeight 5305 → 4657`, `@390: 23 → 18, 5018 → 4223`, `@430: 23 → 18, 4999 → 4137` — identical to RESULT §3 and to the committed `evidence/wallet-*.json`; the rewritten evidence was restored with `git checkout`. (3) A scratch vitest file of 18 reproductions through the real modules (`buildAssetRows`, `deriveAssets`, `resolveAssetStatus`, `resolveAssetCost`, `buildAssetView`, the `el`/`en` bundles, `Prisma.Decimal`), deleted afterwards. No repo file other than this one was changed.

**CRITICAL: 0** · major 1 · minor 4 · polish 13.

---

## Part 1 — the first review's findings, re-established from the code

| # | First review | Verdict | Where / what remains |
|---|---|---|---|
| **C1** | Failed extraction (`action_needed` / `incomplete` / placeholder identity) made the row green | **Fixed.** `asset-status.ts:104` `MAKES_THE_STATEMENT = {active, expiring_soon}`; scratch: all four shapes at +200d → «Απαιτείται ενέργεια», `warning`, member pill «ΑΠΑΙΤΕΙΤΑΙ ΕΝΕΡΓΕΙΑ»; `[action_needed +100, expired −10]` → «Απαιτείται ενέργεια · 1 από 2». Probe `probeAdmitsNeedsReview` goes red. Live: Honda Civic amber, painted differently from the green pill. | Inherited residual (Part B p-K): stored `action_needed` whose default end date (upload + 365) falls inside 30 days resolves `expiring_soon` (`policy-status-view.ts:93` only overrides `active`) → row «Λήγει σε 12 ημέρες», red. Not greener than its own pill; the date is still the ingestion default. |
| **M1** | Status doors landed on green grouped rows | **Fixed.** `PolicyWallet.tsx:194` `canGroup = … && statusFilter === 'all'`; unit (three doors, rendered) and live (expired door lists exactly the counted ids; `unanalysed` lists the Vespa; no switch). |  |
| **M2** | «Λήγει σε 25» hid the one ending in 5 | **Fixed.** `asset-status.ts:146` `endingSooner`; scratch `[5,25]` → «Λήγει σε 25 ημέρες · 2 από 2 · 1 λήγει νωρίτερα»; `[0,30]` likewise. Probe `probeHidesTheSoonerOne` red. | `[active 45, active 300]` → «Σε ισχύ έως 20/09/2027 · 2 από 2», no note — COPY.md B / H-018, Eli's call; not re-counted. |
| **M3** | Two clocks, home vs wallet | **Fixed as scoped.** One `buildAssetRows(…, now)` on both server pages (`wallet/page.tsx:255`, `PolicyholderHome.tsx:965`); the client receives finished rows; rule 3 guard pins the two callers and bans `new Date()` in asset modules (probes red). | Inherited residual (Part A m-B): the wallet's flat cards, notices and tile counts still resolve on the browser clock (`PolicyWallet.tsx:86,121,233-238`), now on the SAME page as server-resolved rows. RESULT §8 acknowledges. |
| **M4** | Two flats at one address = one row; same street, two cities indistinguishable | **Partly fixed.** A differing stated floor area splits (`derive-assets.ts:173-192`; scratch: 85/120/none → three rows; same size or no size → one); the locality renders beneath the street line (`policyAssetLocality`; «Αθήνα 115 23» vs «Λάρισα»). Probe `probeLinksOnAddressAlone` red. | Remaining — two flats of equal or unstated size are one row — is STEP0 §3.4's approved deterministic rule and is recorded in RESULT §8; acceptable to ship only on that basis. New side-effect in Part A m-D. |
| **M5** | «2 ασφαλιστήρια · 300 €» for one number uploaded twice | **Fixed.** `asset-cost.ts:85` `duplicateCount`; scratch → «2 από 2 … 300 €/έτος · 1 διπλή καταχώριση δεν προσμετράται ξανά». |  |
| **M6** | Home lost ungrouped policies and the per-policy analysis line | **Fixed.** `PolicyholderHome.tsx:980-1000` `policyPreviewRow` under «Υπόλοιπα ασφαλιστήρια»; a never-analysed member is said on the row («1 δεν έχει αναλυθεί»). Live: three ungrouped rows with own status, analysis line and link. |  |
| **M7** | RESULT/commit claims the code did not support | **Mostly fixed.** Criterion "agent portfolio" now reads "Not met"; "nine tests"/"10 passed" is correct; evidence regenerated after the rework (verified by re-running: identical numbers). | `docs/STATUS.md` still not updated (CLAUDE.md session workflow) — Part B p-C. |
| **M8** | Guards passing for the wrong reason | **Mostly fixed.** `asset-status.test.ts` compares field-for-field with a second statement of the rules over 16,104 households, six probes red; `asset-view.test.ts` asserts `pillClass`; render tests exist for all four components; rule 2 has the aliased-namespace matcher (probe red); `NEVER_TOGETHER` carries the flats; `ASSET_STATUS_ORDER` is asserted in full. | Still open: `dashboard-counts-are-doors.test.tsx:104` anchors on `id="home-policies-heading"`, now the fallback branch (Part B p-A); "first document's make/model wins" is still outside the derivation checker (Part A m-C); `asset-rows.test.tsx`, `asset-view.test.ts`, `asset-arrangement-fallback.test.ts` have no committed probe — RESULT §6 says so (Part B p-B). |
| m1 | 40 px switch buttons | **Fixed.** `min-h-11` (`PolicyWallet.tsx:424,427`); live spec measures ≥ 44. |  |
| m2 | Malformed `#hash` threw; effect re-ran | **Fixed.** `PolicyWallet.tsx:200-213`: `try/catch`, `[]` deps, once per mount. |  |
| m3 | Non-ISO currency took the arrangement down silently | **Fixed.** `asset-view.ts:199-205` `money()` fallback (scratch: «300 EURO/έτος»); `asset-rows.ts:98-99` names the policies in the thrown error. |  |
| m4 | `marine_*` under «Υπόλοιπα» | **Deliberately left** (RESULT §8). Acceptable: commercial lines, documented. |  |
| m5 | `asset.count` definition vs render | **Fixed by redefinition** (`count-keys.ts`: "CURRENTLY LISTED"). Acceptable; see Part A m-A for the unit problem the number still has. |  |
| m6 | Tour → flat list, hash target missing | **Deliberately left.** Acceptable: first-run only, the policies are all on screen. |  |
| m7 | `hash53` collision → two ids | **Deliberately left.** Acceptable: negligible probability, documented. |  |
| p1 | Lead promised a date | **Fixed** («…τι αναγράφουν τα ασφαλιστήριά σας για τη λήξη.»). Slight residue over «Απαιτείται ενέργεια» rows (Part B p-D). |  |
| p2 | No note for expired/cancelled beside «Σε ισχύ» | **Deliberately left.** Acceptable under H-018 (denominator visible). |  |
| p3 | «Unknown Yaris» | **Fixed.** `derive-assets.ts:119` `SAYS_NOTHING`; scratch: make «Unknown» → «Yaris». |  |
| p4–p6 | Table unreachable grouped; nested pill vocabulary; admin category word | **Deliberately left.** Acceptable (RESULT §8). |  |

---

## Part A — broken / misleading (gates shipping)

### CRITICAL

None.

### MAJOR

#### M-A. A premium the extractor never read is stated as «0 €/έτος» on the asset row

- **Where:** `lib/assets/asset-cost.ts:52-55` — `hasReadablePremium` accepts any finite number, so **0** is "read"; `:77-78` only `null`/`undefined`/non-finite reach the «not read» branch. The product's main upload path stores exactly that 0: `app/(protected)/wallet/actions.ts:126` passes `formData.get("premiumAmount") || undefined`, `lib/ingestion/ingest-policy-document.ts:314` writes `premiumAmount: typed.premiumAmount ?? 0`, and the deep run overwrites the column only when extraction returned a number (`policy-analysis-orchestrator.service.ts:481`, `:3088-3092`). A document whose premium neither extraction could read therefore sits at 0 for good. The wallet page's mapping does not rescue it: `wallet/page.tsx:224` `p.premiumAmount ? Number(p.premiumAmount) : undefined` — a `Prisma.Decimal(0)` is an object, so it is truthy and maps to `0` (confirmed in scratch).
- **Reproduction (scratch, real modules, `now` = 2026-11-24):**
  - motor, `active`, end +300d, `premiumAmount: 0` → «Σε ισχύ έως 20/09/2027 · 1 ασφαλιστήριο» and cost **«0 €/έτος»**, `costExclusions: []`. Same output for `new Prisma.Decimal(0)` (the home page's input) and for the wallet's mapped value.
  - the upload-default shape — stored `action_needed`, `lastAnalyzedAt: null`, dates upload → +365, premium 0 — → «Απαιτείται ενέργεια · 1 ασφαλιστήριο · 1 δεν έχει αναλυθεί» and **«0 €/έτος»**: the row says the document was not read and in the same breath states what it costs.
  - two policies, 340 and 0 → **«340 €/έτος»**, no exclusion: the 0 is absorbed, not "left out and said".
- **What it contradicts:** series item 6 ("Only when premiums were extracted. Show «—» with 'δεν διαβάστηκε' otherwise; never estimate"); the module's own header (`asset-cost.ts:10` "in force but no premium was read → «not read», never zero"); `count-keys.ts` FACT `asset.cost` ("«not read» when no premium was extracted"); RESULT §1 ("beside the cost, each policy the sum leaves out and why"). Inherited context: the wallet total (`premium-footprint.ts:160-163`) and the policy page (`document-insights.ts:73`, «0,00 €») already treat 0 as a premium, so the row agrees with them — but the row is a new per-asset FACT with a unit («/έτος») beside a car's name, which reads as "this car's insurance costs nothing a year".
- **Why no guard caught it:** `tests/unit/asset-view.test.ts:249-253` ("no premium read at all: «not read», never 0 €") feeds `premiumAmount: null`; `asset-rows.test.tsx:51` and the live fixture (`asset-fixtures.ts:114` `HOME-2 premiumAmount: null`) never produce the shape the product writes. The guard passes on a universe the product does not inhabit.
- **Invariant:** CLAUDE.md — a masked/unread value "must say so"; "a check that reports a number must be able to say where the number came from". Fix shape (not applied): treat `0` as unread at the asset-cost boundary, or — better, since the total has the same hole — at `premium-footprint.ts`'s `unknownPremiumCount`, with a case in both guards and a fixture row.

### MINOR (broken, low reach)

#### m-A. «Τι έχετε ασφαλίσει (N)» counts rows the product knows may be one thing

- **Where:** `components/wallet/PolicyWallet.tsx:437-441` renders `visibleAssetRows.length` under the heading "what you have insured"; `derive-assets.ts:61,186-187` never links pets, and separator variants and homoglyph pairs stay apart on purpose.
- **Reproduction:** two pet policies for «Μαξ» → two rows → heading **«Τι έχετε ασφαλίσει (2)»** for one dog. On the fixture: «(13)» over at most 11 things (the pet pair and the Greek/Latin pair are each, in all likelihood, one).
- **Invariant:** a printed count carries the unit it counts (count-consistency; "a count without its basis"). The registry definition was corrected (m5) but the heading's noun was not: the number is "rows after deliberate non-merges", the words are "things insured". Either drop the number or label it as rows.

#### m-B. On the wallet page, server-resolved rows sit beside client-resolved notices, counts and cards

- **Where:** `PolicyWallet.tsx:86` (`getPolicyStatusView(p, t)` — browser `new Date()`), `:121-124` (the `expired` filter), `:233-238` (tile counts, premium footprint), `:242-273` (`ImportantNotices`); the asset rows and their member pills come from the server's `now` (`wallet/page.tsx:254`).
- **Reproduction:** around Athens midnight, or on a device whose clock is off, the notice list says «Λήγει σε 11 ημέρες» for a policy whose asset row two centimetres below says «Λήγει σε 12 ημέρες» (and whose member pill is the server's); `/wallet?status=expired` filters on the browser clock while the home count that led there used the server's.
- **Invariant:** CLAUDE.md "Status, expiry and any countdown come from ONE call… Pass the server's values down; never re-derive them." Inherited (the cards always did this) and acknowledged in RESULT §8 — minor because the window is narrow and the policy pill matches its card — but the series put the two clocks on one screen.

#### m-C. Two documents on one plate that disagree on make/model are named by whichever came first

- **Where:** `derive-assets.ts:200-214` — `description` is taken from the first policy that offers one; a later, different make/model is never compared.
- **Reproduction (scratch):** «Toyota Yaris · ΙΚΧ-1234» + «Toyota Auris · ΙΚΧ-1234» → one row **«Toyota Yaris · 2 ασφαλιστήρια»**; the Auris document is inside it under a name its own text contradicts.
- **Invariant:** "never merge silently" (series item 4). A plate match contradicted by the vehicle description is the one signal available that the plate was misread or re-issued; the grouping should at least not assert one document's name over the other (fall back to the plate, or a note). Outside `NEVER_TOGETHER` and the live spec (first review M8, still open).

#### m-D. The floor-area split divides one home on extraction noise, and prints a decimal with a point in Greek

- **Where:** `derive-assets.ts:173-192` splits on any two distinct numbers; `lib/wallet/policy-identity.ts:440-448` `statedFloorArea`/`floorAreaLabel` accept any positive finite number and format it with JS defaults.
- **Reproduction (scratch):** «Ερμού 12, Αθήνα 105 63» stated as 85 on one document and 85.4 on another → **two rows**, each «1 ασφαλιστήριο», details «Αθήνα 105 63 · 85 τ.μ.» and «Αθήνα 105 63 · **85.4** τ.μ.». `floorAreaLabel(85.5)` → «85.5 τ.μ.» in `el`.
- **Invariant:** the split is the safe direction (ASSET-REFRAME-SPEC §3), but a real home becoming two rows under-reports each row's denominator — the opposite error from M4 — and the number format breaks the `el` rule (comma decimal; `voice-guards` number-format checks bundle strings, not this runtime string). Rounding to whole square metres before comparing/printing would close both.

---

## Part B — wording and polish (does not gate)

- **p-A.** `tests/unit/dashboard-counts-are-doors.test.tsx:104` orders the page by `id="home-policies-heading"`, which since this series is the fallback branch; the default render is `HomeAssetsSection` (`id="home-assets-heading"`). The guard stays green while reading markup the default page does not show (first review M8, last bullet — not addressed).
- **p-B.** `asset-rows.test.tsx`, `asset-view.test.ts` and `asset-arrangement-fallback.test.ts` have no committed probe (RESULT §6 states it). CLAUDE.md: "A guard without a probe in the repo is not a guard." They are tests, and good ones; they should not be counted as guards in the series ledger.
- **p-C.** `docs/STATUS.md` is untouched by the series (CLAUDE.md session workflow; first review M7).
- **p-D.** `assets.lead` «Για καθένα, τι αναγράφουν τα ασφαλιστήριά σας για τη λήξη.» still heads rows that say «Απαιτείται ενέργεια» or «Η ανάγνωση συνεχίζεται», which are not about the λήξη.
- **p-E.** Search matches the row's label and identifier (`PolicyWallet.tsx:96-117`) but not its `detail` («Αθήνα 105 63», «85 τ.μ.») — the one line that tells two homes apart is the one you cannot type to find them.
- **p-F.** In the grouped view the sort control (`sortBy`) orders only the ungrouped cards; the asset rows keep the server's order. A visible control with no visible effect on the main list.
- **p-G.** «85 τ.μ.» renders inside `en` rows (acknowledged, pre-existing in `policyAssetIdentifier`).
- **p-H.** A 12-month and a 6-month premium are summed as «445 € για την περίοδο ασφάλισης» — one period for two terms (COPY.md B(ii), acknowledged). A renewed policy (renewal history) also loses «/έτος» because the term is measured from the original `startDate` (`asset-cost.ts:61-67`) — conservative, but it labels a genuinely annual premium as "for the term".
- **p-I.** The asset pill (`AssetSummary.tsx:49` `text-caption py-1`) and the member/card pill (`StatusPill` `text-kicker py-0.5`, icon) are two pill styles in one row.
- **p-J.** A failed extraction with `lastAnalyzedAt: null` reads «Απαιτείται ενέργεια» AND «1 δεν έχει αναλυθεί» — two sentences about one failure (true, but the second adds nothing a reader can act on). The p2 gap (no note for expired/cancelled beside a green or amber statement) remains by decision.
- **p-K.** Inherited C1 residual: a stored `action_needed` policy whose ingestion-default end date (`daysFromNow(365)`) drifts into the 30-day window resolves `expiring_soon` (`policy-status-view.ts:93` overrides `active` only), so the row and its own pill both say «Λήγει σε 12 ημέρες» on a date nobody read. Consistent, not reassuring, but a date asserted from a default; a lifecycle-owner item, noted so Stage 2 does not inherit it unseen.
- **p-L.** «Υπόλοιπα ασφαλιστήρια (5)» beside «Τι έχετε ασφαλίσει (13)» invites 13 + 5 = 18 as the policy total (23 lives inside the collapsed «Στοιχεία χαρτοφυλακίου»). Labels differ, so no key conflict; a short qualifier on the first heading would stop the sum.
- **p-M.** `asset-cost.ts:57-59` re-implements `premium-footprint.ts`'s private `currencyOf`; if the footprint's normalisation changes, `counted` (`:76`) silently drifts from the total it is meant to mirror. Export and import the one function.

---

## Checked and found sound

- **Status honesty.** The row is never greener than a member's own pill: `MAKES_THE_STATEMENT` is `{active, expiring_soon}` on a readable date (`asset-status.ts:104,132-134`); every stored failure shape (`action_needed`, `incomplete`, `PENDING-…`, `__PENDING_EXTRACTION__`, empty number) → amber «Απαιτείται ενέργεια» (scratch and unit); `[active, expired]` → «Σε ισχύ έως … · 1 από 2» with both member pills shown; cancelled scheduled dates never quoted; all-unread → «Δεν διαβάστηκε η λήξη»; all-analysing → «Η ανάγνωση συνεχίζεται». The 16,104-household walk compares field-for-field with an independent restatement and six probes go red; the seam test walks 11 + 121 stored shapes through the real pipeline into rendered DOM.
- **Doors.** `expired` / `unanalysed` / `failed` land on the flat list with no switch (unit, rendered; live at three widths with exact id sets). The home «Όλα τα ασφαλιστήρια» and the hero's total go to the grouped wallet, which is the set they count.
- **One composition, one clock, for the rows.** `buildAssetRows` has exactly the two server callers the guard pins; the client receives finished rows (`AssetRow` is plain strings/numbers/null — no `Date`, no owner id, no policy payload beyond ids); `view.nextEndAt` is ISO; initial `arrangement` state is deterministic (`preferPolicyList`), so there is no hydration fork from this series; the hash effect runs once and is guarded.
- **Home and wallet agree on the same asset.** Both pass the same owner id as `ownerKey`, the same `status`, `acordData`, dates and premium; the wallet's scrubbed identity (`displayPolicyNumber` → `''`, `displayInsurerName(resolveInsurerDisplay(...))` → `''`) yields the same lifecycle as the home's raw sentinel (`!policyNumber` / `isPlaceholder…` → `action_needed`); two legacy-sentinel numbers and two `PENDING-…` numbers gave byte-identical rows on both inputs (scratch). Family rows carry a different owner and never merge; `privateToOwner` rows are excluded from family lists; soft-deleted rows excluded on both pages.
- **Grouping.** Only `policyAssetSubjectKey` decides sameness (byte-equal, same owner); masks, sentinels, hyphen variants, homoglyph pairs, pet names, travel scopes, health/life/cyber all stand alone; child branches resolve through the family; a cyber row's plate is ignored; 170 irregular `acordData` shapes conserve every policy; ids are opaque hashes stable across pages; the floor-area split only ever splits and the locality is display-only (the key still compares the full address).
- **Reachability.** Every grouped policy has its own `/wallet/[id]` link inside its row with insurer, number and own pill; the row's heading is a `<summary>`, never a policy link; filters hide a row only when no member matches and a shown row always describes the whole asset; a status filter and `?view=policies` give the flat list; conservation Σ `asset.policyCount` + `portfolio.ungroupedPolicyCount` = listed (unit checker, live).
- **Cost (apart from M-A).** In-force only; one currency, others counted and said; «/έτος» only when every priced term is 335–395 days (six-month → «για την περίοδο ασφάλισης»); `null` premium → «Δεν διαβάστηκε το ασφάλιστρο», never a digit; duplicates said; a currency Intl rejects is shown as written; `action_needed` is priced as the wallet total prices it (one definition of the money).
- **Tokens and locale.** No sentinel, mask, English or raw key reaches an `el` row (the identifier is only ever `policyAssetIdentifier`; names through `readableText`; member lines through `policyLabel`/`displayInsurerName`; dates and money through the Athens-pinned formatters); «Unknown», «Άγνωστο», «N/A», a dash are not names; tones are the lifecycle palette (`STATUS_TONE`/`TONE_PILL`), never a finding's; home ordering is by lifecycle and date, not by severity.
- **Guards' universes.** Rule 1 walks `lib/assets`, `components/assets`, `AssetGroups.tsx` from disk; rules 2–3 walk `app/`, `components/`, `lib/`; the statement-name matcher derives its names from the `el` bundle; the clock matcher bans `new Date()`/`Date.now()`; each has a committed red probe and a green one. `count-instrumentation-registry` and `policy-sentinels-unrenderable` enumerate the new folders and are green.
- **Flag.** `wallet.assets` registered, boolean, default on, `FF_WALLET_ASSETS`, console-switchable; off → `assetRows` undefined → the previous lists exactly (rendered test); `withAssetArrangement` never throws and logs the surface and the policy ids of a failing row.
- **No relocation.** The `assets` namespace and the `asset.label/status/cost/policyCount/count` facts are read only by the two pages, `AssetSummary`, `PolicyWallet(Client)`, `types.ts`, the asset modules and the registries; no email, notification, export, share view or agent surface states a per-asset status, count or cost. `lib/gap-detection.ts` is not in the diff; no asset module imports gap, severity, score, recommendation or risk code.
- **Layout and a11y (live).** Horizontal overflow 0 at 320/390/430 in the grouped view (rows closed and all open), the flat view, the home section and the expired door; both switch buttons ≥ 44 px; `wallet-assets-heading` and `home-assets-heading` unique per state; `role="group"` with `aria-pressed`; member list labelled with the row's name.
- **Measurements.** RESULT §3's before/after was reproduced exactly on this run; the evidence files are from after the rework and show the shipped copy.

---

**Counts:** critical 0 · major 1 · minor 4 · polish 13.

CRITICAL: 0
