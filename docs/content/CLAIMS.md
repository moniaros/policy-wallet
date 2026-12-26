# PW-VOICE-01 — CLAIMS

Every factual claim in customer-facing Greek traces to a row here naming its **source of
truth**. A claim with no row is a **V8 finding (Blocking)** and is removed, not reworded —
«ίσως», «μπορεί να» and «έως» in front of an unsupported number are the same defect.

**Step-0 calibration.** The brief's named defects — `500+` policyholders, `10.000+` analysed,
`98%` accuracy, testimonials — return **zero hits** in the 9,926-string corpus. The August
2026 marketing audit records «no fabrications anywhere» and the launch report shows «98%
match» reworded; the guards `no-fabricated-public-count` and `marketing-mock-honesty` are
the existing claims-guard for those shapes and are green. What this table does is cover
the claims that *do* exist (149 non-composed numeric statements, 144 distinct).

| # | Claim (as worded) | Where | Source of truth | Status |
|---|---|---|---|---|
| C1 | free plan: 3 ασφαλιστήρια, χωρίς κάρτα | pricing, product FAQ, CTA reassurance, help | `DEFAULT_ENTITLEMENT_LIMITS.free.policies` — pinned by `cta-reassurance-single-source`, `help-content-factual` | sourced |
| C2 | Plus: έως 10 ασφαλιστήρια · Family: έως 25 (the old «Pro: απεριόριστα» was false and its dead key `dashboard.home.freePlanHint` is deleted, PW-CONTENT-02) | settings | plan entitlements (`lib/subscription-entitlements.ts`) | sourced — verify the Plus figure against the live plan row in Round 1 |
| C3 | reminders 90 / 60 / 30 / 15 / 7 / 3 ημέρες πριν τη λήξη (Plus και Family) — ο Free παίρνει ένα email 30 ημέρες πριν (`lib/renewals/milestones.ts`, `renewal.service.ts`; PW-CONTENT-02) | dashboard, renewals, help, digest | notification registry windows — pinned by `help-content-factual` (`/90, 60, 30, 15 (and\|και) 7/`) | sourced |
| C4 | 50 κανόνες σε 14 κλάδους | /methodology, home | `PUBLIC_COUNTS` (catalogue-derived) — literal fails the build | sourced |
| C5 | έως 10 αρχεία με μία κίνηση · έως 100 πελάτες στο Agent Starter | /solutions/agents | bulk-upload limit constant · agent entitlements | sourced — cite the constants by name in Round 1 |
| C6 | Οι τιμές περιλαμβάνουν 24% ΦΠΑ | agent pricing | Greek VAT law | sourced |
| C7 | «μόνο μία μικρή μειοψηφία κατοικιών διαθέτει ασφάλιση — σύμφωνα με την ΕΑΕΕ» | guide | `guide.sources[]` (ΕΑΕΕ) — `sources-freshness` guard | sourced |
| C8 | σεισμός «ενδεικτικά λίγα ευρώ ανά 1.000 ευρώ κεφαλαίου» | guide | unsupported rate table and market ranges removed on 2026-10-21 | **removed** |
| C9 | «14 ημέρες δωρεάν δοκιμή», «μία φορά ανά άτομο» (2026-12-23: enforced at checkout by `lib/billing/once-per-person.ts`, guard `free-offers-once-per-person.test.ts`) | `lib/pricing/trial-disclosure.ts` (rendered by PricingCard, PricingPreview, UpgradeModal, PricingComparison, CarriedPlanCard, the sign-up confirmation page, Stripe `custom_text`) | **`plans.trial_days`** → `lib/billing.ts:90` (`plan.trialDays ?? TRIAL_DAYS_BY_PLAN[planId]`) → `subscription_data.trial_period_days` → the webhook's `trialing → active` (`stripe-lifecycle.ts:31`) | **sourced 2026-09-15 (H-V07 closed).** Verified against production: `ph-pro` (Family) `trial_days = 14`; every other plan row is 0. The modal renders the line only when `tierPricing('pro').trialDays > 0`, so if an admin sets the column to 0 the claim removes itself — the reason this could never go stale in the UI. Stripe's own prices carry no trial (`recurring.trial_period_days` is null on all ten); the trial comes solely from the row, and the live product metadata `trial_days: "14"` on `prod_V6x9C36oguX5iL` is a mirror, enforcing nothing. **Defect found underneath and fixed (#359):** the deprecated `/api/stripe/checkout` hardcoded 14 days for `plus` too, which production data shows the catalogue never granted. |
| C10 | «Οι περισσότεροι ασφαλιστές προσφέρουν 5-15% έκπτωση» (multi-policy) | `lib/services/analysis/deterministic-savings.ts` | none — a market statistic stated as fact, in product voice | **applied Round 1** — number removed; the line now asks the ασφαλιστής whether a multi-policy discount applies |
| C11 | «σε λιγότερο από 1 λεπτό» (upload) | `help.shortcuts.uploadDesc` | none measured | **applied Round 1** — figure dropped |
| C12 | «Όλα καθαρά για τις επόμενες 30 ημέρες!» | `status.allClear30Days` | the check's denominator | **applied Round 1** — «Στα ελεγμένα: καμία ενέργεια για 30 ημέρες.» names its scope |
| C13 | «Ελέγξαμε N ασφαλιστήρια και δεν εντοπίσαμε κενά» | `dashboard.home.noGapsAmongAssessed*`, `protection.gaps.allClear*` | the assessed count — this is the *correct* shape (denominator stated) | sourced, model for C12 |
| C14 | 12–18 μήνες horizon (onboarding question) | onboarding | question wording, not a claim | n/a |
| C15 | «Αυξάνοντάς την σε €100-150 μειώνετε συνήθως το ασφάλιστρο κατά 5-10%» | `deterministic-savings.ts` (deductible tip) | none — a market rule of thumb stated as fact, and advice in platform voice (V9) | **found and applied Round 1** — numbers removed, the sentence now asks the ασφαλιστής; the whole savings module is attributed to the partner |
| C16 | preventive calendar intervals (πίεση κάθε έτος, λιπίδια 40+/5 έτη, γλυκόζη 45+/3 έτη, τεστ Παπ 21–65/3 έτη, μαστογραφία 50–69/2 έτη, παχύ έντερο 50–74/2 έτη) | `/wellness` (`lib/wellness/preventive.ts`) | general adult preventive guidance, labelled «γενική οδηγία» with «επιβεβαιώστε με τον γιατρό σας» on every card; no coverage claim is attached to any interval | **RETIRED 2026-09-24** (prevention brief: no individual screening schedule from age or sex; the calendar no longer renders, guard `wellness-no-individual-screening-schedule`). Was: sourced 2026-09-23 — cite the national screening programme by name when its page is added to `guide.sources[]` |
| C17 | daily habit nudges (e.g. «Περπατήστε 15 λεπτά σήμερα», «Πιείτε ένα ποτήρι νερό») | `/wellness`, home, opt-in push (`wellness.nudges.*`) | general everyday habits, the same for everyone, no medical claim, labelled «Γενικές ιδέες για την καθημερινότητα, όχι ιατρική συμβουλή»; the only number is a duration the person can choose to follow | authored 2026-09-24, no external figure is quoted |

Rows C1–C7 are re-verified, not re-argued, in each round. New numeric claims found by the
Round-1 audit get a row **before** they are edited. The composed strings (298) are not in
this table yet — their assembled outputs are measured in the Round-1 fixture matrix and
their numbers (counts, days, amounts) come from data, not copy.

**Round-2 retirements (2026-09-13).** Two timing promises had no row and were removed, not softened: `wallet.emptyState.benefit` «σε λιγότερο από 30 δευτερόλεπτα» and `role-copy createAccountSubtitle` «σε λιγότερο από 2 λεπτά». The claims-guard now matches «σε λιγότερο από N λεπτά/δευτερόλεπτα» for any N (it knew only «1 λεπτό»); the probe carries a «2 λεπτά» line. The public agents-page demo's «Σκορ Προστασίας 87/100» (no row; the product computes no score since Aug 2026) is removed under D-V07.

**C8 re-read (2026-09-15) — larger than the row described, and left alone deliberately.**
The summary's «ενδεικτικά λίγα ευρώ ανά 1.000 ευρώ κεφαλαίου» is not an isolated hedged
figure: it is a plain-language restatement of a full indicative rate table in the guide's
own body (`poso-kostizei-i-asfalisi-seismou` — 0,5‰ / 1‰ / 3‰ with worked examples at
100.000 / 150.000 / 250.000 €, plus the 2 % deductible and a «100 τ.μ.» FAQ). Dropping the
figure from the summary alone would leave the summary vaguer than the article it
summarises, and the `metaDescription` promises «ενδεικτικά κόστη». So the real choice is
not a rewrite: either the rate basis gets named in the guide's `sources[]` (today it
carries ΕΑΕΕ, ΑΑΔΕ and the Bank of Greece, none tied to the coefficients), or the whole
rate apparatus comes out. That is an editorial call on a genuinely useful guide, so C8 is
**re-raised for the owner** rather than half-applied. Status unchanged: **needs source**.


