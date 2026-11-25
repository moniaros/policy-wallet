/**
 * Every extraction has an upper bound (docs/audits/platform-costs-2026-11-25.md
 * A1–A3, A6).
 *
 * An extraction is the expensive unit, and in Nov 2026 three paths bought one
 * with no bound at all: the free/Plus re-extraction server actions, the bulk
 * quick parse (30 a DAY, ~900 a month) and the agent scan (45 an HOUR, any
 * tier). This guard enumerates every `.extractPolicyData(` call under app/ and
 * lib/ from the filesystem, attributes it to the NAMED function that contains
 * it, and requires two things to precede the call inside that function:
 *
 *   1. a token reservation against the payer's budget — `reserveTokens(`;
 *   2. a DURABLE cap — a count of the caller's own audit rows
 *      (`countActionsSince(`, `enforceBillableCallPolicy(`,
 *      `claimBasicExtraction(`, `monthlyExtractionAllowance(`,
 *      `admitDeepExtraction(`), which holds across serverless instances where
 *      the in-memory rate limiter does not.
 *
 * Exemptions carry a reason and must match a live finding. Proven against a
 * committed probe.
 */
import { describe, it, expect } from "vitest"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { blankNonCode, enclosingScope, namedFunctions } from "../helpers/source-functions"

const REPO_ROOT = process.cwd()
const EXTRACTION_CALL = /\.extractPolicyData\s*\(/g
const RESERVATION = /\breserveTokens\s*\(/
const DURABLE_CAP = /\b(?:countActionsSince|enforceBillableCallPolicy|claimBasicExtraction|monthlyExtractionAllowance|admitDeepExtraction)\s*\(/

export function unboundedExtractions(source: string): string[] {
    const code = blankNonCode(source)
    const fns = namedFunctions(code)
    const findings: string[] = []
    for (const call of code.matchAll(EXTRACTION_CALL)) {
        const at = call.index!
        const scope = enclosingScope(fns, at)
        const name = scope?.name ?? "<module>"
        const before = scope ? code.slice(scope.start, at) : code.slice(0, at)
        if (!RESERVATION.test(before)) findings.push(`${name}: no token reservation before the call`)
        if (!DURABLE_CAP.test(before)) findings.push(`${name}: no durable cap before the call`)
    }
    return [...new Set(findings)]
}

function listSources(dirAbs: string, out: string[] = []): string[] {
    for (const entry of readdirSync(dirAbs)) {
        if (entry === "node_modules" || entry.startsWith(".")) continue
        const p = join(dirAbs, entry)
        if (statSync(p).isDirectory()) listSources(p, out)
        else if (/\.(ts|tsx)$/.test(entry) && !/\.(test|spec|d)\.tsx?$/.test(entry)) out.push(p)
    }
    return out
}

/** Keyed `file#finding`, each with the reason the bound lives elsewhere. */
const EXEMPTIONS: Record<string, string> = {
    "lib/services/analysis/policy-analysis-orchestrator.service.ts#executePipelineAttempt: no token reservation before the call":
        "The deep step's extraction runs inside executeStepWithRetry, whose runSingleAttempt reserves the step's " +
        "tokens before every provider attempt and releases them in a finally. The durable cap (admitDeepExtraction) " +
        "does precede the call in this function.",
    "lib/services/analysis/policy-analysis-orchestrator.service.ts#composeBenefitDocuments: no durable cap before the call":
        "Flag-gated (PREVENTION_PERSONALIZATION_ENABLED, 0 in production) and only ever called from inside an " +
        "extraction that already passed its caps; bounded at 8 documents and reserves tokens per document.",
    "lib/services/analysis/independent-verification.ts#independentlyVerify: no durable cap before the call":
        "Env-gated (AGENT_INDEPENDENT_VERIFICATION, 0 in production) second reading, called only from inside an " +
        "admitted deep run whose analysis count is the agent plan's published cap; reserves 102,000 tokens itself.",
}

describe("source guard — every extraction is bounded by a reservation and a durable cap", () => {
    const files = ["app", "lib"].flatMap((root) => listSources(join(REPO_ROOT, root)))
    const findings = files.flatMap((file) => {
        const rel = relative(REPO_ROOT, file)
        return unboundedExtractions(readFileSync(file, "utf8")).map((f) => `${rel}#${f}`)
    })
    const callSites = files.flatMap((file) => {
        const rel = relative(REPO_ROOT, file)
        const code = blankNonCode(readFileSync(file, "utf8"))
        const fns = namedFunctions(code)
        return [...code.matchAll(EXTRACTION_CALL)].map((c) => `${rel}#${enclosingScope(fns, c.index!)?.name ?? "<module>"}`)
    })

    it("enumerates a real universe (the known extraction paths are found)", () => {
        for (const expected of [
            "app/api/policies/extract/route.ts#POST",
            "app/(protected)/agent/actions.ts#parsePolicyPdfWithGemini",
            "lib/services/analysis/policy-analysis-orchestrator.service.ts#extractBasicSummary",
            "lib/services/analysis/policy-analysis-orchestrator.service.ts#executePipelineAttempt",
        ]) {
            expect(callSites, expected).toContain(expected)
        }
    })

    it("names every extraction with no bound in front of it", () => {
        const unexplained = findings.filter((f) => !(f in EXEMPTIONS))
        expect(
            unexplained,
            "These functions call extractPolicyData without reserving the payer's tokens and/or without a durable " +
                "cap counted on audit rows (lib/ai-spend/caps.ts). Bound them, or add an exemption WITH a reason:\n" +
                unexplained.join("\n")
        ).toEqual([])
    })

    it("carries no stale exemptions", () => {
        const stale = Object.keys(EXEMPTIONS).filter((key) => !findings.includes(key))
        expect(stale, `Exemptions with no matching finding:\n${stale.join("\n")}`).toEqual([])
    })

    it("the matcher is proven against a committed probe", () => {
        const probe = readFileSync(join(REPO_ROOT, "tests/fixtures/guard-probes/extraction-spend-bounds.ts.txt"), "utf8")
        expect(unboundedExtractions(probe)).toEqual([
            "unboundedProbe: no token reservation before the call",
            "unboundedProbe: no durable cap before the call",
            "lateCapProbe: no durable cap before the call",
            "reservedOnlyProbe: no durable cap before the call",
        ])
    })
})
