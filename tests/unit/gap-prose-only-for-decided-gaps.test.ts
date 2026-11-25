/**
 * The model is asked to word only the gaps the rules decided (platform-costs
 * audit 2026-11-25, B3).
 *
 * The gap step used to ask for an explanation and a suggestion for EVERY active
 * definition of the branch, and `decideGapsForPolicy` ran afterwards, in
 * persistence. Every reader of `resultJson.gapResults` looks prose up by a
 * DECIDED slug, so the prose for everything else was bought and never read.
 *
 * Three layers here:
 *   1. the selection itself (`gapProseRequest`), as the pure function it is;
 *   2. an OUTCOME test: the real rule engine (definitions from the authored
 *      catalogue, the DB mocked) reads acordData built by the same composer
 *      persistence uses, and what reaches the mock provider is exactly what
 *      fired — nothing when nothing fired;
 *   3. a source guard that enumerates every `.analyzeGaps(` call under app/,
 *      components/, lib/, scripts/ and evals/ from disk and fails on one whose
 *      definitions argument is not the rule-decided set. Proven red/green on
 *      committed probes.
 */
import { describe, expect, it, vi, beforeEach } from "vitest"
import { readFileSync, readdirSync, statSync } from "node:fs"
import path from "node:path"

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }))
vi.mock("@/lib/db", () => ({ db: { gapDefinition: { findMany } } }))

import { AUTHORED_GAP_DEFINITIONS } from "@/lib/gaps/authored-catalogue"
import { decideGapsForPolicy } from "@/lib/gap-detection"
import { gapProseRequest } from "@/lib/gaps/gap-prose-request"
import { composeAnalysisAcord } from "@/lib/services/analysis/analysis-acord"
import { MockAIService } from "@/lib/services/ai/mock-ai.service"
import type { AIPolicyExtractionResponse, GapDefinitionForAI, PolicyMetadata } from "@/lib/services/ai/ai-service.interface"

const def = (slug: string): GapDefinitionForAI => ({ slug, name: slug, description: null, checkCriteria: `${slug} criteria` })

describe("gapProseRequest — the selection", () => {
    const candidates = [def("a"), def("b"), def("c")]

    it("keeps only decided slugs, in candidate order", () => {
        expect(gapProseRequest(candidates, [{ slug: "c" }, { slug: "a" }]).map((d) => d.slug)).toEqual(["a", "c"])
    })

    it("returns nothing when nothing fired — the caller makes no call", () => {
        expect(gapProseRequest(candidates, [])).toEqual([])
    })

    it("never adds a slug the candidates do not hold", () => {
        expect(gapProseRequest(candidates, [{ slug: "invented" }])).toEqual([])
    })

    it("words each definition once", () => {
        expect(gapProseRequest([def("a"), def("a")], [{ slug: "a" }]).map((d) => d.slug)).toEqual(["a"])
    })

    it("when the rules could not run (null), keeps every candidate rather than lose the words", () => {
        expect(gapProseRequest(candidates, null).map((d) => d.slug)).toEqual(["a", "b", "c"])
    })
})

// ── 2. Outcome: real rules, the persistence composer, the mock provider ─────

const MOTOR = AUTHORED_GAP_DEFINITIONS.filter((d) => d.lineOfBusiness === "motor" && d.isActive).map((d, i) => ({
    ...d,
    id: `def-${i}`,
}))
const MOTOR_CANDIDATES: GapDefinitionForAI[] = MOTOR.map((d) => ({
    slug: d.slug,
    name: d.name,
    description: d.description,
    checkCriteria: d.description,
}))

const policy = {
    id: "p1",
    lineOfBusiness: "motor",
    insurerName: "Εθνική",
    policyNumber: "M-1",
    coverageSummary: null,
    startDate: new Date("2026-01-01T00:00:00Z"),
    endDate: new Date("2027-01-01T00:00:00Z"),
    acordData: null,
} as any

const metadata: PolicyMetadata = {
    insurerName: "Εθνική",
    policyNumber: "M-1",
    lineOfBusiness: "motor",
    startDate: new Date("2026-01-01T00:00:00Z"),
    endDate: new Date("2027-01-01T00:00:00Z"),
    premiumAmount: 300,
    coverageSummary: "Αστική ευθύνη",
}

