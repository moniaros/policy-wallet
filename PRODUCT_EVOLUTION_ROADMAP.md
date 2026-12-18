# Implementation checklist

## Follow-up released in ea35f38d

The table records local acceptance. See [production verification](PRODUCT_QA_REPORT.md#production-verification-of-ea35f38d) for the live test scope and remaining external checks.

Use PRODUCT_FEATURE_GAP_MATRIX.md for the starting state and PRODUCT_QA_REPORT.md for the run scope.

| Requirement | Status | Relevant implementation | Acceptance criteria | Test evidence | Remaining dependency |
|---|---|---|---|---|---|
| 0. Verify baseline | Reviewed | PRODUCT_CURRENT_STATE_AUDIT.md, PRODUCT_DOMAIN_MODEL.md | Walk six roles and identify actual gaps | 48 desktop and mobile observations | Production rollout separate |
| 1. Prevention and benefits | Integrated locally | lib/review/agenda.ts, lib/prevention/plan.ts, PolicyholderHome.tsx | Consistent next action and current source | policyholder-prevention-plan, prevention-hub, prevention-personalization | Hub flag, verified evidence |
| 2. Renewal and savings | Integrated locally | premium-history.ts, renewal-review.ts, review/Renewals.tsx | Compare defensible terms, persist checks, reset for replacement | automatic-premium-history, review-evolution, personal-review | Insurer data quality |
| 3. Digest and value | Integrated locally | review/value.ts, signals.ts, monitor.ts, Value.tsx | Adjacent periods, one notice per eligible account and channel | review-value, local job and duplicate run | Hosted scheduling, provider delivery |
| 4. Scenarios, incidents and contacts | Integrated locally | scenarios.ts, Assistance.tsx, review/actions.ts | Partial evidence stays inconclusive, retain dated log | review-actions, review-evolution, personal-review | External provider and insurer wording evaluation |
| 5. Household and score | Integrated locally | CalendarAccess.tsx, family-invites.ts, Family.tsx, gap-engine | Recipient reads only chosen event and can leave, explain assessment | Two-user personal-review, permission tests and direct HTTP denial | Consent and eligibility review |
| 6. Advisor | Integrated locally | PacketDraft.tsx, Packets.tsx, permissions.ts | Topic-specific text, authorised response and withdrawal | Separate owner and agent browser sessions | Verified advisor |
| 7. Conversion, reliability and release | Local QA complete | Upgrade, positioning.ts, metrics.ts, sentry-scrub.ts | Gates, usable mobile copy, telemetry isolation | money-path, cross-tenant, UI matrix, accessibility and build | Legal, provider, commercial and deployment decisions |

## Earlier production release

Baseline f9f9f03e. Shipped as 697108af on NEW-UI. The phase evidence below describes local tests. See PRODUCT_QA_REPORT.md for production checks. PRODUCT_FEATURE_GAP_MATRIX.md describes the starting point. PRODUCT_QA_REPORT.md records verification and PRODUCT_RELEASE_READINESS.md describes the release gates.

| Phase and requirement | Status | Implementation | Acceptance | Evidence | Dependency |
|---|---|---|---|---|---|
| 0. Sources, roles and boundaries | Reviewed | PRODUCT_CURRENT_STATE_AUDIT.md, PRODUCT_DOMAIN_MODEL.md, prisma/schema.prisma | Preserve established sources and visibility | Six role walkthroughs, migration status | Staging rehearsal |
| 1. Prevention and utilisation | Integrated | lib/prevention, review/Agenda.tsx, dashboard/PolicyholderHome.tsx | Maintain Free tracking, distinguish used and unknown, keep receipt by period | prevention-hub and wellness-prevention Playwright, receipt reload | Hub flag |
| 2. Renewal and savings | Integrated | lib/wallet/premium-history.ts, lib/review/renewal.ts, review/Renewals.tsx | Consecutive terms, signed amount, percent, documented differences and export | review-evolution and personal-review, document replacement and deletion | Comparable validated readings |
| 3. Recurring review | Integrated | lib/review/signals.ts, monitor.ts, review/Value.tsx, Monitor.tsx, checkup-reminder | Private cadence-limited messages, current tasks, separate value categories | review-monitor, duplicate scan, local Mailpit, previous-year filter | Real provider delivery, cron capacity |
| 4. Scenarios, incidents and contacts | Integrated locally | review/Assistance.tsx, Form.tsx, lib/review/scenarios.ts, wallet/actions.ts | Evidence before model, explicit unknown, no implied submission, usable files | Exclusion and source tests, missing phone, byte-checked ZIP | Live model, source quality, storage review |
| 5. Household and score | Integrated | review/Family.tsx, lib/review/permissions.ts, gap-engine | Private dependant assignment, revocable calendar items, explain missing assessment | Two sessions, downgrade, persistence test | Consent and broader invite review |
| 6. Advisor follow-up | Integrated | review/Packets.tsx, dashboard/agent/page.tsx | Scoped recipient can answer, revoke blocks subsequent reads | Separate authenticated owner and agent sessions | Verified relationship |
| 7. Conversion, privacy and QA | Deployed | lib/marketing/plan-claims.ts, lib/review/rules.ts, lib/review/metrics.ts, lib/services, tests | Enforce writes, explain tier, measure without case content, bilingual mobile and desktop | Unit suite, direct submissions, layout matrix, auth audit, accessibility and build | Billing sandbox, legal and operational sign-off |

Component paths beginning with review, wallet or dashboard live under app/(protected). Customer usage and conversion are hypotheses until a consented pilot. Use PRODUCT_RELEASE_READINESS.md for rollout checks and follow-up.
