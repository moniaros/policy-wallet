# Platform costs audit, 25 November 2026

**What this is:** a cost model built from the code, plus a list of places where money is wasted or spend has no upper bound. The owner asked to "review and challenge … platform costs". This audit changes no product code.
**Method:** I read the code paths and the earlier docs. Prices come from public price pages, fetched today where possible. One production usage measurement exists, from Sept 2026 (`docs/content/STEP0-FINDINGS.md:149`). Both databases were unreachable, so nothing below comes from a new query. Section 7 lists the SQL that turns these estimates into measurements.
**Severity split (CLAUDE.md rule):** Part A lists leaks and unbounded spend that should gate launch. Part B lists optimisations that do not gate launch. The two are never mixed.

---

## Summary

1. **No plan loses money at typical usage.** Variable cost per active user per month is about €0.02 (Free), €0.04 (Plus) and €0.14 (Family). Gross margin on net revenue is about 97–99% on consumer plans. On agent plans at their published analysis count it is 53–58%. Agent plans have the thinnest legitimate margins.
2. **Three paths can be driven to a loss, and the first two need no paid plan:**
   - The upload-time extraction routes have per-day caps, not per-month caps:
     - `/api/policies/extract`: 30 per day.
     - The agent scan: 45 per hour, open to any agent tier including Agent Free.
   - Three server actions re-run the free extraction with no cap at all.
   - Family's token budget is counted in tokens, not euros. At the production extraction model, a Family subscriber at the cap costs about €25.70 a month against €5.19–6.87 of net revenue.
3. **Production extraction runs on `gemini-3.5-flash`.** The code default is `gemini-3-flash-preview`, which costs a third as much. Evidence: production `token_usage` shows 33 extraction calls on 3.5-flash for 5 completed runs (STEP0-FINDINGS D11). This is the largest single lever that is not about abuse: about −67% on the dominant cost line.
4. **The same document is often extracted twice:**
   - Agent scan, then the deep pipeline.
   - Bulk extract, then a later analysis.
   - Every free re-trigger.

   Calls that fail validation or time out are paid for but never metered. The production `cost_eur` figures therefore understate real spend.
5. **Output tokens are about two thirds of extraction cost, and nothing bounds them:**
   - Extraction, gap and clarity calls set no `maxOutputTokens`.
   - Gemini 3 runs with thinking at its default of `high`.
   - The code sets `temperature` 0.1–0.3. Google warns that values below 1.0 can make Gemini 3 loop.
6. **Below about 1,000 active policyholders, fixed subscriptions (about €100 a month) cost more than AI.** At 10,000 users, AI is about 8% of net revenue as configured, and about 2.5% after B1+B2. TOKEN_ECONOMICS sets a target of under 15%.

---

## 0. Prices and assumptions

### 0.1 List prices used

| Item | Price | Source |
|---|---|---|
| `gemini-3-flash-preview` | $0.50 in / $3.00 out per 1M; cache read $0.05; batch 50% | aistudio.google.com/docs/pricing (fetched 2026-11-25) |
| `gemini-3.1-flash-lite` | $0.25 / $1.50 per 1M; batch $0.125 / $0.75 | same |
| `gemini-3.5-flash` | $1.50 / $9.00 per 1M; cache read $0.15; max output 65,536 | Vertex model page and third-party listings (simonwillison.net 2026-05-19, openrouter). It matches `lib/token-utils.ts:41-44`. **Not on the AI Studio page I read; treat as unverified.** |
| Gemini 3 PDF input | 560 tokens per page at the default media resolution (280 at LOW) | ai.google.dev media-resolution doc |
| Gemini 3 behaviour | `thinking_level` defaults to `high`; Google "strongly recommends" temperature 1.0, because below it the model may loop | ai.google.dev Gemini 3 developer guide |
| `claude-sonnet-5` / `claude-haiku-4-5` | $2/$10 and $1/$5 per 1M | Anthropic model table (claude-api skill, cached 2026-11-03). The code meters Sonnet 5 at $3/$15 (`lib/token-utils.ts:57-60`). |
| `gpt-4.1-mini` | $0.40 / $1.60 per 1M | `lib/token-utils.ts:49-52`. Not re-verified. |
| Vercel Fluid compute, cdg1 | $0.177 per Active-CPU hour, $0.0146 per GB-hour, $0.60 per 1M invocations; Pro $20/seat | vercel.com/docs/functions/usage-and-pricing (fetched) |
| Sentry Team | $26/month; 50 replays, 5M spans and 5GB logs included; replay overage about $0.00375 | sentry docs plus third-party (cubeapm). Unverified. |
| Brevo | Free tier: 300 emails/day. Starter about $29 for 20k/month, about $39 for 40k | third-party (moosend, emailtooltester). Unverified. |
| Supabase Pro | $25/project; 8GB DB, 100GB storage and 250GB egress included | from memory. **Unverified.** |
| Stripe, EEA card | 1.5% + €0.25 | from memory. **Unverified.** |
| FX | $1 = €0.87 | assumption |
| VAT | Prices include 24% VAT (`lib/billing/vat.ts`, `GREEK_VAT_RATE`) | code. Agent prices are also assumed VAT-inclusive, which is conservative. |

**Currency trap.** The `TOKEN_COSTS` table in `lib/token-utils.ts:7-74` is labelled "EUR per 1M" but holds **USD** list prices. Every `token_usage.cost_eur` row is therefore in USD-as-EUR, about 15% higher than the true euro amount. That errs on the safe side, but every "€" figure in the older docs is really a dollar figure.

### 0.2 Measured inputs (the only production data available)

From `docs/content/STEP0-FINDINGS.md:149` (Sept 2026, production):
- 5 completed runs averaged **55,934 tokens**, maximum 99,936. The estimator predicted 189,600, 3.4× too high.
- Extraction (`policy_analysis`) on **`gemini-3.5-flash`**: **33 calls**, average 27,797 tokens, **average 0.0945** in USD-as-EUR, which is **€0.082**.
- `gap_detection` was about 0.015 per run (€0.013), and `policy_clarity` about 0.005 (€0.0044).
- From `lib/services/ai/shared-utils.ts:15-23`: two production runs after the Aug-20 fix took **57s** (33,827 tokens) and **82s** (99,936 tokens).

That works out to $0.0945 / 27,797 tokens = **$3.40 per 1M tokens, or €2.96 per 1M, for extraction**. At $1.50 input and $9 output, roughly 75% of those tokens are input and 25% output, so **output (including thinking) is about 65% of the cost**.

### 0.3 Usage assumptions (stated; replace with measurements)

| # | Assumption |
|---|---|
| U1 | Mix of active policyholders: 80% Free, 12% Plus, 8% Family. Paid users split 50/50 between monthly and annual billing. |
| U2 | New users each month = 10% of N. In their first month they upload 1.5 documents (Free/Plus) or 5 (Family). |
| U3 | Uploads per existing user per month: Free 0.15, Plus 0.4, Family 0.8. Family also runs 1 re-analysis and asks 15 questions per month. |
| U4 | Agents = N / 50. Each does 30 smart uploads per month (Starter cap 50, Pro 150, Agency 400). Paid agent mix 60/30/10 Starter/Pro/Agency. |
| U5 | 5.3 emails per user per month: weekly digest 4.33 plus about 1 other (§1.2). |
| U6 | 0.8 Sentry replays per user per month (8 sessions × 10%). |
| U7 | Abuse rates, used only to turn an exposure into an expected value: 0.5% of consumer accounts at a cap, 1% of agents at the scan cap, 0.1% of Family accounts on the AI-insights route, 2% of Family at their token budget. |
| U8 | 2% of extraction calls are degenerate (they loop or fail validation) and cost an extra €1.00 each. Supporting evidence: in an eval, 2 of 5 `gemini-3-flash-preview` extraction calls hit the 180s timeout (`shared-utils.ts:41-42`), and production shows 33 extraction calls for 5 completed runs. |

---

## 1. Inventory

### 1.1 Every paid AI call

Default models come from `lib/env.ts:16-45`. Routing comes from `lib/services/ai/model-router.ts:43-122` (steps) and `:244-319` (per-call tiers).