function extractionWith(vehicle: Record<string, unknown>): AIPolicyExtractionResponse {
    return {
        insurerName: "Εθνική",
        policyNumber: "M-1",
        lineOfBusiness: "motor",
        startDate: "2026-01-01",
        endDate: "2027-01-01",
        premiumAmount: 300,
        coverageSummary: "Αστική ευθύνη",
        acordData: { vehicle },
    }
}

const NO_CLARITY = { acordData: undefined, coverageSnapshot: { covered: [], notCovered: [], limits: [], deductibles: [], exclusions: [] } }

async function proseRequestFor(extraction: AIPolicyExtractionResponse) {
    const acord = composeAnalysisAcord({ existingAcord: null, extraction, clarity: NO_CLARITY, metadata, provider: "mock" }).acordData
    const decided = await decideGapsForPolicy(policy, acord)
    return { decided, request: gapProseRequest(MOTOR_CANDIDATES, decided) }
}

describe("outcome — what reaches the model is what the rules decided", () => {
    beforeEach(() => {
        findMany.mockReset()
        findMany.mockResolvedValue(MOTOR)
    })

    it("the motor catalogue gives the test something to choose from", () => {
        expect(MOTOR_CANDIDATES.length).toBeGreaterThanOrEqual(4)
        expect(MOTOR_CANDIDATES.map((d) => d.slug)).toContain("no_glass_breakage_cover")
    })

    it("one rule fired → one definition requested, and the provider words only that one", async () => {
        const { decided, request } = await proseRequestFor(
            extractionWith({ ownVehicleDamage: true, glassBreakage: false, hasRoadsideAssistance: true, accidentDeclarationPhone: "2101234567" })
        )
        expect(decided.map((d) => d.slug)).toEqual(["no_glass_breakage_cover"])
        expect(request.map((d) => d.slug)).toEqual(["no_glass_breakage_cover"])

        const prose = await new MockAIService({ delay: 1 }).analyzeGaps(null, metadata, request, {})
        expect(prose.gapResults.map((g) => g.slug)).toEqual(["no_glass_breakage_cover"])
        // The response is prose and usage — nothing a reader could mistake for findings or data.
        expect(Object.keys(prose).sort()).toEqual(["gapResults", "usage"])
    })

    it("nothing fired → nothing requested (the orchestrator skips the call)", async () => {
        const { decided, request } = await proseRequestFor(
            extractionWith({ ownVehicleDamage: true, glassBreakage: true, hasRoadsideAssistance: true, accidentDeclarationPhone: "2101234567" })
        )
        expect(decided).toEqual([])
        expect(request).toEqual([])
    })

    it("silence is not «nothing fired»: a `missing` rule fires on an unrecorded phone and is worded", async () => {
        const { request } = await proseRequestFor(extractionWith({ ownVehicleDamage: true, glassBreakage: true, hasRoadsideAssistance: true }))
        expect(request.map((d) => d.slug)).toEqual(["missing_accident_declaration_phone"])
    })
})

