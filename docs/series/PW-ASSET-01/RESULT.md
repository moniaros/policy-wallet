# PW-ASSET-01 — RESULT, Stage 1 (derived assets)

**Built:** 2026-11-24, branch `claude/founder-skill-install-6qkqyh`, on top of NEW-UI `33f9874`.
**Scope:** Stage 1 of STEP0 amendment A1 only. **The series is not done.** Stage 2 has not started; §7 lists what it needs.
**Reviewed twice.** The first build was sent back by the adversarial review with one critical and eight major findings (`REVIEW.md`). §5 says what changed for each. This document describes the build after that rework.

## 1. What a policyholder sees now

A car with three policies was three rows on the home page and in the wallet, and nothing said whether the car was covered. It is now one row:

> **Toyota Yaris** · ΙΚΧ-1234
> Σε ισχύ έως 22/06/2027 · 2 από 3 ασφαλιστήρια
> 1 λήγει σύντομα
> 400 €/έτος

- **Home page.** «Τι έχετε ασφαλίσει»: up to five rows, in calendar order — cover about to end, a record that needs action, cover that ended, end dates not read, cover in force; within each, the cover that ends next comes first. Each row links to that asset in the wallet. Policies that insure no single thing (health, life, travel) keep the policy rows this page always gave them, under «Υπόλοιπα ασφαλιστήρια» (up to three). The section prints no total.
- **Wallet.** A switch, «Ομαδοποιημένα» / «Χωριστά». Grouped is the default: one expandable row per asset under «Οχήματα», «Κατοικίες», «Κατοικίδια», «Σκάφη», then «Υπόλοιπα ασφαλιστήρια» as the usual policy cards. A row opens in place to its policies, each with its own link, insurer, policy number and status. «Χωριστά» is the list as it was. A search or a branch/insurer filter narrows which rows appear; a row that appears always describes the whole asset.
- **Status doors.** `/wallet?status=expired|unanalysed|failed` — where the home page's counts lead — list **policies**, never grouped rows, and offer no switch.
- **Flag.** `wallet.assets`, boolean, default **on**, switchable at `/admin/automation/flags` without a deploy. Off restores the previous lists. Nothing is stored, so there is nothing to migrate back.

What a row may say, and what it never says:

| The asset's policies | The row says | Tone |
|---|---|---|
| At least one whose **own pill** is «ΕΝΕΡΓΟ», on an end date that was read | «Σε ισχύ έως {latest such date}» · «n από m» | green |
| Every such policy is inside the 30-day window | «Λήγει σε {days} ημέρες» / «αύριο» / «σήμερα» | red |
| None of those, and at least one «ΑΠΑΙΤΕΙΤΑΙ ΕΝΕΡΓΕΙΑ» (failed or partial extraction, placeholder identity) | «Απαιτείται ενέργεια» | amber |
| None of those, and at least one ended | «Έληξε στις {date}», or «Δεν είναι σε ισχύ» when any was cancelled | amber |
| Only unread end dates or documents still being read | «Δεν διαβάστηκε η λήξη» / «Η ανάγνωση συνεχίζεται» | grey |

Beside the statement, never folded into it: «1 λήγει σύντομα», «1 λήγει νωρίτερα», «1 απαιτεί ενέργεια», «1 με λήξη που δεν διαβάστηκε», «1 διαβάζεται ακόμη», «1 δεν έχει αναλυθεί»; and beside the cost, each policy the sum leaves out and why.

Not changed: the agent's views, the policy page, any gap, severity or score display, `lib/gap-detection.ts`, the schema.

One defect that predates this series was fixed because the new fixture exposed it: on a policy card at ≤430px, a long insurer name squeezed the status pill's wrapper, and «ΑΠΑΙΤΕΙΤΑΙ ΕΝΕΡΓΕΙΑ» hung 12px outside the card and scrolled the whole wallet sideways at 320px (`components/wallet/PolicyCard.tsx`).

## 2. Where this was verified, and where it was not

Everything below ran on a **local throwaway stack** in the build container: Postgres and Supabase Auth in Docker, the schema from this repo's migrations applied as plain SQL, the seed, and the gap catalogue aligned to the repo. `scripts/local-stack.sh` rebuilds it.

