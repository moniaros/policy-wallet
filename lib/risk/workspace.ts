import { CUSTOMER_IDENTITY_SIGNAL, presentCustomerIdentity } from "@/lib/agent-consent"
import { getVisiblePolicyCountsByOwner, liveAgentRelationshipsWhere } from "@/lib/agent-visibility"
import { db } from "@/lib/db"
import { branchLabel } from "@/lib/insurance/taxonomy"
import { isPolicyCoverageActive, resolvePolicyLifecycle } from "@/lib/policy-status"
import { comparePriority, FACTOR_LABELS } from "@/lib/services/gap-engine/risk-assessment"
import type { MitigationKind, RiskPriority, RiskStatus } from "@/lib/services/gap-engine/risk-types"
import { toLifeContext } from "@/lib/services/gap-engine/life-context"
import { readRiskInputs } from "@/lib/services/risk-dna/service"
import { assembleRiskGraph } from "@/lib/services/risk-graph/service"
import { policyTitleLines } from "@/lib/wallet/policy-title"
import { DECISION_KIND, FIGURES_KIND, decisionSchema, entryKey, figuresSchema, type RiskDecision, type RiskFigures } from "./decisions"
import type { Household, LossPolicy } from "./loss-test"
import { policyFacts } from "./policy-facts"

export interface PlanRisk {
    id: string
    name: string
    status: RiskStatus
    priority: RiskPriority
    /** What the loss is, why it concerns this person, and what it would cost them. */
    explanation: string
    why: string
    impact: string
    options: { kind: MitigationKind; label: string; detail: string }[]
    /** «Covers accidents only», or a market limit worth knowing. */
    caveats: string[]
    /** Facts that are missing before anything can be said. */
    missing: string[]
    coveredBy: string[]
    decision: (Omit<RiskDecision, "kind"> & { savedAt: string }) | null
}

export interface RiskWorkspace {
    subjectId: string
    risks: PlanRisk[]
    notApplicable: number
    household: Household
    /** False when an advisor may not read the client's profile. */
    profileShared: boolean
    owns: { home: boolean | null; car: boolean | null; business: boolean | null }
    /** `ends`: the last day of the cover, when the document states one. */
    policies: (LossPolicy & { ends?: string | null })[]
    /** Policies not in force today: never counted, and the page says so. */
    lapsed: number
    figures: Omit<RiskFigures, "kind"> | null
}

const STATUS_ORDER: Record<RiskStatus, number> = {
    protection_gap: 0, opportunity: 1, applicable: 2, needs_review: 3, already_covered: 4, not_applicable: 5,
}

/** Everything the loss test, the plan and the printed report say. Throws «Forbidden» for a stranger. */
export async function loadRiskWorkspace(subjectId: string, language: "el" | "en", agentUserId?: string, now = new Date()): Promise<RiskWorkspace> {
    const writerId = agentUserId ?? subjectId
    const { profile, policies: rows, mayReadProfile } = await readRiskInputs(subjectId, agentUserId)
    const entries = await db.reviewEntry.findMany({
        where: { userId: writerId, kind: { in: [DECISION_KIND, FIGURES_KIND] }, recipientId: agentUserId ? subjectId : null },
        select: { kind: true, key: true, details: true, updatedAt: true },
    })
    const decisions = new Map(entries.flatMap((e) => {
        const parsed = decisionSchema.safeParse(e.details)
        return e.kind === DECISION_KIND && parsed.success ? [[e.key, { ...parsed.data, savedAt: e.updatedAt.toISOString() }] as const] : []
    }))
    const figures = figuresSchema.safeParse(entries.find((e) => e.kind === FIGURES_KIND)?.details)

    const ctx = toLifeContext(profile as Parameters<typeof toLifeContext>[0])
    const { assessments } = assembleRiskGraph(profile, rows)
    const live = rows.filter((p) => isPolicyCoverageActive(p, now))
    const titles = policyTitleLines(live, language)

    const risks = assessments
        .filter((a) => a.status !== "not_applicable")
        .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || comparePriority(a.priority, b.priority))
        .map((a): PlanRisk => {
            const decision = decisions.get(entryKey(a.riskId, subjectId, writerId))
            return {
                id: a.riskId,
                name: a.name[language],
                status: a.status,
                priority: a.priority,
                explanation: a.riskExplanation[language],
                // Unanswered facts would be printed as if they were the person's own.
                why: a.applicability === "applicable" ? a.whyItApplies[language] : "",
                impact: a.applicability === "applicable" ? a.expectedImpact[language] : "",
                options: a.mitigations.map((m) => ({ kind: m.kind, label: m.label[language], detail: m.detail[language] })),
                caveats: [a.partialCover?.[language], a.eligibilityNote?.[language]].filter((x): x is string => !!x),
                missing: a.missingFactors.map((f) => FACTOR_LABELS[f][language]),
                coveredBy: a.coveredBy.map((line) => branchLabel(line, language)),
                decision: decision ? { choice: decision.choice, who: decision.who, due: decision.due, note: decision.note, done: decision.done, seen: decision.seen, savedAt: decision.savedAt } : null,
            }
        })

    return {
        subjectId,
        risks,
        notApplicable: assessments.length - risks.length,
        household: {
            income: ctx.known.income ? ctx.annualIncome : null,
            savings: ctx.known.savings ? ctx.savingsAmount : null,
            mortgage: ctx.known.mortgage ? (ctx.mortgageAmount ?? 0) : null,
            loans: ctx.known.loans ? (ctx.loanAmount ?? 0) : null,
        },
        profileShared: mayReadProfile,
        owns: {
            home: ctx.known.propertyOwnership || ctx.known.residence ? ctx.propertiesOwned > 0 : null,
            car: ctx.known.vehicles ? ctx.vehiclesCount > 0 : null,
            business: ctx.known.businessOwnership ? ctx.ownsBusiness : null,
        },
        policies: live.map((p) => ({ id: p.id, title: titles.get(p.id) ?? "", ends: resolvePolicyLifecycle(p, now).endDate?.toISOString() ?? null, ...policyFacts(p) })),
        lapsed: rows.length - live.length,
        figures: figures.success ? { income: figures.data.income, savings: figures.data.savings, mortgage: figures.data.mortgage, loans: figures.data.loans, inputs: figures.data.inputs } : null,
    }
}

/** The client's name as this advisor may see it, or null when the relationship is over. */
export async function clientForRisk(agentUserId: string, customerId: string) {
    const relationship = await db.customerRelationship.findFirst({
        where: { ...liveAgentRelationshipsWhere(agentUserId), policyholderUserId: customerId },
        select: { agentUserId: true, activationStatus: true, customer: { select: { name: true, email: true, ...CUSTOMER_IDENTITY_SIGNAL } } },
    })
    if (!relationship) return null
    const counts = await getVisiblePolicyCountsByOwner(agentUserId, [customerId])
    return presentCustomerIdentity(relationship, relationship.customer, counts.get(customerId) ?? 0).name
}
