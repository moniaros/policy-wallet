/**
 * English is bought only for someone who reads English (platform-costs audit
 * 2026-11-25, B6).
 *
 * The analysis prose is written in Greek, and a batch translation pass filled
 * its English side on EVERY deep run — in a Greek-default product. It now runs
 * when the policy's owner reads English (their stored preferredLanguage, which
 * the language switch persists); otherwise the run is marked `deferred` and
 * the English side keeps the Greek placeholder.
 *
 * What this pins:
 *   • the decision, and the notice an English reader gets (card and report);
 *   • the placeholder invariant every English reader relies on — the English
 *     side of the prose is never empty, it is the Greek text;
 *   • fields nobody stores are not translated at all;
 *   • a source guard enumerating every batchTranslateToEnglish( call under
 *     app/, components/, lib/, scripts/ — each must sit inside the
 *     `englishTranslation === "eager"` gate. Probes prove it red and green.
 */
import { describe, expect, it } from "vitest"
import { readFileSync, readdirSync, statSync } from "node:fs"
import path from "node:path"

import { englishDeferredFor, englishTranslationFor } from "@/lib/wallet/english-translation"
import {
    collectClarityTextsForTranslation,
    wrapClarityResultsBilingual,
    wrapGapResultsBilingual,
} from "@/lib/services/translation/greek-to-bilingual"
import { generateSavingsReportHtml } from "@/lib/services/reports/savings-report"
import { AnalysisPipelineSchema } from "@/lib/schemas/acord-envelope"
import { el } from "@/lib/i18n/translations/el"
import { en } from "@/lib/i18n/translations/en"

describe("the decision — eager only for an owner who reads English", () => {
    it("an English owner gets English; everyone else, including a missing or unknown value, does not", () => {
        expect(englishTranslationFor("en")).toBe("eager")
        for (const stored of ["el", null, undefined, "", "fr"]) expect(englishTranslationFor(stored)).toBe("deferred")
    })

    it("only an English viewer of a deferred run is told it is shown in Greek", () => {
        expect(englishDeferredFor("en", "deferred")).toBe(true)
        expect(englishDeferredFor("el", "deferred")).toBe(false)
        expect(englishDeferredFor("en", "eager")).toBe(false)
        // A run before B6 carries no marker: it was translated.
        expect(englishDeferredFor("en", undefined)).toBe(false)
        expect(englishDeferredFor("en", null)).toBe(false)
    })

    it("the stored pipeline record declares the marker (strict envelope)", () => {
        expect(AnalysisPipelineSchema.safeParse({ status: "completed", englishTranslation: "deferred" }).success).toBe(true)
        expect(AnalysisPipelineSchema.safeParse({ status: "completed", englishTranslation: "sometimes" }).success).toBe(false)
    })

    it("both bundles carry the notice", () => {
        expect(en.analysis.translationDeferred).toBe("Shown in Greek")
        expect(en.analysis.translationDeferredHint).toMatch(/written in Greek/)
        expect(el.analysis.translationDeferred).toMatch(/ελληνικά/)
        expect(el.analysis.translationDeferredHint.length).toBeGreaterThan(20)
    })
})

describe("the placeholder every English reader falls back to is never empty", () => {
    it("gap prose: the English side is the Greek text until translated", () => {
        const [gap] = wrapGapResultsBilingual([{ slug: "s", explanation: "Δεν καταγράφεται τηλέφωνο.", suggestion: "Ελέγξτε το ασφαλιστήριο." }])
        expect(gap.explanation).toEqual({ en: "Δεν καταγράφεται τηλέφωνο.", el: "Δεν καταγράφεται τηλέφωνο." })
        expect(gap.suggestion.en).toBe("Ελέγξτε το ασφαλιστήριο.")
    })

    it("clarity prose: every stored field's English side carries text", () => {
        const clarity = wrapClarityResultsBilingual({
            plainLanguageSummary: "Σύνοψη ασφαλιστηρίου",
            coverageSnapshot: { covered: [], notCovered: [], limits: [], deductibles: [], exclusions: [] },
            savingsOpportunities: [{ action: "Ενέργεια", rationale: "Αιτιολόγηση", estimatedAnnualSavingsEur: null, confidence: 50 }],
            coverageGaps: [{ slug: "g", evidence: "Στοιχείο", recommendation: "Σημείωση" }],
            checklistScores: [{ pillarKey: "k", pillarName: "Πυλώνας", checksPassed: 1, checksTotal: 2, successPct: 50, notes: "Σημειώσεις" }],
            priorityActions: [{ priority: "high", action: "Ενέργεια", reason: "Λόγος" }],
        })
        const english = [
            clarity.plainLanguageSummary.en,
            clarity.savingsOpportunities[0].action.en,
            clarity.savingsOpportunities[0].rationale.en,
            clarity.coverageGaps[0].evidence.en,
            clarity.checklistScores[0].pillarName.en,
            clarity.checklistScores[0].notes.en,
            clarity.priorityActions[0].action.en,
            clarity.priorityActions[0].reason.en,
        ]
        for (const text of english) expect(text.trim().length).toBeGreaterThan(0)
    })
})