**C8 closed — 2026-10-21:** Under the owner’s explicit request to correct public legal/factual content, removed the unsupported earthquake price/rate table and market ranges. Retained only a clearly hypothetical deductible calculation. See `docs/audits/public-language-legal-2026-10-21.md`.

| C18 | Schengen visa application: ελάχιστη ταξιδιωτική ιατρική κάλυψη 30.000 € | `/product/travel` (FAQ + JSON-LD, page copy), guides, glossary | **Regulation (EC) No 810/2009 (Visa Code), Article 15(3):** «The minimum coverage shall be EUR 30 000.» OJ L 243, 15.9.2009, p. 1 — EUR-Lex CELEX 32009R0810, read from the official HTML 2026-10-22 (owner supplied the article; the sentence is in paragraph 3). Scope: applicants for a uniform visa; wording is limited to «minimum medical cover for the visa application». | sourced |

| C19 | «Εξοικονομείτε ~21 € τον χρόνο» (Plus) / «~29 €» (Family): ετήσια έναντι 12 μηνιαίων | /pricing, home preview, /upgrade, UpgradeModal | **computed** `annualSavingEur(monthly, annual)` = round(12 × monthly − annual) from the plan row (`lib/pricing/annual-savings.ts`); null (no line) when annual is not cheaper — production rows 2026-10-22: 4,99 / 39 and 8,99 / 79 | sourced (computed, never typed; guard `annual-savings-derived.test.ts`) |
| C20 | «5 / 50 / 150 / 400 αναλύσεις τον μήνα» (Agent Free / Starter / Pro / Agency) | /pricing, /agent/pricing | `aiAnalysesPerMonth` agent entitlements = production rows 2026-10-22 (`plan-defaults-match-production-rows.test.ts`) | **open — H-027 (round 7)**: budgets resized in code (Agent Free 2,000,000 … Agency 156,300,000, `budget-reaches-published-count.test.ts`); production enforces the plan ROW, so this stays open until the owner confirms the saved budgets (GO-CHECKLIST item 1) |
| C38 | «Δεν παίρνουμε προμήθεια» / «Δεν πουλάμε ασφάλειες» / revenue from subscriptions (≈40 strings; list in `docs/transformation/HALTS.md` H-025) | /trust, /company, /product FAQs, guides, glossary, legal, SEO cards | **Owner attestation 2026-10-24 (Eli): no partner referral, affiliate or lead arrangement earns PolicyWallet money.** Code does not contradict it: `PartnerReferral` records the method only and has no payout/fee field; `PartnerOffer.offerType` is `free_service|discount|gift`. Reopens (H-025) the day any such arrangement is signed. | owner-attested |

