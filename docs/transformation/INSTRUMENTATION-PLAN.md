# Instrumentation plan (§5.5.6)

Agreed before instrumentation begins, because anything not on this list becomes permanently
invisible the moment the attribute scan becomes authoritative.

## Current coverage — why this is urgent

| attribute | occurrences | where |
|---|---|---|
| `data-fact` | 8 | `components/wallet/policy-detail/PolicyHead.tsx`, `KeyDatesCard.tsx` — nowhere else |
| `data-count` | 3 | scattered |
| `data-action` | 0 | — |

So on 22 of the 24 B2C surfaces an attribute scan today returns **zero duplicate facts**, and that
zero means "nothing is instrumented", not "nothing is duplicated". §5.2 anticipates exactly this
and requires the baseline to record BOTH the attribute scan and a parallel value scan. That dual
recording is mandatory until this plan is fully applied, and the value scan is the authoritative
one until then.

## Naming

`data-fact="<namespace>.<key>"` · `data-action="<verb>"` · `data-count="<namespace>.<key>"`

Namespace is the **fact's owner**, never the surface that happens to render it. `policy.insurer`
is the same fact on the wallet, the dashboard and the renewal timeline — that is the whole point,
and namespacing by surface would make the cross-surface duplicate undetectable.

## Fact keys

**`policy.*`** — `insurer` · `number` · `line` · `status` · `startDate` · `endDate` ·
`daysRemaining` · `premium` · `premiumFrequency` · `insuredValue` · `deductible` · `summary`

`status`, `endDate` and `daysRemaining` all come from ONE `resolvePolicyLifecycle` call
(`lib/policy-status.ts`). Three elements, three attributes, one source — a client that re-derives
the day count with `(end - Date.now()) / 86_400_000` disagrees with it around Athens midnight, and
the attributes are what make that disagreement measurable rather than arguable.

**`portfolio.*`** — `policyCount` · `activeCount` · `expiredCount` · `expiringCount` ·
`unreadCount` · `totalAnnualPremium` · `analysedCount` · `neverAnalysedCount` · `failedCount`

**`gap.*`** — `title` · `severity` · `openCount` · `concept`
**`score.*`** — `value` · `delta` · `basis`
**`advisor.*`** — `name` · `firm` · `phone` · `email`
**`asset.*`** — `label` · `policyCount` · `status` · `cost` *(LIVE since PW-ASSET-01
Stage 1, 2026-11-24. An asset is DERIVED at render time by `lib/assets/derive-assets.ts` — policies of
one owner with a byte-equal `policyAssetSubjectKey`; nothing is stored. `label`, `status`, `cost` and
`policyCount` are subject-scoped by the derived asset id, worded once in `lib/assets/asset-view.ts`
and composed once per request, on the server, in `lib/assets/asset-rows.ts` — the wallet's client
component lays the rows out and computes none of them. There is no count of assets: uncertain matches
are never merged, so a number of rows would be read as a number of things insured.
`portfolio.ungroupedPolicyCount` is the complement of the rows: with no filter on,
Σ `asset.policyCount` + `portfolio.ungroupedPolicyCount` = the policies the page lists. Under a STATUS
filter (`/wallet?status=…`) the wallet lists policies, not asset rows, so neither key renders.)* · `identifier` *(LIVE
since P5-wallet-01: the plate / address short form / pet's name on the renewal-timeline row,
resolved only by `policyAssetIdentifier` — `lib/wallet/policy-identity.ts`. Subject-scoped by the
POLICY id, because no asset entity exists yet and the policy row is where it renders.)*

## Count keys

Every rendered quantity carries `data-count`, including one rendered as prose («3 ασφαλιστήρια
λήγουν…»). The count metric compares *instances of one key*, so a number with no key is invisible
to it.

`portfolio.policyCount` · `portfolio.activeCount` · `portfolio.expiredCount` ·
`portfolio.expiringCount` · `portfolio.unreadCount` · `gap.openCount` · `gap.riskCategoryCount` ·
`recommendation.openCount` · `notification.unreadCount` · `plan.stepsTotal` · `plan.stepsDone` ·
`document.count`