describe("fields nobody stores are not translated", () => {
    it("finePrintWarnings and hiddenPerks are not collected, and pass through rebuild untouched", () => {
        const clarity = wrapClarityResultsBilingual({
            plainLanguageSummary: "Σύνοψη",
            coverageSnapshot: { covered: [], notCovered: [], limits: [], deductibles: [], exclusions: [] },
            savingsOpportunities: [],
            coverageGaps: [],
            checklistScores: [],
            priorityActions: [],
            finePrintWarnings: [{ clause: "Ρήτρα που δεν αποθηκεύεται", riskLevel: "warning", impact: "Επίπτωση" }],
            hiddenPerks: [{ name: "Παροχή που δεν αποθηκεύεται", description: "Περιγραφή" }],
        })
        const { texts, rebuild } = collectClarityTextsForTranslation(clarity)
        expect(texts).toEqual(["Σύνοψη"])
        const rebuilt = rebuild(["Summary"])
        expect(rebuilt.plainLanguageSummary).toEqual({ en: "Summary", el: "Σύνοψη" })
        expect(rebuilt.finePrintWarnings).toEqual(clarity.finePrintWarnings)
        expect(rebuilt.hiddenPerks).toEqual(clarity.hiddenPerks)
    })

    it("and nothing outside the AI layer reads them (so nothing renders them in any language)", () => {
        const readers = universe(["app", "components", "lib"]).filter((f) => {
            if (f.startsWith("lib/services/ai/") || f === "lib/services/translation/greek-to-bilingual.ts") return false
            return /\b(finePrintWarnings|hiddenPerks)\b/.test(stripComments(readFileSync(f, "utf8")))
        })
        expect(readers).toEqual([])
    })
})

describe("the English report says when the analysis is shown in Greek", () => {
    const resultJson = (englishTranslation?: string) => ({
        metadata: {},
        gapResults: [],
        plainLanguageSummary: { en: "Σύνοψη στα ελληνικά", el: "Σύνοψη στα ελληνικά" },
        remediation: englishTranslation ? { englishTranslation } : {},
    })
    const at = "2026-11-25T10:00:00.000Z"

    it("deferred + English: the notice, then the Greek prose", () => {
        const html = generateSavingsReportHtml(resultJson("deferred"), at, "en")
        expect(html).toContain(`${en.analysis.translationDeferred}:`)
        expect(html.indexOf(en.analysis.translationDeferred)).toBeLessThan(html.indexOf("Σύνοψη στα ελληνικά"))
    })

    it("a Greek report, an eager run, or a run before B6 carries no notice", () => {
        expect(generateSavingsReportHtml(resultJson("deferred"), at, "el")).not.toContain(el.analysis.translationDeferred)
        expect(generateSavingsReportHtml(resultJson("eager"), at, "en")).not.toContain(en.analysis.translationDeferred)
        expect(generateSavingsReportHtml(resultJson(), at, "en")).not.toContain(en.analysis.translationDeferred)
    })
})