| EX1 | Previous premium 240 €, renewal 260 €, difference +20 € | Homepage and /product, EL/EN | Fictional, visibly labelled worked example, not a quote. Difference calculated from the two sample premiums. The wallet compares two read documents in the same policy chain and does not treat silence as removal (lib/wallet/renewal-compare.ts, lib/services/renewal-differential.ts). | illustrative |

**Journeys audit 2026-11-25 (A7) — the upload moment.** The wallet empty state said «η AI εξάγει καλύψεις, κενά…» (gaps come from rules, never from the model, and Free/Plus get no gap check from a PDF) above «Κρυπτογράφηση AES-256 · Διακομιστές στην ΕΕ · GDPR», read at the moment a document is handed to a model provider with no regional endpoint (`docs/audits/AI_PROVIDER_DATA_FLOW.md` §3). Both lines are **removed**, not softened: `wallet.emptyState.benefit` now says only what upload does («…διαβάζουμε τα στοιχεία και τις ημερομηνίες του»), and the trust line carries the two claims below. «AES-256» had no source in this repo (`docs/audit/PRODUCT-TRUTH-f6bb47e.md`: deployment encryption unverified) and is gone from this surface; its other uses (signup, forgot-password, `/trust`) are outside this round and still need a row or removal.

| # | Claim (as worded) | Where | Source of truth | Status |
|---|---|---|---|---|
| C39 | «Αποθήκευση αρχείων στην ΕΕ» | `wallet.emptyState.trust` | The published processor list (`lib/legal/legal-content.ts` → `/subprocessors`: Supabase, «ΕΕ — eu-west-3 (Παρίσι, Γαλλία)», role «αποθήκευση αρχείων») and the production database host `aws-1-eu-west-3.pooler.supabase.com` (`app/auth/actions.ts:375`); documents are stored in the same Supabase project's `policies` bucket (`lib/storage.ts`). Says STORAGE only — the model provider's processing location is stated separately (C41). | sourced — re-verify the Supabase project region in the dashboard when the databases are reachable (both down on 2026-11-24, STATUS) |
| C40 | «Ανάλυση AI μόνο με τη συγκατάθεσή σας» | `wallet.emptyState.trust` | `aiProcessingConsentVersion` is checked before any document reaches a model on every path — the deep pipeline, upload-time extraction and the document gate's model arm (CLAUDE.md; guards `tests/unit/ai-processing-consent-gate.test.ts`, `tests/unit/document-gate-before-model.test.ts`). | sourced |
| C41 | «…αποστέλλεται για επεξεργασία σε πάροχο τεχνητής νοημοσύνης (κυρίως Google), και εκτός ΕΕ (κυρίως ΗΠΑ)» | `common.aiConsentBody` (the AI-consent modal), with a link to `/subprocessors` | `docs/audits/AI_PROVIDER_DATA_FLOW.md` §2–3 (Gemini primary in production logs; no regional endpoint, no zero-retention setting) and the published processor list (Google Gemini «ΕΕ/ΗΠΑ», Anthropic «ΗΠΑ», OpenAI as fallbacks). | sourced. **Not done here, for the owner/DPO:** the consent text changed but `LEGAL_POLICY_VERSIONS.ai_processing` stays `2026-07`, so new consents are recorded under the old version label — bump it if consents must map to the exact wording shown. |