| # | Entry point | Operation → model (Gemini default; production) | When it runs | Tokens (estimate or measurement) | Retries and fallbacks | Cached? | Gated by |
|---|---|---|---|---|---|---|---|
| 1 | Document gate `lib/ingestion/model-classifier.ts:103` → `document-classification.ts:82` | classify → `gemini-3.1-flash-lite` | Only for the lexical "middle band" or a scan, at every upload surface | ≤6,000 chars of text or the first 2 PDF pages; output ≤400 (`:91`) | `withTimeoutAndRetry` (2 attempts) | No | Consent |
| 2 | Bulk extract `app/api/policies/extract/route.ts:293` | extract → 3-flash-preview (**prod: 3.5-flash**) | Bulk-upload modal, per file | about 28k (measured) | 2 attempts | **No.** The result goes back to the browser, and the later document step and analysis extract again. | Consent, `canUserAddPolicy` (:149), **30 per day per user** (:239-247). Not token-gated. |
| 3 | Basic summary `policy-analysis-orchestrator.service.ts:379-421` (`extractBasicSummary`) | extract | Free/Plus: every upload (`policy.service.ts:508`), `retryPolicyAnalysis`, `triggerOnboardingAnalysis`, `addRenewalDocument` | about 28k | 2 attempts | **Only if `PREVENTION_PERSONALIZATION_ENABLED=1`** (:408-421). Production has it at 0 (`docs/audits/prevention-production-release-2026-10-02.md:35`), so **never in prod**. | Consent. "Not token-gated" (:369). **No rate limit, no daily cap.** |
| 4 | Agent scan `app/(protected)/agent/actions.ts:1373` (`parsePolicyPdfWithGemini`, also through `scanPolicyForResolution`) | extract | Agent smart upload or scan | about 28k | 2 attempts | Sealed into a scan token but **not written to `extractionCache`** | Agent role only. **45 per hour** (:1445-1463). **No plan check, no token budget.** |
| 5 | Deep run: extraction `orchestrator:1486-1599` | extract | Family uploads and re-runs; agent uploads (`addPolicyForCustomer` :1299-1356 → `runBackgroundAnalysis`) | about 28k | 3 step attempts × 2 call attempts; fallback model `gemini-3.5-flash` on transient or schema failure (:2598-2613); Claude/OpenAI failover for the internal canary only; **5 run attempts** (:104-105, :1146); QStash 5 redeliveries (`analysis-queue.ts:54`) | Yes, per `(policyId, documentHash, documentId, version)` (`extraction-cache.ts:44-58`). **Not shared across policies or users.** | Consent, tier (`canRunDeepAnalysis`), token gate (:708) |
| 6 | Deep run: clarity `orchestrator:1649-1720` → `gemini-ai.service.ts:464-597` | clarity → `gemini-3.1-flash-lite` | Every deep run | about 18k estimated; €0.0044 measured | as #5 | No | as #5 |
| 7 | Deep run: gap prose `orchestrator:1789-1860` → `gemini-ai.service.ts:327-462` | analyzeGaps → **3-flash-preview** | Every deep run | 15k + 1k × number of rules; €0.013 measured | as #5 | No | as #5 |
| 8 | Translation `orchestrator:1970-2012` → `translation/batch-translator.ts` | translate → `gemini-3.1-flash-lite` | Every deep run, **whatever the reader's language** | about 4–8k (estimate) | 2 attempts | Per-string translation cache | Metered as `other` |
| 9 | Independent verification `analysis/independent-verification.ts:37-63` | extract on a second provider | Agent runs when `AGENT_INDEPENDENT_VERIFICATION=1`. Not set in prod (`docs/series/PW-CONTENT-02/RESULT.md:267`). | about 28k+ (Claude PDFs cost more per page) | n/a | **No.** It re-runs even when the extraction came from the cache. | Token reservation of 102k |
| 10 | Benefit composition `orchestrator:2677-2754` | extract (up to 8 documents) plus verification | Only with personalization on (prod 0) | up to 8 × 28k | n/a | Yes, per document | Token reservation |
| 11 | Q&A `wallet/actions.ts:1672-1882` → `ai/gateway.ts` | askQuestion → `gemini-3.1-flash-lite`, output ≤1,500 | Family, on demand | about 6k (estimate) | 2 attempts | No | Consent, feature gate, `questionsPerDay` (Family: unlimited), token gate of 15k, 30 per hour in the DB (:1789-1797) |
| 12 | MEDIC suggest `agent/actions.ts:486-590` | askQuestion | Agent, on demand | up to about 20k | 2 attempts | No | 20 per hour (DB), token gate |
| 13 | Review-workspace Q&A `lib/agent/review-workspace.ts:137` | askQuestion, ≤1,800 out | Env-gated (`AGENT_REVIEW_WORKSPACE`, off) | — | — | — | — |
| 14 | AI risk insights `app/api/v1/recommendations/route.ts:34-58` → `gap-engine/index.ts:616` | analyzeRiskProfile → `gemini-3.1-flash-lite`, ≤4,000 out | `GET ?refresh=true&ai_insights=true`. **No UI caller.** | about 5k | 2 attempts | No | Active subscription and `gapAnalysisPerDay` (Family: unlimited). **No token gate.** 20 per minute, in memory per instance. |

There are no embeddings and no streaming. There is no explicit prompt caching anywhere: no `cachedContent`, no `cache_control`, no `providerOptions` and no thinking configuration (searched `lib/`).

### 1.2 Recurring jobs (`vercel.json` crons, all daily unless noted)

| Cron | Per-user work | Paid calls |
|---|---|---|
| `weekly-digest` 10:00 (exits early except on Athens Monday) | **Every policyholder** (`take: 5000`, `weekly-digest.service.ts:59-70`), about 9 sequential queries each, then **an email even when there is nothing to report** (:258) | Brevo, 4.33 per user per month |
| `engagement-drip` 09:00 | New users, emails on day 0, 3 and 7 | Brevo, 3 in the first month |
| `churn-prevention` 11:00 | Users inactive for 7–90 days (`take: 2000`) | Brevo, up to 4 per 60 days |
| `perk-reminders`, `checkup-reminder`, `renewal-check`, `collaboration-reminders`, `enfia-season` (yearly, 1 Nov) | Event-driven | Brevo or push |
| `daily-nudge` 07:00 | Opt-in only, push | Web Push (free) |
| `protection-score-refresh` 07:00 | Up to 500 users whose score is older than 20h, **whether or not anything changed or the user is active** | DB and Vercel CPU only (no AI: `includeAiInsights` is not set) |
| `reap-stale-analyses`, `notification-retry`, `billing-reconciliation`, `event-sweep`, `risk-review-scan`, `obligation-scan`, `dsr-evidence-snapshot`, `privacy-retention`, `pitr-re-erasure`, `synthetic-launch-check` | DB sweeps | None found |

**No cron calls a model.** "A cron that calls AI for every user daily" is **not present**.

### 1.3 Other platforms

- **Vercel** (cdg1, `vercel.json`):
  - `maxDuration` is 336s on `execute-analysis`, `process-policy` and `review`, 120s on `extract`, and 60s (1GB) on `upload`. Under Fluid compute an I/O-bound LLM wait bills memory but not CPU. A 90s analysis at 2GB costs about **$0.0007**, so function cost is negligible next to the model call.
  - `proxy.ts` runs on every request except `_next/static`, `_next/image`, the favicon, the manifest and images (`:469-473`). That includes `/monitoring`, the hero `.mp4` and fonts. For a signed-in browser it makes **a Supabase Auth network call** (`getUser()`, :256-259) on every request. Every `/api/*` request also goes through `rateLimit(ip, 60/min)` (:181-191).
  - ISR is used on only 5 routes (revalidate 30s or 300s). There is no image-optimisation config.
  - Sentry `tunnelRoute: "/monitoring"` (`next.config.ts:130`) sends every client Sentry envelope, replay segments included, through a Vercel function **and** the proxy.
  - `app/api/v1/collaboration/events/route.ts` is an SSE stream that holds a function open and polls the DB every 5s. **It has no client** (no `EventSource` anywhere), so it is dead code that would bill for its whole life if hit.
- **Supabase:** PDFs in the `policies` bucket (≤15MB, ≤20 documents per policy, `lib/constants/time.ts:6`, `file-upload.ts:262`).
  - DB growth comes from: `policies.acordData`; `policy_documents.extractionCache` (a second copy of the extraction); `policy_analysis_runs.resultJson`; one `policy_analysis_steps` row per attempt; one `token_usage` row per call; `activity_logs` (per extract or question); `notification_events` (about 5 per user per month); the translation cache.
  - At about 10MB of storage per user, 10,000 users is about 100GB, which is still roughly within Pro's included amount.