describe("the orchestrator and the card are wired to the same decision", () => {
    const orchestrator = stripComments(readFileSync("lib/services/analysis/policy-analysis-orchestrator.service.ts", "utf8"))
    const card = stripComments(readFileSync("app/(protected)/wallet/[id]/AnalysisCard.tsx", "utf8"))
    const agentPage = stripComments(readFileSync("app/(protected)/customers/[id]/policy/[policyId]/page.tsx", "utf8"))

    it("the run decides from the owner's stored language and records the decision on the run and the policy", () => {
        expect(orchestrator).toMatch(/englishTranslationFor\(owner\?\.preferredLanguage\)/)
        expect(orchestrator).toMatch(/const englishTranslation = await this\.englishTranslationForOwner\(policy\.ownerUserId/)
        // On the remediation summary (resultJson) and on acordData.analysis.pipeline.
        expect(orchestrator).toMatch(/translationFailed: translationFailed \|\| undefined,\s*englishTranslation,/)
        expect(orchestrator).toMatch(/englishTranslation: pipeline\.englishTranslation/)
    })

    it("the card and the agent page show the notice through the shared predicate", () => {
        expect(card).toMatch(/englishDeferredFor\(language, englishTranslation \?\? analysisPipeline\?\.englishTranslation\)/)
        expect(card).toMatch(/t\.analysis\.translationDeferredHint/)
        expect(agentPage).toMatch(/englishTranslation=\{\(policy\.acordData as any\)\?\.analysis\?\.pipeline\?\.englishTranslation \?\? null\}/)
    })
})

// ── Source guard: every translation call sits behind the gate ───────────────

const ROOT = process.cwd()

function stripComments(src: string): string {
    return src
        .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
        .replace(/(^|[^:"'`\\])\/\/.*$/gm, (m, lead: string) => lead + " ".repeat(m.length - lead.length))
}

/** Index of the `}` closing the `{` at `open` (string literals skipped). */
function closingBrace(code: string, open: number): number {
    let depth = 0
    let quote: string | null = null
    for (let i = open; i < code.length; i++) {
        const c = code[i]
        if (quote) {
            if (c === "\\") i++
            else if (c === quote) quote = null
            continue
        }
        if (c === '"' || c === "'") {
            quote = c
            continue
        }
        if (c === "{") depth++
        else if (c === "}" && --depth === 0) return i
    }
    return code.length
}

/** Every batchTranslateToEnglish( CALL not inside an `if (englishTranslation === "eager") { … }` block. */
export function ungatedTranslationCalls(source: string, file: string): string[] {
    const code = stripComments(source)
    const gates = [...code.matchAll(/if\s*\(\s*englishTranslation\s*===\s*["']eager["']\s*\)\s*\{/g)].map((m) => {
        const open = m.index! + m[0].length - 1
        return [open, closingBrace(code, open)] as const
    })
    const findings: string[] = []
    for (const m of code.matchAll(/(?<!function\s+)\bbatchTranslateToEnglish\s*\(/g)) {
        const at = m.index!
        if (!gates.some(([open, close]) => at > open && at < close)) {
            findings.push(`${file}: batchTranslateToEnglish( outside the englishTranslation === "eager" gate`)
        }
    }
    return findings
}

function universe(dirs: string[]): string[] {
    const walk = (dir: string, out: string[] = []): string[] => {
        for (const entry of readdirSync(dir)) {
            if (entry === "node_modules" || entry === ".next" || entry.startsWith(".")) continue
            const full = path.join(dir, entry)
            if (statSync(full).isDirectory()) walk(full, out)
            else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.tsx?$/.test(entry)) out.push(full)
        }
        return out
    }
    return dirs
        .map((d) => path.join(ROOT, d))
        .filter((d) => {
            try {
                return statSync(d).isDirectory()
            } catch {
                return false
            }
        })
        .flatMap((d) => walk(d))
        .map((f) => path.relative(ROOT, f).replace(/\\/g, "/"))
}

describe("source guard — no translation pass runs without an English reader", () => {
    const files = universe(["app", "components", "lib", "scripts"])
    const callers = files.filter((f) => /(?<!function\s+)\bbatchTranslateToEnglish\s*\(/.test(stripComments(readFileSync(path.join(ROOT, f), "utf8"))))

    it("enumerates a real universe that contains the orchestrator's call", () => {
        expect(files.length).toBeGreaterThan(400)
        expect(callers).toContain("lib/services/analysis/policy-analysis-orchestrator.service.ts")
    })

    it("every caller is gated", () => {
        const findings = callers.flatMap((f) => ungatedTranslationCalls(readFileSync(path.join(ROOT, f), "utf8"), f))
        expect(findings, findings.join("\n")).toEqual([])
    })

    it("is proven red and green on committed probes", () => {
        const probe = (name: string) => readFileSync(path.join(ROOT, "tests/fixtures/guard-probes", name), "utf8")
        expect(ungatedTranslationCalls(probe("translation-ungated.ts.txt"), "ungated")).toEqual([
            'ungated: batchTranslateToEnglish( outside the englishTranslation === "eager" gate',
        ])
        expect(ungatedTranslationCalls(probe("translation-gated.ts.txt"), "gated")).toEqual([])
    })
})