**Where two keys legitimately count different things they get different keys** — never the same
key with a note. `portfolio.expiringCount` over a 30-day window and a 45-day window are two facts,
not one fact rendered twice, and the §2.6 defect ("«2 λήγουν σύντομα» above «3 … μέσα σε 45
ημέρες»") is a *labelling* failure that separate keys plus a visible window make impossible to
restate.

### Additions ratified 2026-08-25 (V2-P1-11, §6.7)

The registry's machine mirror is **`lib/instrumentation/count-keys.ts`** — every key below is
defined there, and `tests/unit/count-instrumentation-registry.test.tsx` fails on any key used in
`app/`, `components/` or `lib/` that the registry does not carry. Add to BOTH in one change.

New count keys (definitions in the registry):

- `portfolio.activeCount` · `portfolio.attentionCount` · `portfolio.attentionCollapsedCount` ·
  `portfolio.coverageActiveCount` · `portfolio.policiesWithFindingsCount` ·
  `portfolio.renewalsNext180Count` · `portfolio.expiringWithin45Count` ·
  `portfolio.neverAnalysedCount` · `portfolio.failedCount` ·
  `portfolio.premiumUnknownDurationCount` · `portfolio.premiumNoAmountCount` ·
  `portfolio.premiumOtherCurrencyCount`
- `intelligence.price` — final monthly price per agent on both the public offer and the protected subscription page.
- `gap.severityCount` *(subject-scoped by severity; the four values sum to `gap.openCount`)*
- `household.memberCount` · `household.dependantCount` · `household.assetCount` ·
  `household.obligationCount` — the same facts on the risk-profile household card and the risk
  graph headline, which is the cross-check
- `riskGraph.nodeCount` · `riskGraph.riskCount` · `riskGraph.stateCount` *(subject-scoped)*
- `profile.lowConfidenceDimensionCount`
- `branch.policyCount` · `branch.recommendationCount` *(both subject-scoped by branch)*
- `policy.renewalCheckpointCount` *(subject-scoped by policy)*
- `review.findingsAtOpen`
- `entitlement.policyLimit` · `entitlement.freeInsightLimit` — plan limits are NEVER portfolio
  facts; «έως 10 ασφαλιστήρια» grouped with the policy count was the value scan's false positive

New fact keys: `portfolio.branchPremium` *(subject-scoped)* · `profile.healthIndex` ·
`profile.healthComponent` *(subject-scoped)* · `profile.daysSinceAssessment` ·
`riskDimension.provenance` *(subject-scoped; F2 — replaced `riskDimension.score`, which is retired with the number it marked)* · `riskDimension.disclosure` · `gap.citation` *(F5)* · `review.scoreAtOpen`. Retired by PW-TRANSPARENCY-02 F2: `riskDimension.score`, `agent.portfolioCompleteness`. The policy-detail surface's
pre-plan spellings (`policy.insurerName`, `policy.policyNumber`, `policy.premiumAmount`,
`policy.expiryDate`, `policy.status`, `policy.insuredSubject`, `policy.attention`) are registered
as LEGACY — renaming them must regenerate the policy-detail baselines, so it is a deliberate
follow-up, not a registry side effect. `renewals.upcoming` (a pre-plan coinage) is retired in
favour of `portfolio.renewalsNext180Count`, whose label now states the window.

**Subject scoping.** A key that legitimately renders once per subject on one page — a branch
tile, a renewal row, a severity chip — carries `data-count-subject` / `data-fact-subject` with
the subject's stable id on the same element, and the scan groups by key+subject. Without it,
every list reads as one key contradicting itself; with it, a genuine contradiction (two values
for one subject) is still caught.

**Deliberately NOT instrumented** (recorded so the omission is a decision, not a gap): wizard
step indicators («1/3» in QuickStart) and pagination controls — control state, not facts about
the portfolio; dates rendered without a quantity (a date is a fact but not a count — it may
carry `policy.endDate`/`policy.startDate` as data-fact where already composed as its own element);
**historical notification bodies** («6 νέες προτάσεις για εσάς», «Εντοπίσαμε 2 κενά κάλυψης» on
/notifications) — their numbers were true at SEND time, so labelling them with live keys would
report history as contradiction; and **composed prose whose first numeral is not the fact**
(the `motor_expiring_soon` smart card's evidence line embeds a policy ref like «ΣΥΜΒ-2025-MOT-EXP»
before the day count, so the collector's first-number rule would read 2025 — instrumenting it
would assert a wrong value; the real fix is composing that line in parts at the source, which is
a lib/services change, not a label).

### Additions ratified 2026-08-25 (V2-P2-02, the timeline's relocation into Ρυθμίσεις)

New count keys (definitions in the registry): `timeline.entryCount` (the activity history's «Όλα»
chip — the getTimeline 60-entry window, never the account's lifetime) · `timeline.kindCount`
*(subject-scoped by entry kind; sums to `timeline.entryCount`)* · `timeline.groupSize`
*(subject-scoped by group id — how many identical consecutive rows a collapsed T-06 group stands
for)*. New fact key: `timeline.scoreDelta` *(subject-scoped by entry id; renders only when
`comparableScores` held on both sides)*.

### Additions ratified 2026-08-27 (Phase 5 precondition — countConsistency corroboration)

No new keys; four standing decisions:

- **`notification.unreadCount` is LIVE** (was RESERVED). Render sites: the shell's mobile-header
  bell badge, the agent nav's more-tab badge, the desktop user-menu row. The badges saturate at
  «9+», which the collector extracts as **9** — the saturation threshold must stay identical on
  every badge site, and a surface that renders the exact count above 9 beside a saturated badge
  is a real disagreement to a reader, so the metric firing there is signal, not noise.
- **`asset.identifier` extends to the wallet list** — the card's LOB line («Αυτοκίνητο ·
  ΙΚΖ-4821») and the table's secondary line now mark the identifier, same key and subject
  discipline as the renewal-timeline row. The plate is an IDENTIFIER, never a count: the fact
  channel is what tells the scan so.
- **Composed prose with a leading quantity maps through
  `lib/instrumentation/reason-count-keys.ts`.** A recommendation's `personalReason` arrives
  pre-composed from the risk engine; the map (keyed on `riskId`) names the count key for reasons
  whose FIRST numeral is a registered quantity — today `life_dependents` →
  `household.dependantCount`, which deliberately unifies the questionnaire derivation
  (`totalDependents`) with the risk-graph one: a divergence is a §2.8 finding. A reason whose
  first numeral is anything else stays unmapped and therefore honestly unmeasured.
- **Window constants stay unmeasured on purpose.** «Εντός 30 ημερών» (the expiring tile's hint)
  and any label whose ONLY numeral is the window is copy about a fact, not a fact render;
  labelling it with the count's key would extract the window as the count and manufacture a
  false contradiction. Where the window shares a sentence WITH the count («11 ασφαλιστήρια με
  ανανέωση εντός 6 μηνών»), the attribute goes on the whole phrase — the collector's
  first-number rule reads the count and the window becomes measured context. Standalone window
  copy remains in the collector's `unmeasurable` list, which is the honest place for it.

### Additions ratified 2026-09-03 (first-stage onboarding — the needs layer)

`needs.priorityCount` · `needs.unsureCount`

Layer 1 of the needs → coverage → gap model. `needs.priorityCount` is the number of derived
protection priorities whose importance is not `watch` — high, medium and needs_review — over the
WHOLE derived set, the same number on every surface (`priorityCount()` in
lib/protection/priority-count.ts); it is never a count of the rows a surface happens to render, and
the onboarding map's lead sentence carries no number at all. `needs.unsureCount` is the number of
onboarding screens answered «δεν είμαι σίγουρος/η». Neither is a score and neither may be summed
with a coverage count: they describe what the customer said matters, not what any policy does.
(Redefined 2026-09-04: the map's head said «5 σημεία», its lead «3 πράγματα» and the home «6» for
the same idea.)

### Additions ratified 2026-09-04 (the personal risk profile — attention areas)

`attention.areaCount` · `attention.unknownCount` · `attention.coveredCount`

The composed view of docs/planning/PERSONAL_RISK_PROFILE.md: how many attention areas a
surface renders, how many are still «Δεν το ξεκαθαρίσαμε ακόμη» (a deciding fact unknown), and
how many «φαίνεται να καλύπτονται» (a held policy the catalogue accepts — with or without its
limits read). They count AREAS in a state. None is a score, none may be added to another, and
`coveredCount` must never render as reassurance over an area the check did not cover.

### Additions ratified 2026-09-07 («Καλύψεις & κενά» — the coverage status)

Counts (page-level): `branch.coveredCount` · `branch.findingCount` · `branch.noPolicyCount` ·
`branch.notCheckedCount` · `branch.underReviewOnlyCount` · `branch.relevantCount` · `gap.lockedCount` ·
`branch.notRecordedCount` (added 2026-09-07 after the production smoke: the live recording-class findings across the
relevant branches, rendered as one sentence under the four doors — a recording rule changes no status, so the
sentence is what reconciles «Μερική κάλυψη 0» with a findings list that is not empty).
Facts (subject-scoped by branch): `branch.coverageStatus` · `branch.checkedPoints`. Count (subject-scoped
by branch): `branch.openFindingCount` — the classified coverage-class findings a «Μερική κάλυψη» row quotes.

One derivation, `lib/protection/coverage-status.ts`, composed from the branch overview, the
composition's two lines, the findings provenance and the authored catalogue. The four status
counts plus `underReviewOnlyCount` sum to `relevantCount` (every branch the person's profile
expects or the wallet holds); branches held elsewhere or neither expected nor held are disclosed
in sentences, never counted. `coveredCount` counts branches that APPEAR covered — an in-force read
policy, a current run, every attempted coverage check judged, none fired — and every render of
that word carries `branch.checkedPoints` («Ελέγξαμε {covered} από {checked} σημεία»). Under-review
findings never enter `findingCount`; recording-class findings («δεν καταγράφεται») never change a
status. Severity is not read. The dashboard's branch map projects the same status onto its tile
words (`toTileState`), so the two surfaces cannot disagree about one branch.

### Additions ratified 2026-09-24 (partner referrals)

New fact key: `benefits.offerUsed` *(subject-scoped by offer id)* — on `/benefits`, the date this
person last used a partner offer, from their own `partner_referrals` rows. Advisors never see it.

### Additions ratified 2026-09-24 (prevention brief — benefit reminder, daily nudge, health share)

New fact keys: `wellness.checkupBenefit` *(subject-scoped by policy id)* — what a health policy's
reading says about an annual check-up, worded by how sure the evidence is; `wellness.checkupIntent`
*(policy id)* — the person's own choice about it, never a medical result; `wellness.dailyNudge`
*(Athens date)* — the day's general habit nudge, the same for everyone; `wellness.healthShare`
*(relationship id)* and `customer.healthShare` *(customer id)* — the consented snapshot, on the
customer's panel and on the advisor's customer page (each advisor render is logged).

### Additions ratified 2026-09-24 (spec-v2 Phase 7 — utilities)

New fact keys, all *subject-scoped by policy id*: `policy.viewerNote` — the viewer's own private
note on the policy page, never shown to the advisor or the family; `policy.renewalDifferential` —
the compare-with-previous card, rendered only when two documents of the chain were read;
`policy.digitalCard` — the printable/shareable card at `/wallet/[id]/card` (identity through
policy-identity, expiry through resolvePolicyLifecycle, the document-stated assistance numbers).

### Additions ratified 2026-09-23 (spec-v2 Phase 5 — family wallet)

New fact key: `policy.familyOwner` *(subject-scoped by policy id)* — on a wallet row that belongs
to a family wallet the viewer is a member of, whose it is. Rendered only on rows the membership
arm of `computePolicyAccess` would let the viewer open.

### Additions ratified 2026-11-25 (journeys audit B9 — family members on the home)

New count key: `family.sharedPolicyCount` *(subject-scoped by the wallet's position in the
viewer's membership list — never the owner's user id)* — on the home's «Μοιρασμένα μαζί σας» row,
how many policies one family wallet shares with the viewer. Counted by
`lib/wallet/family-visibility.ts`, the same set `/wallet` lists, so the two surfaces cannot
disagree. Deliberately NOT a `portfolio.*` key: the home's portfolio figures stay the viewer's own
rows (V2_SPEC_ROADMAP_STATUS §3, "§13 family dashboard merging").

### Additions ratified 2026-09-23 (spec-v2 Phase 4 — wellness)

New fact keys: `wellness.checkupStatus` *(subject-scoped by policy id)* — the status the person
set for this year's annual check-up on a health policy; `wellness.score` *(subject-scoped by
category)* — the self-assessment's attention score, a fixed table over consented answers. Both
render only on `/wellness`; the dashboard nudge carries no number.

### Additions ratified 2026-09-23 (spec-v2 Phase 1.2 — branch quick facts)

New fact key: `policy.quickFact` *(subject-scoped by `<policy id>:<fact key>`)* — the wallet
card's glanceable per-branch facts (hospital class, coordination centre, green card, ENFIA and
the three perils, fund value, microchip, annual limit…). One resolver, `lib/wallet/quick-facts.ts`,
renders a fact only when the extraction stated it and routes strings through
`unreadable-value`, so a chip never comes from silence or from a mask. Also `policy.nickname`
*(subject-scoped by policy id)* — the owner-typed name (§10.1), never extracted.