- **Upstash:** prod runs `RATELIMIT_ALLOW_LOCAL=1` with no Upstash (`agent/actions.ts:525`, `guard.ts:124`), so **there is no Upstash bill**. Every Redis-labelled limit is then **per instance, in memory**. If Upstash is added, `analytics: true` (`lib/rate-limit.ts:33`) adds commands to every limit call.
- **Sentry:**
  - traces at 10% (`sentry.server.config.ts:12`, `instrumentation-client.ts:50`, not 100%);
  - **replays at 10% of all sessions, anonymous marketing traffic included**, and 100% on error (:55-56);
  - `enableLogs: true` (:52).
- **Brevo:** transactional mail through `lib/notifications/channels/email.ts`. There is **no email-verification check** in the dispatcher or channel, and `ENFORCE_EMAIL_VERIFICATION` defaults to off (`lib/flags/registry.ts:156-166`). There is **no default monthly ceiling**: `OPEN_GATE` has `monthlyCeiling: null` (`lib/notifications/cadence.ts:106`).
- **Stripe:** card fees only. The €0.25 fixed fee is 6% of a €4.99 net monthly charge.
- **QStash:** one publish per deep run plus up to 5 retries. Negligible.

---

## 2. Cost model

### 2.1 Unit costs (€, after FX)

| Operation | Production model (measured) | Code default model | Basis |
|---|---|---|---|
| Extraction (E) | **€0.082** (3.5-flash) | **€0.027** (3-flash-preview) | measured 0.0945 USD-as-EUR × 0.87; default = ⅓ at the same token profile |
| Gap prose (G) | €0.013 | €0.013 | measured |
| Clarity (C) | €0.0044 | €0.0044 | measured |
| Translation (T) | €0.0035 | €0.0035 | estimate (metered as `other`) |
| Gate classifier (K) | €0.001 × about 30% of uploads = €0.0003 | same | estimate |
| Q&A question | €0.002 | €0.002 | estimate (about 6k in, 0.6k out, flash-lite) |
| AI risk insight | €0.003 | €0.003 | estimate (about 3k in, 2k out, flash-lite) |
| Pathological extraction (loops to the 65,536 output cap, then a fallback) | up to about €1.00 per call pair, **unmetered** | about €0.65 | 65,536 × $9/M (3.5-flash) or $3/M (3-flash) |

### 2.2 Per upload and per re-analysis

| Event | Production config | Default model + fixes B1 and B2 |
|---|---|---|
| Free or Plus upload (single or bulk): E + K | **€0.082** | €0.027 |
| Family upload, full deep run: E + G + C + T + K | **€0.103** (measured largest run ≈ €0.19) | €0.048 |
| Family bulk upload, then "Analyse" (extracted twice) | **€0.185** | €0.048 |
| Agent smart upload: scan E + deep run that misses the cache (**extracted twice**) | **€0.185** | **€0.048** |
| …with verification on (gpt-4.1-mini or Sonnet 5) | +€0.013 to +€0.12 | +same |
| Re-analysis, cache hit: G + C + T | **€0.021** | €0.021 (→ about €0.008 after B3) |
| Re-analysis after any prompt, model or env change (the cache version flips, `extraction-cache.ts:18-25`) | €0.103 | €0.048 |
| Degenerate document (schema failure or loop): 5 run attempts × primary + fallback, or 6 QStash deliveries × about 3 timed-out calls | **up to about €3–5 per document, unmetered** | about €2 |

### 2.3 Per active policyholder per month

Variable costs only. "Other" is email, Sentry replay and Vercel ≈ €0.0105.

| Tier | Typical, steady state | First month | Worst case within today's server-side limits |
|---|---|---|---|
| Free | €0.023 (0.15 × E + other) | +€0.12 | **€74** through `/api/policies/extract` (30 per day × 30 × €0.082). **Unbounded** through the server actions in A1. |
| Plus | €0.043 | +€0.12 | same as Free |
| Family | €0.144 (0.8 × deep run + 1 re-analysis + 15 Q&A) | +€0.52 | **€25.7** at the 8.7M-token budget × €2.96/M, **plus** the unbudgeted paths A1, A2 and A5 (A5 ≈ €2,600) |

### 2.4 Per plan: revenue and gross margin

Net revenue = price ÷ 1.24 (VAT), minus Stripe. Margin = (net − variable cost) ÷ net. Fixed platform cost (§2.5) is excluded.

| Plan | Net revenue/month | Typical cost | Typical margin | Worst within the plan's own caps | Worst through ungated paths |
|---|---|---|---|---|---|
| Free €0 | €0 | €0.023 (+€0.12 at onboarding) | n/a (acquisition) | — | **−€74/month (extract route); unbounded (A1)** |
| Plus €4.99/mo | €3.70 | €0.043 | 98.8% | — | **−€70 / unbounded** |
| Plus €39/yr | €2.55 | €0.043 | 98.3% | — | same |
| Family €8.99/mo | €6.87 | €0.144 | 97.9% | **−€18.8** (8.7M tokens × €2.96/M) | + A5 |
| Family €79/yr | €5.19 | €0.144 | 97.2% | **−€20.5** | + A5 |
| Agent Free €0 | €0 | 5 × €0.185 = €0.93 | n/a | — | **−€2,657/month (scan path, A3)** |
| Agent Starter €29 | €22.70 | 50 × €0.185 = €9.25 | **59%** | 50 × €0.37 (largest-run size) = €18.5, **18%**. The 19.6M-token budget × €2.96 = €58 never binds before the count (it is sized from an estimate 3.4× too high). | −€2,634 |
| Agent Pro €79 | €62.27 | 150 × €0.185 = €27.75 | **55%** | 150 × €0.37 = €55.5, 11% | −€2,595 |
| Agency €199 | €157.25 | 400 × €0.185 = €74 | **53%** | 400 × €0.37 = €148, 6% | −€2,500 |

After B1 (default extraction model) and B2 (scan seeds the cache), an agent analysis costs **€0.048**: Starter, Pro and Agency margins go to 89%, 88% and 88%.

**Loss-making today?**
- At typical usage: **no**.
- Family is loss-making at its own token-budget cap (A6).
- Every plan, Free and Agent Free included, can be made loss-making through the ungated extraction paths (A1–A3) and the unbudgeted AI-insights route (A5).
- The token top-up packs (`lib/billing/token-packages.ts`: 10M for €29.99, which is €2.42/M net) sell **below the €2.96/M production extraction cost** (A6).

### 2.5 Platform totals per month

Variable costs follow U1–U8. Fixed costs are about €100 (Vercel Pro 1 seat $20 + Supabase Pro prod $25 + dev $25 + Sentry Team $26 + Brevo $9–29 ≈ $105–125). All of these are list-price assumptions.

| N active policyholders | 100 | 1,000 | 10,000 |
|---|---|---|---|
| AI, production config (N × €0.151: policyholders €0.040 + agents €0.111) | €15 | €151 | €1,510 |
| AI after B1 + B2 (N × €0.046) | €5 | €46 | €462 |
| Email (Brevo); the Monday digest burst exceeds the 300/day free tier at about 300 users | €0 | €25 (paid tier forced by the digest burst) | €60–90 |
| Sentry replay overage | €0 | €2 | €26 |
| Vercel usage, Supabase overage | ≈€1 | ≈€3 | ≈€30 |
| Fixed subscriptions | ≈€100 | ≈€100 | ≈€120 (+ a Supabase compute add-on) |
| **Total, as configured** | **≈€116** | **≈€281** | **≈€1,750** |
| Net revenue (U1, U4) | ≈€182 | ≈€1,820 | ≈€18,200 |
| AI as % of net revenue | 8% | 8% | 8% (→ 2.5% after B1 + B2) |

---

## Part A: Cost leaks and unbounded spend (gates launch)

Expected-loss figures use the U7/U8 abuse assumptions and are labelled as such. The exposure figure is the deterministic upper bound for one account.

**Shared blast radius.** The Gemini project has a monthly spending cap. In production on 2026-08-21 it was reached, and the provider then refused every call as a 429 (`shared-utils.ts:77-87`). So one abusive account in A1–A5 does more than cost money: once it reaches the cap, **AI analysis stops for every customer** until the month resets or the owner raises the cap.

### A1. Free and Plus re-extraction through server actions has no upper bound

- **What costs money:** a full extraction (€0.082 at production config) every time any of these is called on a policy the caller owns:
  - `retryPolicyAnalysis` (`app/(protected)/wallet/actions.ts:804-852`);
  - `triggerOnboardingAnalysis` (`app/onboarding/actions.ts:290`);
  - `addRenewalDocument` (`wallet/actions.ts:1014`, with a new document each time).

  For a non-agent caller, each one leads to `runBackgroundAnalysis` → `extractBasicSummary` (`lib/services/policy.service.ts:508`).