**It was not verified on dev or on production data.** The dev Supabase project was unreachable (CI's `verify:gap-catalogue` got "tenant/user not found" from the pooler on both runs of PR #413), and the build session had no permitted route to either database. The fixture holds every grouping case the design and the review name; real documents may hold shapes it does not. For that reason the arrangement fails safe on the server: if composing the rows throws, `withAssetArrangement` logs the surface and the error — and, when it is one row that failed, the ids of that row's policies — and the page renders its plain list. The wallet's client component composes nothing, so it has no failure of its own to catch.

## 3. Measurements

Fixture `asset-household` (`tests/measure/asset-fixtures.ts`): 23 policies → 13 assets + 5 policies that stand alone. Same page, same data; "flat" is the «Χωριστά» view. Captured by `tests/measure/dashboard-assets.spec.ts` (project `measure-dash`, account `e2e-ph-dash`): **nine tests** — wallet, home and the status doors, each at three widths — which Playwright reports as "10 passed" because the project's sign-in step is counted. JSON and screenshots are in `evidence/`; every screenshot there was taken after the rework and shows the shipped copy.

| Width | Top-level rows, flat | Top-level rows, grouped | Scroll height, flat | Scroll height, grouped |
|---|---:|---:|---:|---:|
| 320px | 23 | 18 | 5305px | 4657px |
| 390px | 23 | 18 | 5018px | 4223px |
| 430px | 23 | 18 | 4999px | 4137px |

Grouped rows = 13 asset rows + 5 policy cards. Horizontal overflow: 0px at all three widths in the grouped view (rows closed, and with every row open), the flat view, the home section and the expired door. Both switch buttons measure ≥44px tall.

The reduction is modest on this fixture because it is built to hold every edge case: three of its thirteen assets have more than one policy, and four pairs are deliberately *not* merged (two pet policies, two unread plates, a homoglyph pair, two flats). A household whose policies do group will see more.

## 4. Acceptance criteria (from `PW-ASSET-01.md`)

| Criterion | Stage 1 | Evidence |
|---|---|---|
| Heavy fixture (23 policies): the wallet renders household assets, each identifiable by a human label; row count and scroll height reduced vs baseline | **Met**, on the 23-policy asset household built for it (STEP0 §1.3 found no existing fixture could show a grouping). | §3; `evidence/wallet-*.json` |
| Every count instrumented with `data-count`; the count-consistency guard green across all surfaces and the agent portfolio | **Partly met.** `asset.count`, `asset.policyCount`, `portfolio.ungroupedPolicyCount` and the facts `asset.label` / `asset.status` / `asset.cost` are registered and rendered, and `count-instrumentation-registry` is green. The live cross-surface sweep was not re-run. The agent portfolio renders no asset. | `lib/instrumentation/count-keys.ts`; unit suite |
| "Covered now" is never green for an asset whose dates were unreadable | **Met**, and extended: never green on a policy whose own pill is not green — a failed extraction included. | `asset-status.test.ts`, `asset-rows.test.tsx`; the live spec's Honda Civic row |
| Matching: zero silent merges in the fixture run; every uncertain match produced a confirmation prompt | **First half met; second half not built.** Uncertain pairs are left separate and no prompt exists, because an answer could not be stored. | `asset-derivation.test.ts`; the live spec's pet, mask, homoglyph and two-flats assertions |
| Agent portfolio view still works and shows the same assets | **Not met.** The agent's views are untouched and still work; they show no assets. That is Stage 2 (STEP0 §3.3). | No agent file is in the diff |
| SECURITY.md and REVIEW.md: CRITICAL 0 | **REVIEW.md:** the first review recorded CRITICAL 1; see `REVIEW.md` for the re-review of this build. No SECURITY.md: Stage 1 adds no table, no server action and no route (H-014). | `REVIEW.md` |

## 5. What the first review found, and what changed

| Finding | What was wrong | What changed | Now held by |
|---|---|---|---|
| **C1** | A policy whose extraction failed (`action_needed`, `incomplete`, placeholder identity) counted as "in force", so its car was green on a document nobody had read — possibly on the ingestion default end date. | Only a policy whose own pill is `active` or `expiring_soon` may make the statement. A new state, «Απαιτείται ενέργεια» (amber), and a note beside any other statement. | `asset-status.test.ts` (probe `probeAdmitsNeedsReview`), `asset-rows.test.tsx` (five stored shapes through the real modules), live spec |
| **M1** | The home page's expired / not-analysed / failed counts linked to a wallet that showed grouped rows, the counted policy folded inside a green one. | Under a status filter the wallet lists policies and hides the switch. | `asset-rows.test.tsx` (rendered wallet, all three doors), live spec at three widths |
| **M2** | «Λήγει σε 25 ημέρες» said nothing about a policy on the same car ending in 5. | `endingSooner` → «1 λήγει νωρίτερα». | `asset-status.test.ts` (probe `probeHidesTheSoonerOne`), `asset-view.test.ts`, live spec |
| **M3** | The home page composed its rows on the server and the wallet in the browser: two clocks, one fact. | One function, `lib/assets/asset-rows.ts`, called by both pages with the request's `now`. The wallet's client component receives finished rows. `now` is a required parameter in every asset module. | `asset-status-reads-dates-only.test.ts` rule 3 (probes `asset-row-second-composition.tsx.txt`, `asset-reads-own-clock.ts.txt`), `asset-rows.test.tsx` |
| **M4** | Two flats in one building share an address to the last character and became one home; two homes on streets of one name were indistinguishable on screen. | Policies at one address that state **different** floor areas are different homes; a policy there with no stated size stands alone. A home row shows its locality, and its size when the address is shared. | `asset-derivation.test.ts` (probe `probeLinksOnAddressAlone`), live spec |
| **M5** | A policy number uploaded twice read «2 ασφαλιστήρια · 300 €» with no word on why two policies cost one premium. | «1 διπλή καταχώριση δεν προσμετράται ξανά» beside the cost. | `asset-view.test.ts` |
| **M6** | The home page lost every policy that belongs to no asset, and each policy's "not analysed" line. | Ungrouped policies keep their policy rows on the home page; a never-analysed policy inside an asset is said on the row. | `asset-rows.test.tsx`, live spec |
| **M7** | Claims this document and the first commit message made that the code did not support. | This document rewritten; the criterion above reads "not met"; the commit history on the branch was rewritten before it was first pushed, so no inaccurate message was published. | — |
| **M8** | Guards that passed for the wrong reason. | See §6. | — |
| m1 | Switch buttons 40px tall. | `min-h-11`. | `asset-rows.test.tsx`, live spec (measured) |
| m2 | A malformed `#hash` threw; the open-on-arrival effect re-ran on every remount. | One effect in `PolicyWallet`, guarded, run once. | — (no test) |
| m3 | A currency code Intl rejects took the whole arrangement down, silently. | Shown as written; the fail-safe log now names the policies. | `asset-view.test.ts`, `asset-rows.test.tsx` |
| m5 | `asset.count` was defined as a wallet-wide figure but rendered the filtered one. | The definition now says "currently listed". | `count-keys.ts` |
| p1, p3 | The lead promised a date over rows that print days; «Unknown Yaris». | Lead reworded; «Unknown», «Άγνωστο», «N/A» and a dash are not names. | `asset-derivation.test.ts` |

Not changed, by decision: m4 (commercial marine policies land under «Υπόλοιπα ασφαλιστήρια»), m6 (during the first-run tour a home-page asset link lands on the flat list), m7 (a hash collision could give one asset two ids on two pages), p2, p4, p5, p6. They are listed in §8.

## 6. Guards

"Probe" means a committed input the guard is shown to reject. Where there is none, the table says so.

| Guard | What it walks | Probe |
|---|---|---|
| `tests/unit/asset-status.test.ts` | Every household of 1–4 policies over 11 per-policy states (16,104), compared **field for field** with a second statement of the rules | Six probe resolvers in the file, each rejected on a named household: admits a failed extraction; assumes cover over unread documents; lets one expired policy expire the asset; quotes a cancelled policy's scheduled date; hides the sooner-ending policy; says nothing at all |
| `tests/unit/asset-derivation.test.ts` | One invariant checker over a 29-policy household holding every case in STEP0 §3.4 plus the two-flats case; 170 irregular document shapes that must not throw | Four probe groupers in the file: keys on the raw identifier; ignores the owner; hides policies behind the group; links homes on the address alone |
| `tests/unit/asset-status-reads-dates-only.test.ts` | Rule 1: every file under `lib/assets/` and `components/assets/` plus `AssetGroups.tsx`. Rules 2 and 3: every `.ts`/`.tsx` under `app/`, `components/`, `lib/` | `guard-probes/asset-status-gap-import.ts.txt`, `asset-status-dynamic-score-import.ts.txt`, `asset-statement-second-composer.tsx.txt`, `asset-statement-aliased-composer.tsx.txt`, `asset-row-second-composition.tsx.txt`, `asset-reads-own-clock.ts.txt`; green on `asset-status-clean.ts.txt` |
| `tests/unit/asset-rows.test.tsx` | Stored policies → real `buildAssetRows` → rendered `AssetSummary`, `HomeAssetsSection`, `AssetGroups` and `PolicyWallet` | **No committed probe.** Shown red once, by hand, by reintroducing seven of the reviewed defects in turn (C1, M1, M2, M4, M5, M6, and a row shown with fewer members than its count); each was caught and the change reverted |
| `tests/unit/asset-view.test.ts` | The row's wording and cost against the real Greek bundle | **No probe** — assertions on exact strings |
| `tests/unit/asset-arrangement-fallback.test.ts` | The flag reader and the fail-safe wrapper | **No probe** |
| `tests/measure/dashboard-assets.spec.ts` | The live wallet, home page and status doors at 320 / 390 / 430px | **No probe.** It did find one product defect — the pre-existing pill overflow in §1 |

Full unit suite on this build: see the PR description for the count from the final run. Type-check, ESLint, `audit:api-auth`, `lint:i18n-changed`, `lint:utf8` and `lint:encoding` pass; `npm run build` exits 0.

## 7. Not built, and what each needs

| Item | Needs |
|---|---|
| The three-table migration, backfill, `getAssetAccess` | A permitted route to both databases; the production profile H-012 still owes; PREVIEW-USES-STAGING-SUPABASE |
| Prompts («is this the same car?»), owner assign / split / reassign | The tables. The prompt wording is not approved as drafted (H-015.3) |
| Two policies on one pet as one row | A stored answer to the prompt, or a microchip on both documents |
| `person` and `business` assets | The tables (H-016) |
| Agent "by asset" view | The read-only projection in STEP0 §3.3 |
| An asset page with its own URL | An asset id that outlives a render |

## 8. Known limits of what shipped

- **Two flats that state the same size, or no size, at one address are still one row.** The schema holds no floor or unit; only a differing stated floor area splits an address. Stage 2's prompt is the real answer.
- A plate printed «ΖΗΤ-5555» on one document and «ΖΗΤ 5555» on another is two rows. Widening the key would change what the duplicate-cover rule reports, so it is a prompt case.
- Two assets can look identical on screen: a Greek/Latin homoglyph pair, or two pet policies under one name.
- In a green row, a policy that ends earlier than the quoted date is mentioned only when it falls inside the 30-day window (COPY.md finding B; H-018).
- A green row can rest on a policy that was typed in by hand and never analysed. The row says «1 δεν έχει αναλυθεί»; the date is the one that was typed.
- A policy that needs action still counts in the row's cost, as it does in the wallet total (one definition of the money, `premium-footprint.ts`).
- The policy cards in the flat list still resolve their status in the browser, as they did before this series. Asset rows, and the pills inside them, are resolved on the server. Around Athens midnight a card and the same policy's line inside an asset row can differ for a moment. Moving the cards to server values is a separate change.
- The home page and the wallet are two requests, so each is resolved at its own instant.
- «για την περίοδο ασφάλισης» labels a sum whose policies may run for different terms. Premiums are shown in whole euros, as the wallet total is.
- A floor area is printed «85 τ.μ.» in both languages, as `policyAssetIdentifier` already prints it.
- The home page reads the viewer's own policies; the wallet also lists a family wallet's. The home section therefore prints no total.
- During the first-run tour the wallet opens on the flat list, so a home-page asset link lands there with nothing opened (m6).
- Commercial marine policies (`marine_*`) show a registry number on their card and are listed under «Υπόλοιπα ασφαλιστήρια» (m4).
- An asset's id is a hash of its owner and subject. A collision is resolved in first-seen order per page, so in that (very unlikely) case the home link would miss its row (m7).
- The table view and its delete column are not reachable from the grouped view; deletion remains on the policy page (p4).
- The policy-level pills («ΑΓΝΩΣΤΗ ΔΙΑΡΚΕΙΑ», «ΑΝΑΛΥΣΗ…») use different words from the row-level ones («Δεν διαβάστηκε η λήξη», «Η ανάγνωση συνεχίζεται») (p5).
- A value in `acordData` that is not a string where the schema says string (an object as a plate) would be shown as text. That is how `policyAssetIdentifier` already behaves on wallet rows.