describe("the orchestrator decides before it asks, through the persistence composer", () => {
    const src = stripComments(readFileSync("lib/services/analysis/policy-analysis-orchestrator.service.ts", "utf-8"))

    it("both decisions read acordData built by composeAnalysisAcord", () => {
        const decisions = [...src.matchAll(/decideGapsForPolicy\(/g)].length
        expect(decisions).toBe(2)
        expect([...src.matchAll(/composeAnalysisAcord\(\{/g)].length).toBe(2)
    })

    it("the pre-prose decision comes before the prose call, and an empty request skips it", () => {
        const decideAt = src.indexOf("decidedBeforeProse = await decideGapsForPolicy(")
        const skipAt = src.indexOf("if (proseDefinitions.length === 0)")
        const callAt = src.indexOf("service.analyzeGaps(")
        expect(decideAt).toBeGreaterThan(-1)
        expect(skipAt).toBeGreaterThan(decideAt)
        expect(callAt).toBeGreaterThan(skipAt)
    })
})

// ── 3. Source guard: every analyzeGaps( call gets the decided set ───────────

const ROOT = process.cwd()

/** Comments blanked (length kept), so a mention in a comment never counts. */
function stripComments(src: string): string {
    return src
        .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
        .replace(/(^|[^:"'`\\])\/\/.*$/gm, (m, lead: string) => lead + " ".repeat(m.length - lead.length))
}

/** The top-level arguments of the call whose `(` ends at `open`. */
function callArguments(code: string, open: number): string[] {
    const args: string[] = []
    let depth = 0
    let current = ""
    let quote: string | null = null
    for (let i = open; i < code.length; i++) {
        const c = code[i]
        if (quote) {
            current += c
            if (c === "\\") {
                current += code[++i] ?? ""
            } else if (c === quote) {
                quote = null
            }
            continue
        }
        if (c === '"' || c === "'" || c === "`") {
            quote = c
            current += c
            continue
        }
        if (c === "(" || c === "[" || c === "{") depth++
        if (c === ")" || c === "]" || c === "}") {
            if (depth === 0) {
                args.push(current)
                return args
            }
            depth--
        }
        if (c === "," && depth === 0) {
            args.push(current)
            current = ""
            continue
        }
        current += c
    }
    return args
}

/** Every analyzeGaps( call whose definitions are not the rule-decided set. */
export function unfilteredGapProseCalls(source: string, file: string): string[] {
    const code = stripComments(source)
    const findings: string[] = []
    for (const m of code.matchAll(/\.analyzeGaps\s*\(/g)) {
        const open = m.index! + m[0].length
        const definitions = (callArguments(code, open)[2] ?? "").trim()
        if (/^gapProseRequest\s*\(/.test(definitions)) continue
        if (/^[A-Za-z_$][\w$]*$/.test(definitions)) {
            // The LAST assignment before the call is what the model receives.
            const before = code.slice(0, m.index)
            const assignments = [...before.matchAll(new RegExp(`(?<![\\w$.])${definitions.replace(/\$/g, "\\$")}\\s*=(?!=)\\s*`, "g"))]
            const last = assignments.at(-1)
            if (last && /^gapProseRequest\s*\(/.test(before.slice(last.index! + last[0].length))) continue
        }
        findings.push(`${file}: analyzeGaps( is passed \`${definitions || "nothing"}\`, not the rule-decided set from gapProseRequest(`)
    }
    return findings
}

function walk(dir: string, out: string[] = []): string[] {
    for (const entry of readdirSync(dir)) {
        if (entry === "node_modules" || entry === ".next" || entry.startsWith(".")) continue
        const full = path.join(dir, entry)
        if (statSync(full).isDirectory()) walk(full, out)
        else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.tsx?$/.test(entry)) out.push(full)
    }
    return out
}

const UNIVERSE = ["app", "components", "lib", "scripts", "evals"]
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

/** Callers allowed to send their own list, each with the reason. */
const EXEMPT: Record<string, string> = {
    // The retired gap eval (evals/scorers/gap-scorer.ts says so): it calls a
    // provider directly with its own fixture definitions, is never reached by
    // the product, and runs only by hand with a real key.
    "evals/run.ts": "retired eval harness; fixture definitions; never reached by the product",
}

describe("source guard — no model is asked to word a gap the rules did not decide", () => {
    const callers = UNIVERSE.filter((f) => /\.analyzeGaps\s*\(/.test(stripComments(readFileSync(path.join(ROOT, f), "utf8"))))

    it("enumerates a real universe that contains the orchestrator's call", () => {
        expect(UNIVERSE.length).toBeGreaterThan(400)
        expect(callers).toContain("lib/services/analysis/policy-analysis-orchestrator.service.ts")
    })

    it("every caller passes the rule-decided set", () => {
        const findings = callers
            .filter((f) => !(f in EXEMPT))
            .flatMap((f) => unfilteredGapProseCalls(readFileSync(path.join(ROOT, f), "utf8"), f))
        expect(findings, findings.join("\n")).toEqual([])
    })

    it("carries no stale exemption", () => {
        for (const file of Object.keys(EXEMPT)) expect(callers, `${file} no longer calls analyzeGaps(`).toContain(file)
    })

    it("is proven red and green on committed probes", () => {
        const probe = (name: string) => readFileSync(path.join(ROOT, "tests/fixtures/guard-probes", name), "utf8")
        expect(unfilteredGapProseCalls(probe("gap-prose-unfiltered.ts.txt"), "unfiltered")).toEqual([
            "unfiltered: analyzeGaps( is passed `gapDefinitions`, not the rule-decided set from gapProseRequest(",
        ])
        expect(unfilteredGapProseCalls(probe("gap-prose-assigned-after.ts.txt"), "after")).toEqual([
            "after: analyzeGaps( is passed `proseDefinitions`, not the rule-decided set from gapProseRequest(",
        ])
        expect(unfilteredGapProseCalls(probe("gap-prose-filtered.ts.txt"), "filtered")).toEqual([])
    })
})