- **Evidence:**
  - `canAgentTriggerManualAnalysis` returns `allowed` for every non-agent (`lib/subscription-entitlements.ts:344`).
  - `extractBasicSummary` is "not token-gated" (`orchestrator:369`). Its cache lookup and token reservation only run when `PREVENTION_PERSONALIZATION_ENABLED=1` (`:408-421`), which is 0 in production.
  - It creates no run row, so there is no in-flight lock.
  - It never sets `lastAnalyzedAt` (only `:3510` and `policy.service.ts:722` do), so the `policy.lastAnalyzedAt` short-circuit in `triggerOnboardingAnalysis` (`onboarding/actions.ts:314`) never fires for a free user.
  - Server actions are POSTs to page paths, and the proxy rate-limits only `/api/*` (`proxy.ts:181`).
  - These actions are public endpoints (CLAUDE.md "Every export of a `use server` file is a public endpoint").
- **€ impact:** exposure is unbounded. A script at 1 call every 5s is about 518k calls, roughly **€42k a month**, until the provider cap stops the whole product. Expected (U7: 0.5% of accounts, 1,000 extra extractions each): **€41 / €410 / €4,100** at 100 / 1,000 / 10,000. Accidental duplicates (a double tap, a re-mounted onboarding screen) add about €0.25 / €2.5 / €25.
- **Fix (S):**
  1. In `extractBasicSummary`, always use the extraction cache, without the personalization condition (`orchestrator:408-421`): `getCachedExtraction` before the call and `setCachedExtraction` after. Always reserve tokens (`reserveTokens`) against the tier budget. The Free (150k) and Plus (600k) budgets already exist (`lib/pricing/plan-defaults.ts:98,115`) and are simply not enforced on this path.
  2. Add an in-flight guard: refuse, or return "running", when the policy is already `analyzing` with a document `processingStatus: "processing"` set less than 5 minutes ago.
  3. Make `triggerOnboardingAnalysis` return the stored result when the document already has `extractedAt` for the current version.
  4. Put `enforceBillableCallPolicy` on all three actions (for example 10 per day per user), counted in `activity_logs` like `/api/policies/extract`.
- **Risk:** with the cache always on, a free user who re-uploads the *same bytes* gets the stored extraction back. That is intended, and the cache version already changes on any prompt, model or env change. Test with `tests/unit/` cases: call twice, expect one provider call; call over the cap, expect a refusal.

### A2. `/api/policies/extract` caps per day, not per month, and its result is thrown away

- **What costs money:** one extraction per bulk file, for any tier, Free included.
- **Evidence:**
  - The only volume cap is 30 per day per user (`route.ts:239-247`). The route never creates a policy, so `canUserAddPolicy` (:149) never stops a user who keeps extracting without saving.
  - There is no token reservation.
  - The result goes back to the browser and is not cached server-side. When the file is then attached (`app/api/v1/policies/[id]/documents/route.ts:120`, where the gate runs again) and later analysed, the document is **extracted again**.
- **€ impact:** exposure is 900 calls × €0.082 = **€74 per account per month** (about €24 on the default model). Expected (0.5% of accounts at the cap): **€37 / €370 / €3,700**.
- **Fix (S–M):**
  1. Replace the 30/day cap with a 30-day cap tied to capacity, for example ≤ 2 × (policy cap − policies held) + 5, and `reserveTokens` against the tier budget.
  2. Store the validated extraction keyed `(userId, sha256(bytes), cacheVersion)` with a short TTL, for example a row on `activity_logs` metadata or a small table. When `/documents` receives the same hash, seed `setCachedExtraction` so the later analysis reuses it. That is B2's mechanism applied to bulk uploads.
- **Risk:** a legitimate bulk importer with more files than capacity is refused earlier. That is correct, because they cannot save them anyway.

### A3. The agent scan path is not tied to the agent's plan, and any agent can run it 45 times an hour

- **What costs money:** `parsePolicyPdfWithGemini` / `scanPolicyForResolution` (`app/(protected)/agent/actions.ts:1373-1513`). Each scan is a full extraction.
- **Evidence:**
  - The only gates are `isAgentRole`, consent, attestation, the document gate and `enforceBillableCallPolicy` at 30 per hour in memory and **45 per hour in the DB** (`:1445-1463`).
  - There is no `canAgentRunAnalysis`, no `canUserUseTokens` and no tier check.
  - Agent Free therefore gets the same 45 per hour. `docs/series/PW-CONTENT-02/RESULT.md:264-267` confirms the scan draw is "not gated" (queue item BUDGET-DRAW-SCAN-UPLOAD).
- **€ impact:** exposure is 45 × 24 × 30 = 32,400 scans × €0.082 = **€2,657 per agent account per month**, including Agent Free. Expected (1% of agents, with agents = N/50): **€53 / €531 / €5,314**.
- **Fix (S):**
  1. Reserve tokens against the agent budget before the call (`reserveTokens`, released on the subscription path), exactly as `independent-verification.ts:49-61` does.
  2. Replace the hourly cap with a daily cap derived from the plan: `ceil(aiAnalysesPerMonth / 10)` per day, minimum 10. That is 10 for Agent Free and Starter, 15 for Pro and 40 for Agency.
  3. Count a scan that is committed as the analysis's extraction (B2), so a smart upload costs one extraction, not two.
- **Risk:** large Agency imports could reach the daily cap. Raise it per plan row, not by removing the cap.

### A4. Output can run away, and failed calls are paid for but never metered

- **What costs money:** extraction, gap and clarity calls run with no output cap, at sub-1.0 temperature and default thinking (`high`) on Gemini 3. A response that fails validation or times out is billed by Google but never written to `token_usage`. It is then retried at several layers.
- **Evidence:**
  - `MAX_OUTPUT_TOKENS` caps only classification, Q&A, risk profile and translation. Extraction, gap and clarity "stay uncapped" (`model-router.ts:308-319`).
  - The calls set `temperature: 0.1` and `0.2` (`gemini-ai.service.ts:263, 402, 561`) and no thinking configuration. Google warns that temperature below 1.0 can make Gemini 3 loop, and that thinking defaults to high (§0.1).
  - `validateJsonModeObject` runs **before** `trackTokenUsage` (`:268` vs `:272-283`; the same order for gap at `:407/410`), so a response that fails the schema is unmetered. The same holds for timeouts: the 120s abort (`shared-utils.ts:49`) stops the client, not Google's billing.
  - `SCHEMA_MISMATCH` is `retryable: true` at run level (`failure-classifier.ts:189-216`). A schema-failing document therefore repeats {primary + fallback model} for up to 5 run attempts (`orchestrator:104-105`, `:2598-2613`).
  - A run killed at `maxDuration` resumes at the **same** `runAttempt` (`:1146`; the attempt is only persisted when it is marked running), so up to 6 QStash deliveries (`analysis-queue.ts:54`) each re-run it.
  - Production evidence of the multiplier: 33 extraction calls for 5 completed runs (§0.2).
- **€ impact:** up to about **€3–5 per pathological document, invisible to `cost_eur`**. Expected (U8): **€3 / €32 / €322**. Worse, the only production cost measurement understates real spend by an unknown amount.
- **Fix (S):**
  1. Set `maxOutputTokens` for extraction (start at 16,000; the measured mean output is about 7k), gap (4,000) and clarity (6,000) in `MAX_OUTPUT_TOKENS` and pass them through, as the Q&A path already does.
  2. Set the Gemini 3 thinking level through `providerOptions.google.thinkingConfig` (see B4) and stop setting `temperature` on Gemini 3, which means the default 1.0. Do both together and measure.
  3. Record usage in a `finally`. Parse `result.usage` before validating, and write a `token_usage` row marked `failed` (an `operationType` suffix or a new column) for schema failures. Log `usage.outputTokens.reasoning`, which `parseUsage` (`shared-utils.ts:207-221`) currently drops.
  4. Make `SCHEMA_MISMATCH` non-retryable at run level (one model fallback is enough).
  5. Persist `runAttempt + 1` **before** executing, so a killed attempt counts.
- **Risk:** an output cap set too low truncates a genuinely large schedule, which then fails validation. Set the cap from the measured p99 output (§7 query 1) and alert on `finishReason === "length"`. Changing temperature or thinking changes outputs, so run `npm run eval` with `EVAL_ALLOW_PAID=1 --provider=gemini --suite=extraction` before and after (see B1 on extending the 2-case dataset).

