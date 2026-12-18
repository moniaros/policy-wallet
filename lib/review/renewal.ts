import { compareTerms, type ReviewDocument } from "@/lib/agent/renewal-review"
import { premiumHistory } from "@/lib/wallet/premium-history"
import { translator } from "@/lib/i18n/review"
import { formatCurrency, formatNumber } from "@/lib/i18n/format"
import { pickLang } from "@/lib/wallet/policy-detail"

import { coverageAmounts } from "@/lib/wallet/coverage-amounts"
import { isOutsideCover, type CoverageTerm } from "@/lib/wallet/coverage-terms"
import { getTranslations } from "@/lib/i18n"

function obj(value: unknown): Record<string, unknown> {
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}
function source(doc?: ReviewDocument) {
    return obj(obj(obj(doc?.extractionCache).extraction).acordData)
}
function listed(value: unknown, lang: "el" | "en", currency: string) {
    const t = translator(lang)
    const { summarize } = coverageAmounts(lang, getTranslations(lang).coverageDetails, currency)
    const out = new Map<string, string[]>()
    if (Array.isArray(value))
        for (const item of value) {
            const row = obj(item)
            const name = typeof row.name === "string" ? row.name : pickLang(obj(row.name), lang)
            if (!name?.trim()) continue
            const term = item as CoverageTerm
            const { limit, deductible } = summarize(term)
            const status = isOutsideCover(term)
                ? t("out")
                : term.status === "included" || term.status === "optional_taken"
                  ? t("in")
                  : row.status
                    ? t("unknown")
                    : ""
            const parts = [
                status,
                limit && t("limit") + " " + limit,
                deductible && t("excess") + " " + deductible,
                typeof row.usageLimit === "string" || typeof row.usageLimit === "number"
                    ? String(row.usageLimit)
                    : pickLang(obj(row.usageLimit), lang),
            ]
            const value = parts.filter(Boolean).join(" · ")
            const key = name.trim()
            const values = out.get(key) ?? []
            values.push(value || t("unknown"))
            out.set(key, values)
        }
    return new Map(Array.from(out, ([name, terms]) => [name, terms.sort().join(" / ")] as const))
}
export function renewalReview(docs: Parameters<typeof premiumHistory>[0], number: string, lang: "el" | "en") {
    const t = translator(lang)
    const valid = docs.filter(
        (d) => !d.supersededById && (!d.validationStatus || d.validationStatus === "validated"),
    )
    const h = premiumHistory(valid, number)
    const [latest, prior] = h.entries
    const changes: string[] = []
    const questions: string[] = [t(h.change?.amount ? "ask" : "askBasis"), t("askLimits"), t("askExtras")]
    if (!h.change) return { h, changes, questions, summary: t("mismatch"), trend: null }
    const pair = [latest, prior].map((e) => valid.find((d) => d.id === e.id)!)
    const comparison = compareTerms(pair, number)
    const [after, before] = pair.map(source)
    const price = (v: number) => formatCurrency(v, lang, { currency: latest.currency!, decimals: 2 })
    const amount = (v: unknown) => (typeof v === "number" ? price(v) : t(v ? "yes" : "no"))
    for (const k of comparison.changed)
        changes.push(
            t(k) + " · " + amount(comparison.before?.values[k]) + " → " + amount(comparison.after?.values[k]),
        )
    for (const key of ["coverages", "perksAndBenefits"]) {
        if (!Array.isArray(before[key]) || !Array.isArray(after[key])) continue
        const a = listed(before[key], lang, latest.currency!),
            b = listed(after[key], lang, latest.currency!)
        for (const [name, value] of a) {
            if (!b.has(name)) changes.push(t("missing") + " · " + name)
            else if (value !== b.get(name))
                changes.push(
                    t("changed") +
                        " · " +
                        name +
                        " · " +
                        (value || t("unknown")) +
                        " → " +
                        (b.get(name) || t("unknown")),
                )
        }
        for (const name of b.keys()) if (!a.has(name)) changes.push(t("appeared") + " · " + name)
    }
    function charge(data: Record<string, unknown>, keys: string[]) {
        const policy = obj(data.policy)
        for (const row of [policy, obj(policy.premium)])
            for (const key of keys) {
                const value = row[key],
                    structured = obj(value)
                if (structured.currency && structured.currency !== latest.currency) continue
                const amount = typeof value === "number" ? value : structured.amount
                if (typeof amount === "number" && Number.isFinite(amount) && amount >= 0) return amount
            }
    }
    for (const key of ["tax", "fees"] as const) {
        const keys = key === "tax" ? ["tax", "taxes"] : [key]
        const a = charge(before, keys),
            b = charge(after, keys)
        if (a !== undefined && b !== undefined && a !== b)
            changes.push(t(key) + " · " + price(a) + " → " + price(b))
    }
    if (changes.length) questions[1] = t("askDifferences") + " " + changes[0]
    const all = h.entries.map((e) => valid.find((d) => d.id === e.id)!)
    const trend =
        all.length > 2 && !latest.notice && all.slice(1).every((d, i) => premiumHistory([all[i], d], number).change)
            ? price((Math.round(latest.amount * 100) - Math.round(h.entries.at(-1)!.amount * 100)) / 100)
            : null
    const summary =
        t(latest.notice ? "offerChange" : "change") +
        " · " +
        price(prior.amount) +
        " → " +
        price(latest.amount) +
        " · " +
        (h.change.amount > 0 ? "+" : "") +
        price(h.change.amount) +
        " (" +
        formatNumber(Math.sign(h.change.amount) * h.change.percent, lang, {
            style: "percent",
            maximumFractionDigits: 1,
        }) +
        ")"
    return { h, changes, questions, summary, trend }
}
