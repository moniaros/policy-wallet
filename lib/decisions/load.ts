import { db } from "@/lib/db"
import { formatDate } from "@/lib/i18n/format"
import { resolvePolicyLifecycle } from "@/lib/policy-status"
import { renewalReview } from "@/lib/review/renewal"
import { claimDeadlineLine, claimDeadlines } from "@/lib/wallet/claim-deadlines"
import { resolveInsurerDisplay } from "@/lib/wallet/insurer-registry"
import { displayInsurerName } from "@/lib/wallet/policy-identity"
import { termPremium } from "@/lib/wallet/policy-facts"
import { policyTitleLines } from "@/lib/wallet/policy-title"
import { premiumCurrencyOf, selectPremiumBearingPolicies } from "@/lib/wallet/premium-footprint"
import { policyFacts, type PolicyFacts } from "@/lib/risk/policy-facts"
import { athensDate } from "@/lib/wellness/nudges"
import {
    CLAIM_DECISION, claimDecisionSchema, renewalKey,
    type ClaimDecision, type Offer, type RenewalDecision,
} from "./records"
import { renewalDecisions } from "./choices"
import type { Terms } from "./renewal-offer"
import type { YearPolicy } from "./year"

const POLICY = {
    id: true, ownerUserId: true, insurerName: true, nickname: true, policyNumber: true, lineOfBusiness: true, acordData: true,
    status: true, startDate: true, endDate: true, premiumAmount: true, premiumCurrency: true,
} as const

/** The one excess and the one limit that stand for a policy, or null when it states several. */
export function mainTerms(facts: PolicyFacts): Pick<Terms, "excess" | "limit"> {
    const one = (values: (number | null | undefined)[]) => {
        const known = [...new Set(values.filter((v): v is number => typeof v === "number"))]
        return known.length === 1 ? known[0] : null
    }
    const events = Object.values(facts.events)
    // A limit repeated across fire, flood and earthquake is the building's sum insured.
    return { excess: one(events.map((e) => (e.deductible?.percent == null ? e.deductible?.amount : null))), limit: facts.insuredValue ?? one(events.map((e) => e.cap)) }
}

export interface RenewalPage {
    policy: { id: string; title: string; line: string; end: string; days: number; currency: string }
    current: Terms
    decision: RenewalDecision | null
    /** An uploaded renewal notice, already filled in as the first offer. */
    notice: Offer | null
    /** What stops being paid for if cover ends and nothing replaces it. */
    facts: PolicyFacts
}

/** Everything the renewal page needs, for the owner. Null when the term has no end to decide about. */
export async function loadRenewal(userId: string, policyId: string, language: "el" | "en", now = new Date()): Promise<RenewalPage | null> {
    const [wallet, documents, decisions] = await Promise.all([
        db.policy.findMany({ where: { ownerUserId: userId, status: { not: "deleted" } }, select: POLICY }),
        db.policyDocument.findMany({
            where: { policyId, policy: { ownerUserId: userId, status: { not: "deleted" } }, supersededById: null, OR: [{ validationStatus: "validated" }, { validationStatus: null }] },
            select: { id: true, documentKind: true, uploadedAt: true, effectiveFrom: true, effectiveTo: true, extractionCache: true },
        }),
        renewalDecisions(userId),
    ])
    const policy = wallet.find((p) => p.id === policyId)
    if (!policy) return null
    const { endDate, daysUntilExpiry } = resolvePolicyLifecycle(policy, now)
    if (!endDate || daysUntilExpiry === null) return null
    const end = athensDate(endDate)
    const facts = policyFacts(policy)
    const currency = premiumCurrencyOf(policy)
    const latest = renewalReview(documents, policy.policyNumber, language).h.entries[0]
    return {
        policy: { id: policy.id, title: policyTitleLines(wallet, language).get(policy.id) ?? "", line: facts.family, end, days: daysUntilExpiry, currency },
        current: { premium: termPremium(policy), ...mainTerms(facts) },
        decision: decisions.get(renewalKey(policy.id, end)) ?? null,
        notice: latest?.notice && latest.currency === currency
            ? { name: displayInsurerName(resolveInsurerDisplay(policy.insurerName).displayName) ?? "", premium: latest.amount, excess: null, limit: null, cover: "unknown" }
            : null,
        facts,
    }
}