### Additions ratified 2026-09-23 (spec-v2 Phase 0.6 — silent advisor actions)

New fact key: `policy.addedByAdvisor` *(subject-scoped by policy id)* — the wallet card marks a
policy on which the advisor uploaded a document («Έγγραφο από τον σύμβουλο»), resolved from the
document's `source`, which `attachRenewalDocument` now names after the actor. Spec v2 §12.3 /
Journey 6: an advisor-added document is visible as theirs, and the owner is told
(`agent_document_added`).

## Action verbs

`upload` · `analyse` · `viewPolicy` · `viewGap` · `renew` · `contactAdvisor` · `callClaims` ·
`share` · `revokeShare` · `upgrade` · `deletePolicy` · `editPolicy` · `downloadDocument` ·
`dismiss` · `confirmObligation` · `reviewCoverage`

**`reviewCoverage` added 2026-08-23** (Orchestrator adjudication, P1-01). No listed verb fitted a
navigate-to-insights CTA, and the implementation agent flagged it rather than silently coining one
or leaving the control uninstrumented. Flagging was the right call: an unlisted verb that nobody
ratifies is how the namespace forks.

`data-action` measures a *different* defect from `data-fact`: one quote CTA rendered three times
is one duplicated action, not three duplicated facts, and the fix is different (consolidate the
call to action, versus link the second render site to the first).

## Rules

1. **One fact, one element, one place.** The attribute goes on the element that renders the
   value, not on a wrapper containing it.
2. **Instrument as you go.** Every Phase 1 item instruments everything it renders or touches.
   Instrumentation deferred to the end does not happen.
3. **A fact rendered as prose is still a fact.** «Λήγει σε 12 ημέρες» carries
   `data-fact="policy.daysRemaining"`.
4. **Never instrument a value you did not resolve through its single source** — identity through
   `lib/wallet/policy-identity.ts`, lifecycle through `resolvePolicyLifecycle`, severity through
   `describeSeverity()`. The attribute asserts "this is that fact", so it must actually be.
5. Baselines record attribute scan AND value scan until coverage is complete.

- `prevention.item`: one benefit or authored action per stable item key in the selected view. Progress is self-reported, never provider confirmation.