### A5. AI risk insights: a Family-only route with no token gate and no durable cap

- **What costs money:** `GET /api/v1/recommendations?refresh=true&ai_insights=true` → `runGapEngine({ includeAiInsights: true })` → `aiGateway.analyzeRiskProfile` (`app/api/v1/recommendations/route.ts:34-58`, `lib/services/gap-engine/index.ts:616-617`, `:890-960`).
- **Evidence:**
  - For Family, `gapAnalysisPerDay` is `null` (unlimited) (`plan-defaults.ts:132`).
  - The only limit is `withApiGuard` at 20 per minute, which in production is in memory per instance (§1.3).
  - Usage is recorded but never checked (`canUserUseTokens` is absent).
  - **No UI calls `ai_insights=true`** (grep: only `/api/v1/recommendations/${id}` is fetched).
- **€ impact:** exposure is 20/min × 43,200 min × €0.003 ≈ **€2,600 per Family account per month, per instance**. Expected (0.1% of Family): **€21 / €207 / €2,074**.
- **Fix (S):** drop the `ai_insights` parameter from the public route, or make it admin-only (it has no consumer). If it is kept, add `canUserUseTokens`, `enforceBillableCallPolicy` (3 per day) and a result cache keyed on (profile hash, policy-set hash). Update `scripts/api-route-policy-inventory.json` either way.
- **Risk:** none for users, since nothing renders it.

### A6. Budgets are counted in tokens, so Family can be loss-making within its own budget, and top-ups sell below cost

- **What costs money:** Family `monthlyTokenBudget: 8_700_000` (`plan-defaults.ts:138`). Agent budgets are 2M, 19.6M, 58.7M and 156.3M (`:168-246`). Top-up packs sell for €3.98 down to €3.00 per million tokens gross (`lib/billing/token-packages.ts`).
- **Evidence:**
  - All budgets are sized from the estimator's reservation (151,200 per run, 3.4× the measured 55,934) and are labelled INTERIM (`plan-defaults.ts:133-137`, `:153-161`; QUEUE BUDGET-MEASURE).
  - A token costs between €0.35/M (flash-lite Q&A) and **€2.96/M** (3.5-flash extraction), so a token budget is not a euro budget.
  - At the cap, 8.7M × €2.96 = **€25.7**, against €6.87 (monthly) or €5.19 (annual) net. On the default model it is €8.6, still above annual net.
  - The 10M top-up nets €2.42/M after VAT, below the production extraction cost per token. The purchase route is live for non-free tiers (`app/api/v1/tokens/purchase/route.ts:34-35`).
- **€ impact:** −€19 to −€20.5 per Family subscriber at the cap. Expected (2% of Family at the cap): **€4 / €41 / €411**. Agent plans are protected by the published count (`aiAnalysesPerMonth`), not by their token budgets. That holds only while the scan path (A3) and the blocked-runs count (QUEUE AGENT-RUN-COUNT-COUNTS-BLOCKED) are fixed.
- **Fix (M):**
  1. Meter budgets in **cost-weighted units**: debit `cost_eur` (already computed per row) against a euro allowance per tier, for example Family €2.00 a month, about 14× typical. Alternatively, keep tokens and add a per-tier monthly **extraction count**, for example Family 40, which is the expensive unit.
  2. Re-size every budget from measured A_p95 (BUDGET-MEASURE).
  3. Re-price the top-ups from the euro cost, or withdraw them until B1 lands.
- **Risk:** the copy rules in `plan-defaults.ts:85-88` say the budget is an internal abuse guard, never shown, so a euro allowance changes nothing users see.

### A7. Every limit that relies on the in-memory rate limiter multiplies with the number of instances

- **What costs money:** the "Redis" half of each cost limit. The proxy's 60/min API limit, the extract route's 15/min, agent scan's 30/h, Q&A's 20/h and recommendations' 20/min all run in memory per instance in production (§1.3). Only the `activity_logs` counts are durable.
- **€ impact:** this is not a cost in itself; it is what makes A1–A5 worse. Provisioning Upstash would cost about €0–10 a month at 10,000 users. With `analytics: false` that is roughly 2–4 commands per guarded request; Upstash pay-as-you-go pricing is from memory, unverified.
- **Fix (S):** provision Upstash in production, remove `RATELIMIT_ALLOW_LOCAL=1`, and set `analytics: false` in `lib/rate-limit.ts:33`. Keep the DB backstops.
- **Risk:** Upstash outages already fall back to memory (`rate-limit.ts`), so this adds no new failure mode.

### A8. No application-level spend circuit breaker

- **What costs money:** everything above. The only global stop is the provider's monthly cap, which fails closed for every customer at once.
- **Fix (S–M):** add a daily breaker. `SUM(cost_eur)` over `token_usage` for today (indexed on `created_at`), cached for 60s, compared with a configured daily ceiling. Above about 70% of it, refuse non-paying AI (Free, Plus and Agent Free extractions) with the existing keep-and-inform message, so paying customers keep running. This only works once A4's failed-call metering exists.
- **Risk:** a legitimate spike, such as a launch day, sheds free uploads. That is the intended order of sacrifice.

---

## Part B: Optimisations (do not gate launch)

Deterministic savings at production config for N = 100 / 1,000 / 10,000. Extraction calls per month ≈ N × 1.61: policyholders 0.41, agents 1.2.

### B1. Production extraction runs on the model that costs 3× as much

- **What costs money:** production `token_usage` shows extraction billed on **`gemini-3.5-flash`** ($1.50/$9). The code default is `gemini-3-flash-preview` ($0.50/$3) (`lib/env.ts:16`), and 3.5-flash is meant only as the fallback (`:21`).
- **Evidence:** STEP0-FINDINGS D11: 33 calls, average €0.0945, all on 3.5-flash. There are two possible causes, and the data cannot tell them apart:
  - (a) Vercel `GEMINI_MODEL_EXTRACTION` or an `ai_runtime_config` row pins 3.5-flash;
  - (b) the 3-flash-preview primary fails often, so the fallback (`orchestrator:2598-2613`) does the work, and the failed primaries are **not metered** (A4).
- **€ impact:** €0.055 saved per extraction: **€9 / €89 / €886**. If (b) is the cause, real spend today is higher than measured.
- **Fix (S, once measured):**
  1. Run §7 queries 2 and 3.
  2. If it is pinned, remove the pin.
  3. If it is fallback, fix the primary's failures first (A4: output cap and thinking settings) before deciding.

  Before switching, extend `evals/datasets/extraction` (2 cases today) to at least 20 real Greek policies across motor, home, health and life. Score field accuracy on the 9 core fields plus benefits with `evals/scorers/extraction-scorer.ts`, and record the schema-failure rate, p95 latency and output tokens per case for both models.
- **Risk:** extraction accuracy is the product. Switch only if field accuracy is within about 1 point and the schema-failure rate is no worse. Keep 3.5-flash as the fallback.

### B2. The same document is extracted twice on agent smart uploads and on bulk upload followed by "Analyse"