## Insurance Intelligence

| # | Claim | Where | Source of truth | Status |
|---|---|---|---|---|
| C42 | Matching January–September premiums for 43 participating insurers in 2026 and 2025, €4.85bn and 9.9% growth | Paid agent workspace only | [EAEE table 1](https://www.eaee.gr/wp-content/uploads/2026/12/oikmel_premium9months2026gr.pdf#page=3) and [monthly series](https://www.eaee.gr/wp-content/uploads/2026/12/Premium.csv) in `lib/intelligence/edition.json` | Dated survey |
| C43 | FY 2025 top ten by line, shares and comparable prior amounts | Annual rankings | Asfalistiki Agora tables T1–T5. Each table carries its own source URL in `edition.ranks`. Missing comparisons are blank. | Published ranking |
| C44 | 2026 Q4 and year-end scenarios | Outlook and charts | `scripts/market-edition.php` exports Market Desk class forecasts from the reviewed EAEE source. `measures` applies adjustments only to the projected months. | Estimate |
| C45 | Piraeus completion on 27 November 2025 and 100% parent stake | Transactions | [Piraeus announcement](https://www.piraeusgroup.gr/en/press-office/news-announcements/press-release-27-11-2025) | Sourced |
| C46 | 30-day expiries and largest insurer share of euro premiums | Agent workspace | `lib/intelligence/portfolio.ts` uses current policies the signed-in agent can see. Counts include terms without an amount. The premium denominator requires an insurer and a recorded euro premium. | Private calculation |
| C47 | €49 final monthly individual subscription, invoices and end-of-term cancellation | Intelligence offer and billing | `lib/intelligence/billing.ts` checks the Stripe price against the published rate, product, Greek registration and portal before checkout. The report requires verified payment | No trial, access from registration, or included CRM entitlement |
| C48 | ENFIA 2027: 20% / 10%, €500,000 threshold, three months in 2026, €1,000 per m² in law and €900 accepted for 2026 | ENFIA guide, property page and FAQ, market numbers | SRC-017, SRC-018 in `docs/growth/SOURCES.md` | sourced; confirm the 2027 value per m² when AADE publishes it |
| C49 | A bank must accept an equivalent policy from another insurer | mortgage insurance guide | SRC-019 | sourced |
| C50 | Businesses above €500,000 revenue: compulsory cover for at least 70% of specified assets | business page FAQ | SRC-020 | sourced |
| C51 | Uninsured vehicle fines €250 / €500 / €1,000 in the page title and description | fines guide | SRC-010 | sourced |
| C52 | The loss test and the risk plan are on every individual plan; with clients by area, on every agent plan | /pricing cards and tables, agents page | `riskTools` and `agent.riskTools` in `lib/marketing/plan-claims.ts`; no plan check in `/protection/loss-test`, `/protection/plan`, `/customers/[id]/risk`, `/insights/exposure` | verified in code 2026-12-26 |
| C53 | The public loss test works without an account and its amounts do not leave the device while the page is used | /loss-test | `components/loss-check/LossCheck.tsx`: worked out in the browser, stored only by the account buttons (`lib/loss-check/storage.ts`, 7 days), left out of error recordings (`data-sentry-block`), and the one usage event carries only the language | verified in code 2026-12-26 |
