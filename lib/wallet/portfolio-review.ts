import type { PremiumHistory } from "./premium-history"
import type { Policy } from "@/components/wallet/types"
import { coverageTerms, type CoverageTerm } from "./coverage-terms"
import { coverageAmounts } from "./coverage-amounts"
import { getTranslations } from "@/lib/i18n"
import { coverageNameKey } from "./review-tools"
import type { Language } from "@/lib/i18n/types"
import { athensDate } from "@/lib/wellness/nudges"
import { coverageEngineStatus, resolveCoverageEndDate } from "@/lib/policy-status"
import { findSameSubjectOverlap, insuredSubject, type PortfolioPolicyFacts } from "@/lib/services/gap-engine/portfolio-rules"
import { resolveCheckupBenefit } from "@/lib/wellness/checkup-benefit"
import { derivePolicyMeta, extractPolicySections, parsePolicyDate, pickLang } from "./policy-detail"
import { containsPlaceholderText } from "./policy-identity"
import { containsUnreadableMarker } from "./unreadable-value"
import { hasRecordedPremium, premiumCurrencyOf, selectPremiumBearingPolicies } from "./premium-footprint"

function readable(value: unknown) {
    return typeof value === "string" && !containsPlaceholderText(value) && !containsUnreadableMarker(value)
        ? value.trim() : ""
}

function coverages(data: Policy["acordData"], language: Language, copy: ReturnType<typeof getTranslations>["coverageDetails"]) {
    const { summarize } = coverageAmounts(language, copy, data?.policy?.currency)
    const rows: unknown[] = Array.isArray(data?.coverages) ? data.coverages : []
    return rows.flatMap(row => {
        if (!row || typeof row !== "object") return []
        const item = row as CoverageTerm
        const name = readable(item.name)
        if (!name) return []
        const status: "included" | "excluded" | "notTaken" | "unknown" = item.status === "included" || item.status === "optional_taken" ? "included"
            : item.status === "optional_not_taken" ? "notTaken" : item.status === "excluded" ? "excluded" : "unknown"
        return [{
            name, status, ...summarize({ ...item, limit: readable(item.limit), deductible: readable(item.deductible) }),
            explanation: readable(pickLang(item.explanation as Record<Language, string>, language)) || readable(item.description),
        }]
    })
}



// Only the owner's rows enter this view. A relative's shared contract is
// neither the viewer's expense nor evidence of their duplicate insurance.
export function buildPortfolioReview(owned: Policy[], language: Language, now: Date, histories?: Map<string, PremiumHistory>, tracker = false) {
    const today = athensDate(now)
    const copy = getTranslations(language).coverageDetails
    const active = selectPremiumBearingPolicies(owned, now).policies
    const facts: PortfolioPolicyFacts[] = active.map(p => ({
        ...p, status: coverageEngineStatus(p, now), startDate: parsePolicyDate(p.startDate),
        coverageEndDate: resolveCoverageEndDate(p),
    }))
    const rows = active.map((p, index) => {
        const end = athensDate(facts[index].coverageEndDate!)
        const renewal = parsePolicyDate(derivePolicyMeta(p.acordData).renewalDate)
        const sections = extractPolicySections(p.acordData)
        const checkup = p.acordData?.health?.annualCheckupIncluded === true
            ? resolveCheckupBenefit(p, null, now).state : null
        const currency = premiumCurrencyOf(p)
        return {
            history: histories?.get(p.id),
            id: p.id, label: [p.nickname || p.insurerName, p.policyNumber].filter(Boolean).join(" · "),
            hasDocument: Boolean(p.documents?.length),
            end, renewal: renewal && athensDate(renewal) >= today ? athensDate(renewal) : null,
            premium: hasRecordedPremium(p) && /^[A-Z]{3}$/.test(currency) ? Number(p.premiumAmount) : null,
            currency, checkup, covers: coverages(p.acordData, language, copy),
            exclusions: coverageTerms(p.acordData).otherExclusions.map(readable).filter(Boolean),
            perks: sections.perks.map(perk => ({
                name: readable(pickLang(perk.name, language)), limit: readable(perk.usageLimit),
                description: readable(pickLang(perk.description, language)),
            })).filter(perk => perk.name),
        }
    })
    const pairs: { left: number; right: number; shared: string[] }[] = []
    const groups = new Map<string, number[]>()
    facts.forEach((policy, right) => {
        const subject = insuredSubject(policy)
        if (!subject || !policy.startDate) return
        const group = groups.get(subject) ?? []
        for (const left of group) {
            if (!findSameSubjectOverlap(policy, [facts[left]])) continue
            const names = new Set(rows[right].covers.filter(c => c.status === "included").map(c => coverageNameKey(c.name)))
            const shared = rows[left].covers.filter(c => c.status === "included" && names.has(coverageNameKey(c.name))).map(c => c.name)
            pairs.push({ left, right, shared: [...new Set(shared)] })
        }
        group.push(right)
        groups.set(subject, group)
    })
    const dates = rows.flatMap((row, index) => [
        { index, date: row.end, kind: row.renewal === row.end ? "combined" as const : "expiry" as const },
        ...(row.renewal && row.renewal !== row.end ? [{ index, date: row.renewal, kind: "renewal" as const }] : []),
    ]).sort((a, b) => a.date.localeCompare(b.date))
    return { today, rows, pairs, dates, tracker }
}

export type PortfolioReview = ReturnType<typeof buildPortfolioReview>