- **What costs money:** the scan extraction (#4) is sealed into a token, but `commitScannedPolicy` → `addPolicyForCustomer` → `runBackgroundAnalysis` → the deep run calls `getCachedExtraction` (`orchestrator:1486`) on a new `documentId` and misses. The bulk path has the same shape (A2).
- **Evidence:** `agent/actions.ts:1501-1508` (scan) and `:1299-1356` (analysis queued after commit). `plan-defaults.ts:155-157` budgets for both draws: "R_max + the scan/upload extraction (102,000…)".
- **€ impact:** one extraction per agent upload, 0.6N × €0.082: **€5 / €49 / €492** (€0.016N once B1 lands). This one change raises agent-plan margins from about 55% to about 75%.
- **Fix (S–M):** in `commitScannedPolicy`, after `ingestPolicyDocument` stores the document, call `setCachedExtraction(policyId, documentHash, sealedExtraction, version)` when the sealed `hash` equals the stored `documentHash` and the sealed `version` equals `getExtractionCacheVersion()`. The scan token already carries both (`sealScan`, `:1508`). Then mark `extractedAt`. Do the same for bulk (A2).
- **Risk:** the cache now holds an extraction made without `lineOfBusinessHint` (the scan has none). If the hint matters for quality, include the hint in the cache version or re-extract only when the detected branch differs.

### B3. Gap prose is written for every candidate rule, and only afterwards do the rules decide which apply

- **What costs money:** the gap step asks the model for an explanation and suggestion for **every** gap definition of the branch (`GAP_RESULT_RULES`, `prompts.ts:166-168`). Yet detection is decided deterministically from the extraction (`decideGapsForPolicy`, CLAUDE.md "Rules decide a coverage gap"), and `resultJson.gapResults` "exist for candidate slugs whether or not a rule fired".
- The step runs on `gemini-3-flash-preview` (`env.ts:17`) although it now only writes prose.
- Its schema also asks for `verifiedMetadata`, `extractionConfidence` and a full `acordData` (`gemini-ai.service.ts:364-386`). Nothing reads `gapResult.acordData`: grep finds only `clarity.acordData` merged at `orchestrator:3248`.
- **€ impact:** most of €0.013 per deep run (about €0.010) across N × 0.78 deep runs: **€1 / €8 / €78**. It also removes every "AI prose for a gap that did not fire".
- **Fix (M):**
  1. Call `decideGapsForPolicy` on `extractionStep.result.acordData` **before** the gap step.
  2. Pass only the fired definitions, and skip the call when none fire.
  3. Route `analyzeGaps` to `GEMINI_MODEL_CLARITY_ANALYSIS` (flash-lite).
  4. Reduce `GapAnalysisSchema` to `{ gapResults }`.
- **Risk:** prose quality on flash-lite. Measure with `evals/scorers/gap-scorer.ts` and the voice guards (`tests/unit/voice-guards.test.ts` rules apply to prose).
- **Status (branch `claude/ai-pipeline-costs`):** fix steps 1, 2 and 4 done. The rules now run before the gap step, on acordData built by the same composer persistence uses (`lib/services/analysis/analysis-acord.ts`); only fired definitions are sent (`lib/gaps/gap-prose-request.ts`); the step is recorded `skipped` with no call and no token reservation when none fire; every provider's gap response is `{ gapResults }`. Verified before removing: no reader in `app/`, `lib/`, `components/` touches the gap response's `verifiedMetadata`, `exclusions`, `extractionConfidence` or `acordData`; the two readers of `resultJson.gapResults` (`analysis-comparison.ts` `diffGaps`, `savings-report.ts`) look prose up by decided slug only. Step 3 (flash-lite) is **not** done: it waits for the prose eval. `GEMINI_MODEL_GAP_ANALYSIS` is the knob. Guard: `tests/unit/gap-prose-only-for-decided-gaps.test.ts`.

### B4. Gemini 3 thinks at "high" on structured transcription

- **What costs money:** thinking tokens are billed as output. About 65% of extraction cost is output (§0.2), and no call sets a thinking level (searched `lib/`).
- **€ impact (assumption):** about −30% of output tokens ≈ −20% of extraction cost ≈ €0.016 per extraction: **€2.6 / €26 / €258**. It is also faster: a high thinking level delays the first token.
- **Fix (S):** set `providerOptions: { google: { thinkingConfig: { thinkingLevel: "low" } } }` on extraction, gap and clarity, and `"minimal"` on translation and classification, in `gemini-ai.service.ts`, `document-classification.ts` and `batch-translator.ts`. Log `usage.outputTokens.reasoning` (A4).
- **Risk:** lower accuracy on hard schedules. Same eval gate as B1; compare reasoning tokens and field accuracy per case.
- **Status (branch `claude/ai-pipeline-costs`):** the knob is built, the levels are **not** set. `GEMINI_THINKING_LEVEL_EXTRACTION`, `_GAP`, `_CLARITY`, `_TRANSLATION` and `_CLASSIFICATION` (`lib/services/ai/thinking-level.ts`, documented in `.env.example`) send `providerOptions.google.thinkingConfig.thinkingLevel` on that step's Gemini call only when set; unset sends no thinking configuration, so every request is unchanged, and an unknown value is ignored with a warning. The saving above starts only when someone sets them after the eval. Logging `usage.outputTokens.reasoning` (A4/B13) is not part of this change. Test: `tests/unit/gemini-thinking-level.test.ts`.

### B5. Each gap and clarity prompt carries about 7k tokens of ACORD schema and the full extraction JSON

- **What costs money:**
  - `schemaPromptBlock(...)` for the gap and clarity schemas embeds `AcordDataSchema.optional()`, about **25,600 characters** of JSON schema. I measured this today by rendering the block in a temporary test that was then deleted.
  - Both prompts also embed `JSON.stringify(acordData)` in full (`prompts.ts:82`).
  - `CLARITY_SPECIAL_FOCUS` tells the model to "Populate … arrays in acordData" (`prompts.ts:229`), which invites a full ACORD rewrite as output.
  - The extraction schema block is **28,935 characters**, about 8k tokens. Of that, about 14,200 characters is per-branch sections (vehicle, property, health, life, pet, travel, liability, marine, motor, home, life) that the prompt says to leave empty for every other branch.
- **€ impact:** about 7k input tokens per gap and clarity call (€0.0046 per run) plus about 3k per extraction when the branch is known: **€0.4 / €4 / €40**.
- **Fix (S–M):**
  - Drop `acordData` from the clarity and gap schemas, or replace it with the three arrays actually merged (`finePrintClauses`, `notableConditions`).
  - Send only the ACORD section of the detected branch, plus the cross-branch arrays, into the context.
  - When `lineOfBusinessHint` is set, render only that branch's schema section in the extraction block.
- **Risk:** the clarity → acordData merge (`orchestrator:3246-3251`) loses fields the model sometimes added. Check `tests/unit` coverage of `persistAnalysisArtifacts`.
- **Status (branch `claude/ai-pipeline-costs`):** done, all three parts (`lib/services/ai/acord-sections.ts`). Measured on the rendered blocks: a hinted extraction shows 18,654–20,375 characters of schema instead of 28,935 (8,560–10,281 saved per call; `other` or no hint is byte-identical to before); clarity's `acordData` schema is 2,107 characters instead of 25,525, on all three providers. Gap and clarity context now carry the detected family's sections and the cross-branch arrays only, which also takes the enrichment envelope (confidence, citations) and the policyholder's name, e-mail, phone and ΑΦΜ out of both prompts. The merge was a shallow spread, so the risk above was real in the other direction: a clarity answer carrying `vehicle` or `property` replaced the extraction's section, and the gap rules read those sections. Persistence now takes `finePrintClauses` and `notableConditions` from clarity and nothing else (its `perksAndBenefits` was already discarded). A scoped extraction is still validated against the full schema, and one that comes back for another family is stored under a version no cache lookup expects, so a wrong hint is never reused. Guard and tests: `tests/unit/acord-sections.test.ts`.

### B6. English translation is eager in a Greek-default product

- **What costs money:** `batchTranslateToEnglish` runs on every deep run (`orchestrator:1970-1990`), whatever `preferredLanguage` is. The default language is `el`.
- **€ impact:** about €0.0035 per run: **€0.3 / €2.7 / €27**.
- **Fix (M):** translate lazily, the first time an English reader opens the result (the translation cache already exists), or only when the owner's `preferredLanguage` is `en`.
- **Risk:** first-view latency for English readers, and the `translationFailed` warning path moves to read time.
- **Status (branch `claude/ai-pipeline-costs`):** done, the `preferredLanguage` variant. `batchTranslateToEnglish` runs only when the policy owner's stored language is `en` (`lib/wallet/english-translation.ts`; the language switch persists it). Otherwise the run is stamped `englishTranslation: "deferred"` on `resultJson.remediation` and `acordData.analysis.pipeline`, and the English side keeps the Greek placeholder it always had before translation, so no English reader renders an empty field. English readers checked: `AnalysisCard` (and `GapCard`/`LockedGapCard` inside it), the wallet policy page, `PolicyDetailsClientView`, the agent customer policy page, `/api/v1/policies/[id]` and `/api/v1/policies/[id]/gaps` (raw `ai_explanation`/`ai_suggestion`), `recommendation-generator.ts`, the protection page (prefers the definition's English description), `portfolio-gap-view.ts`, `analysis-comparison.ts`, and the savings and branded reports. The card (owner and agent views) and an English report now say «Shown in Greek». Lazy read-time translation was **not** built: those readers are spread across a dozen surfaces, each would need an AI-consent check before a model call, and the fallback already renders text. Also, `finePrintWarnings` and `hiddenPerks` are no longer translated on any run: nothing stores or reads them. Guard: `tests/unit/english-translation-only-for-english-readers.test.ts`.

### B7. The weekly digest goes to every policyholder, even with nothing to say