export interface YearRow extends YearPolicy { decision: RenewalDecision | null; days: number | null }

/** Policies in force today, with the decision about the term that is running. */
export async function loadYear(userId: string, language: "el" | "en", now = new Date()): Promise<YearRow[]> {
    const [wallet, decisions] = await Promise.all([
        db.policy.findMany({ where: { ownerUserId: userId, status: { notIn: ["deleted", "analyzing"] } }, select: POLICY }),
        renewalDecisions(userId),
    ])
    const titles = policyTitleLines(wallet, language)
    const dated = new Set<string>()
    const rows = selectPremiumBearingPolicies(wallet, now).policies.map((p) => {
        dated.add(p.id)
        const { endDate, daysUntilExpiry } = resolvePolicyLifecycle(p, now)
        const end = endDate ? athensDate(endDate) : null
        return {
            id: p.id, title: titles.get(p.id) ?? "", start: p.startDate ? athensDate(p.startDate) : null, end, days: daysUntilExpiry,
            premium: termPremium(p), currency: premiumCurrencyOf(p), decision: end ? (decisions.get(renewalKey(p.id, end)) ?? null) : null,
        }
    })
    // Left out of every total because no end date could be read. The page has to say so.
    const undated = wallet.filter((p) => !dated.has(p.id) && resolvePolicyLifecycle(p, now).status === "unknown_duration").map((p) => ({
        id: p.id, title: titles.get(p.id) ?? "", start: null, end: null, days: null, premium: termPremium(p), currency: premiumCurrencyOf(p), decision: null,
    }))
    return [...rows.sort((a, b) => (a.end ?? "9999").localeCompare(b.end ?? "9999")), ...undated]
}

export interface ClaimPolicy { id: string; title: string; facts: PolicyFacts; deadlines: string[]; validity: string | null }
export interface SavedClaimCheck extends Omit<ClaimDecision, "kind"> { id: string; policyId: string; title: string }

/** Policies in force, what each states about a loss, and the checks already saved. */
export async function loadClaimCheck(userId: string, language: "el" | "en", now = new Date()): Promise<{ policies: ClaimPolicy[]; saved: SavedClaimCheck[] }> {
    const [wallet, rows] = await Promise.all([
        db.policy.findMany({ where: { ownerUserId: userId, status: { notIn: ["deleted", "analyzing"] } }, select: POLICY }),
        db.reviewEntry.findMany({ where: { userId, kind: CLAIM_DECISION, policyId: { not: null } }, select: { id: true, policyId: true, details: true }, orderBy: { updatedAt: "desc" }, take: 50 }),
    ])
    const titles = policyTitleLines(wallet, language)
    return {
        policies: selectPremiumBearingPolicies(wallet, now).policies.map((p) => {
            const { endDate } = resolvePolicyLifecycle(p, now)
            return {
                id: p.id, title: titles.get(p.id) ?? "", facts: policyFacts(p), validity: endDate ? formatDate(endDate, language) : null,
                deadlines: claimDeadlines(p.acordData, language).map(claimDeadlineLine),
            }
        }),
        saved: rows.flatMap((row) => {
            const parsed = claimDecisionSchema.safeParse(row.details)
            if (!parsed.success || !row.policyId || !titles.has(row.policyId)) return []
            const { kind: _kind, ...details } = parsed.data
            return [{ ...details, id: row.id, policyId: row.policyId, title: titles.get(row.policyId) ?? "" }]
        }),
    }
}