- **What costs money:** Brevo volume, plus the free-tier ceiling. 4.33 digests per user per month is about 80% of all email (U5).
- **Evidence:**
  - All policyholders get it, capped at 5,000 users (`weekly-digest.service.ts:59-70`).
  - It is sent even when renewals, new gaps and unread messages are all 0 (`:258`).
  - There is no `emailVerified` or activity filter.
  - Around 9 queries run per user, one after another. At 10,000 users the `take: 5000` silently drops half.
- **€ impact:** at 1,000 users the Monday burst (1,000 sends) exceeds Brevo's free 300/day and forces a paid tier, about **€25**. At 10,000 users, skipping empty digests (assume 60% are empty) and unverified accounts saves about **€30–50 / month**.
- **Fix (S):** skip when `renewals.length + newGaps + unreadMessages === 0`. Require `emailVerified` or `lastActiveAt` within 60 days. Batch the per-user queries into grouped queries. Paginate instead of using `take: 5000`.
- **Risk:** fewer touchpoints with dormant users. That is a retention trade-off, and churn-prevention already covers dormant users.

### B8. Sentry replays 10% of all sessions, anonymous visitors included, through a Vercel function

- **Evidence:** `replaysSessionSampleRate: 0.1` (`instrumentation-client.ts:55`); `tunnelRoute: "/monitoring"` (`next.config.ts:130`), which also passes through `proxy.ts`; `enableLogs: true` (:52).
- **€ impact:** replay overage **€0.1 / €2 / €26**, plus tunnel invocations, plus log volume.
- **Fix (S):** set `replaysSessionSampleRate` to 0 (keep `replaysOnErrorSampleRate: 1.0`), or 0.01 for signed-in users only. Exclude `/monitoring` from the proxy matcher. Turn `enableLogs` off, or filter to warn and above.
- **Risk:** fewer non-error session replays for UX research.

### B9. The proxy makes an Auth network call on every request, assets and Sentry tunnel included

- **Evidence:** `getUser()` runs before the public-prefix check (`proxy.ts:256-259`). The matcher only excludes `_next/*`, the favicon, the manifest and images (`:469-473`), so `.mp4`, fonts, `/monitoring`, `robots.txt` and `sitemap.xml` all run the proxy.
- **€ impact:** small in euros (invocations at $0.60/M plus memory-time): **€0 / €2 / €20**. The latency is noticeable.
- **Fix (S):**
  - Add `monitoring|videos/|.*\.(?:mp4|woff2?|txt|xml)$` to the matcher exclusion.
  - Skip `getUser()` on public prefixes for requests without an `sb-` cookie.
  - Consider `getClaims()` (local JWT check) where only the role is needed.
- **Risk:** auth bypass. Keep the protected-path branch on `getUser()`, and run `tests/unit` proxy tests.

### B10. Batch API (50% off) for non-interactive work

- **Scope:** agent bulk import (`bulkImportLimit`), catalogue backfills, verification, translation.
- **€ impact (assumption: 30% of agent analyses are batchable):** **€1 / €9 / €93**.
- **Fix (L):** submit Gemini batch jobs from the QStash consumer and poll with a scheduled callback.
- **Risk:** latency of minutes to hours. Never use it for the first upload a person is watching.

### B11. Prompt order defeats implicit caching

- **Evidence:** in extraction, the order is generic prompt → **branch pack and operator guidance** → about 8k-token schema block → document (`prompts.ts:111-150`, `gemini-ai.service.ts:233-240`). The large static block sits after the per-branch part, so it is shared only within one branch.
- **€ impact:** about 9k static tokens × 90% discount × $0.50/M ≈ €0.0035 per cache-hit extraction: **€0.6 / €6 / €56** at reasonable hit rates. That needs volume; below about 1,000 users hits are rare.
- **Fix (S):** order the static prompt and schema block first, then the branch pack and guidance, then the document. Check `usage.inputTokens.cacheRead` (exposed by `@ai-sdk/google`).
- **Risk:** none functional. Prompt order can shift outputs slightly, so use the same eval gate.
- **Status (branch `claude/ai-pipeline-costs`):** done for extraction. Gemini now sends static instructions → output contract (confidence line and schema block) → pack → operator guidance → document (`buildExtractionPrompt`'s `outputContract`); schema-constrained providers are unchanged. Because B5 scopes the schema by family, the scoped schema puts the family's sections **last**, after every cross-branch array, so two hinted extractions of different lines share the prompt through the end of the cross-branch arrays (the test measures over 75% of the request text). Not reordered: the gap and clarity prompts. After B3/B5 their schema blocks are small (measured: gap 702 characters; clarity 5,606, which with its instructions and checklist is a static part of about 2.5k tokens on flash-lite, so about $0.0006 a call even at a 100% hit rate), and moving the schema ahead of the data is a JSON-mode compliance risk no eval can check here. Reading `usage.inputTokens.cacheRead` is part of A4/B13 metering, not done here. Test: `tests/unit/extraction-prompt-cache-order.test.ts`.

### B12. Text-first extraction is not the saving TOKEN_ECONOMICS claimed on Gemini

- **Evidence:** `EXTRACTION_TEXT_FIRST` is off (`extraction-input.ts:31-33`). Gemini 3 bills a PDF page at 560 tokens by default. Greek text runs about 3 characters per token (the code's own estimate, `orchestrator:413`), so a 20-page schedule as text (about 60k characters, about 20k tokens) can cost **more** than as a file (about 11k tokens).
- **€ impact:** unknown, and possibly negative. Setting `mediaResolution: low` (280 tokens per page) for text-native PDFs saves about 5.6k tokens on a 20-page document: **€0.4 / €4 / €39**.
- **Fix (S):** measure both modes on the eval set before enabling. Keep text-first for its privacy benefit (W0-03), not as a cost lever.

### B13. Metering accuracy (no direct euro saving; it enables every measurement here)

- `TOKEN_COSTS` holds USD under an EUR label (`token-utils.ts:7-11`), and Sonnet 5 is metered at $3/$15 against today's $2/$10.
- Q&A records `env.GEMINI_MODEL_QA` instead of the routed model (`gemini-ai.service.ts:651,658`).
- Translation is recorded as `other`.
- Failed calls are not recorded (A4), and reasoning tokens are dropped.
- The estimator over-estimates by 3.4× (`token-budget-estimator.ts:30-33`), which blocks legitimate runs near the cap and inflates every budget derived from it (A6).
- **Fix (S):** convert at a stated FX rate, or rename the column semantics. Record the routed model, split translation out, record failures and reasoning, and re-fit the estimator from §7 query 1.

### B14. Smaller items

- **`protection-score-refresh` recomputes up to 500 stale scores a day for users who never visit.** `getProtectionScore` already recomputes when read and stale (`gap-engine/index.ts:849-876`). Restrict the cron to users with `lastActiveAt` in the last 30 days or a policy change since the last run. Saves DB load only.
- **Independent verification, when enabled, re-runs on cached extractions every re-analysis** (`orchestrator:1602`). Cache it by `(documentHash, version, verification provider)`.
- **The SSE route `app/api/v1/collaboration/events/route.ts` has no client.** Delete it, along with its inventory entry.
- **The Family 14-day trial can be repeated (HALTS H-028, owner decision).** Each trial can cost up to 25 × €0.103 ≈ €2.6 of deep runs. That is acceptable once checkout requires a card, but worth knowing.
- **Agent `NotificationWatcher` polls a server action every 10s while the tab is visible** (`components/notifications/NotificationWatcher.tsx:20`). That is about 2.9k invocations per agent per working day: cents.
- **Dev Supabase on Pro (if it is):** $25 a month for an environment CI barely uses. The free tier auto-pauses, which matches what STATUS observes. This is an owner decision.

---

## Top 10, ranked by € saved ÷ effort

Ranked at N = 1,000. Effort weights: S = 1, M = 2, L = 4. "Expected" uses the U7/U8 abuse assumptions; "deterministic" savings need no abuse.

| Rank | Finding | €/month at 1,000 (100 / 10,000) | Basis | Effort | Ratio |
|---|---|---|---|---|---|
| 1 | **A3** Agent scan: reserve against the plan budget; daily cap per plan | €531 (€53 / €5,314); exposure €2,657 per agent account | expected | S | 531 |
| 2 | **A1** Free re-extraction actions: always cache, reserve the tier budget, in-flight lock, DB cap | €410 (€41 / €4,100); exposure unbounded | expected | S | 410 |
| 3 | **A2** `/api/policies/extract`: 30-day capacity cap plus a cached result | €370 (€37 / €3,700); exposure €74 per account | expected | S | 370 |
| 4 | **A5** Remove or gate `ai_insights` on `/api/v1/recommendations` | €207 (€21 / €2,074); exposure about €2.6k per account | expected | S | 207 |
| 5 | **B2** Seed the extraction cache from the agent scan (and bulk) | €49 (€5 / €492); €16 once B1 lands | deterministic | S | 49 |
| 6 | **B1** Find out why production extracts on 3.5-flash and move to 3-flash after the eval. Largest deterministic saving. | €89 (€9 / €886) | deterministic | M (the eval is the effort; the switch itself is a config change) | 44 |
| 7 | **A4** Output caps, thinking and temperature, metering of failed calls, non-retryable schema errors | €32 (€3 / €322) + makes `cost_eur` true | expected (U8) | S | 32 |
| 8 | **B4** Thinking level low/minimal on Gemini 3 | €26 (€2.6 / €258) | deterministic (assumed −30% output) | S + eval | 26 |
| 9 | **B7** Skip empty and unverified weekly digests | €25 (€0 / €30–50) | deterministic | S | 25 |
| 10 | **A6** Euro-weighted budgets (or an extraction count) and top-up re-pricing | €41 (€4 / €411); removes the Family worst-case loss | expected | M | 20 |

The next three: B3 + B5 gap and clarity slimming (€12 at M), B11 prompt order for caching (€6 at S), B8 Sentry replays (€2 at S). **A7 (Upstash) and A8 (spend breaker) carry no euro figure of their own**, but every Part-A cap depends on them. Do them alongside items 1–4.

---

## TOKEN_ECONOMICS_2026-07 vs the code today

| § | Claim or recommendation | Status | Evidence |
|---|---|---|---|
| Header | "The pipeline runs Gemini 2.5 Pro for extraction and gap detection" | **Stale** | Default is `gemini-3-flash-preview` (`env.ts:16-17`); production measured 3.5-flash (B1) |
| §1 | Full analysis ≈ 180–220k tokens, extraction 85k | **Stale** | Measured 55,934 average, 99,936 maximum; extraction 27,797 average (STEP0-FINDINGS). The estimator (`token-budget-estimator.ts:30-33`) still says 85k × 1.2 |
| §2 | Blended per-analysis cost €0.19–0.28 | **Stale** | Measured about $0.10–0.15 (≈€0.09–0.13) at 3.5-flash; €0.048 on the default model |
| §2 | Clarity on `gemini-2.5-flash` | **Stale; superseded** | `gemini-3.1-flash-lite` (`env.ts:19`) |
| §3 | Plus €2.99 with 1M; Pro €9.99 with 3M; agents €19.99–99.99 | **Stale** | Plus €4.99/€39 (600k, no deep analysis); Family €8.99/€79 (8.7M); agents €0/29/79/199 (2M/19.6M/58.7M/156.3M) (`plan-defaults.ts`) |
| §3 | Top-ups repriced to €1.99–29.99 | **Done**, but **below cost at the production model** | `token-packages.ts`; A6 |
| §3 | "Single quota currency: the token budget" | **Done, and the wrong currency** | A6: tokens ≠ euros, and three extraction paths do not draw on it (A1–A3) |
| §4.1 | Agent-sponsored acquisition (charge the client's first analysis to the agent) | **Not done** | No attribution on `createRun` |
| §4.2 | Trial on the cheap path (`trial` tier) | **Not done** | `getDefaultModelForStep` always passes `"free"` (`orchestrator:289-295`); no trial tier exists |
| §4.3 | Extraction-cache dedupe "converges on cache hits across users" | **Done in part; the claim is false** | The cache is per `(policyId, documentId)` (`extraction-cache.ts:51-58`). Schedules are per customer anyway. It is also skipped entirely on the free path in production (A1) |
| §4.4 | Qualify before spending: verified email | **Done in part** | The document gate shipped (Sept 2026). `ENFORCE_EMAIL_VERIFICATION` still defaults to off |
| §4.5 | Trial scope reduction | **Not done** | — |
| §4.6 | Batch API for background runs | **Not done** | B10 |
| §4.7 | Context caching for fixed scaffolding | **Not done** | No caching calls; prompt order defeats implicit caching (B11) |
| §4.8 | Referral-funded generosity | **Not assessed** (outside cost scope) | — |
| §5.1 | Step-level model routing | **Done**, with models updated to the 3 family | `model-router.ts`. The gap step could now go to flash-lite (B3) |
| §5.2 | Local text before the LLM, "−55% per analysis" | **Built behind a flag, off; the saving is unsupported on Gemini 3** | `extraction-input.ts`; B12 |
| §5.3 | À-la-carte deep analysis €1.49 | **Not done as written** | A €3 one-off gap unlock exists per RESULT.md (pass 8) |
| §5.4 | Pro capped at 3M | **Superseded** | Family 8.7M (interim). Measured usage supports about 3M (A6) |
| §5.5 | Annual prepay −20% | **Done (deeper)** | −35% Plus, −27% Family (`plan-defaults.ts:276-284`) |
| §5.6 | Cost telemetry → pricing loop (`costEur`) | **Done in part** | Rows exist. They are USD under an EUR label, blind to failed calls and reasoning tokens, and have the wrong model on Q&A (B13). No monthly review in evidence |
| §6 | KPIs: AI cost < 15% of MRR, etc. | **Not instrumented** | No dashboard query found. §2.5 estimates about 8% as configured |

**`docs/token_pricing_analysis.md.resolved` (Feb 2026): entirely stale.**
- Its model, `gemini-2.0-flash` at €0.175/M, is retired.
- Its tiers (Essential €2.99, Professional €19.99) and the free 250k budget no longer exist.
- Its €0.99 per 1M top-up would sell far below cost today.
- What it proposed and is now built: the `token_usage`, `monthly_token_usage` and `token_balance` tables, and the purchase route.
- Keep it only as history.

---

## 7. Measurements to run when the database answers

These are read-only queries. Each one turns an assumption above into a fact.

```sql
-- 1. Real cost per operation and model, last 90 days (cost_eur is USD list; × 0.87 for €)
SELECT operation_type, model, count(*) AS calls,
       round(avg(input_tokens)) AS avg_in, round(avg(output_tokens)) AS avg_out,
       percentile_cont(0.95) WITHIN GROUP (ORDER BY output_tokens) AS p95_out,
       percentile_cont(0.99) WITHIN GROUP (ORDER BY output_tokens) AS p99_out,
       round(sum(cost_eur)::numeric, 4) AS cost_usd_list
FROM token_usage WHERE created_at > now() - interval '90 days'
GROUP BY 1, 2 ORDER BY cost_usd_list DESC;

-- 2. Why is extraction on 3.5-flash? (B1) Pinned, or fallback?
SELECT config_key, provider, model, is_active FROM ai_runtime_config;
SELECT provider, remediation_type, status, count(*)
FROM policy_analysis_steps
WHERE step_key = 'metadata_extraction_and_verification' AND created_at > now() - interval '90 days'
GROUP BY 1, 2, 3 ORDER BY 4 DESC;
-- (and `vercel env ls` for GEMINI_MODEL_EXTRACTION, names only)

-- 3. Extraction calls per policy and per user (the duplicate multiplier: A1, A2, B2)
SELECT policy_id, count(*) FROM token_usage
WHERE operation_type = 'policy_analysis' AND model NOT LIKE '%lite%'
GROUP BY 1 ORDER BY 2 DESC LIMIT 20;
SELECT admin_user_id, action_type, count(*) FROM activity_logs
WHERE action_type IN ('POLICY_EXTRACT_REQUESTED', 'AGENT_POLICY_SCANNED') AND timestamp > now() - interval '30 days'
GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 20;

-- 4. Budget headroom per tier (A6): measured monthly spend per user vs budget
SELECT tier, count(*) AS users, percentile_cont(0.95) WITHIN GROUP (ORDER BY total_tokens) AS p95_tokens,
       percentile_cont(0.95) WITHIN GROUP (ORDER BY total_cost_eur) AS p95_cost_usd_list
FROM monthly_token_usage GROUP BY 1;
```

Also check Google Cloud billing for the Gemini project. Compare the invoice for a month with `sum(cost_eur)` from query 1. The gap is the unmetered spend from A4.

---

*No product code was changed. To measure prompt sizes (§B5), two temporary files under `tests/unit/` rendered the schema prompt blocks once; both were deleted before this report was written, and the working tree held no other changes.*
