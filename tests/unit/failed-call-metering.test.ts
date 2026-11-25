/**
 * Failed provider responses are metered, outputs are capped, and the run loop
 * does not re-buy a schema failure (docs/audits/platform-costs-2026-11-25.md A4).
 *
 *   1. behaviour — a Gemini extraction whose response never becomes an object
 *      (the SDK's NoObjectGeneratedError carries the billed usage) writes a
 *      `policy_analysis_failed` usage row before the error propagates; a good
 *      response writes one `policy_analysis` row; every schema-bound call
 *      carries an output cap.
 *   2. the run ladder — SCHEMA_MISMATCH earns no second run attempt, and an
 *      execution that finds its run `running` (killed mid-attempt) starts at
 *      the NEXT attempt number.
 *   3. a source guard — every provider service under lib/services/ai that
 *      implements the schema-bound operations meters through call-metering and
 *      passes an output cap. Enumerated from the filesystem, proven against a
 *      committed probe.
 */
import { describe, it, expect, vi, beforeEach } from "vitest"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { asValidatedForTests } from "../helpers/validated-document"

vi.mock("ai", () => ({
    generateObject: vi.fn(),
    generateText: vi.fn(),
    zodSchema: () => ({ jsonSchema: { type: "object", mocked: true } }),
}))
vi.mock("@google/generative-ai", () => ({
    GoogleGenerativeAI: class GoogleGenerativeAI {
        constructor(_apiKey: string) {}
    },
}))
vi.mock("@ai-sdk/google", () => ({
    createGoogleGenerativeAI: () => (model: string) => ({ model }),
}))
vi.mock("@/lib/env", () => ({
    env: {
        GEMINI_MODEL_EXTRACTION: "test-extraction-model",
        GEMINI_MODEL_GAP_ANALYSIS: "test-gap-model",
        GEMINI_MODEL_CLARITY_ANALYSIS: "test-clarity-model",
        GEMINI_MODEL_QA: "test-qa-model",
    },
}))
vi.mock("@/lib/logger", () => ({ logger: vi.fn() }))
const trackTokenUsage = vi.fn(async (..._a: unknown[]) => {})
vi.mock("@/lib/token-tracking", () => ({ trackTokenUsage: (...a: unknown[]) => trackTokenUsage(...a) }))

import { generateObject } from "ai"
import { GeminiAIService } from "@/lib/services/ai/gemini-ai.service"
import { validateMetered } from "@/lib/services/ai/call-metering"
import {
    CLARITY_MAX_OUTPUT_TOKENS,
    EXTRACTION_MAX_OUTPUT_TOKENS,
    GAP_ANALYSIS_MAX_OUTPUT_TOKENS,
} from "@/lib/services/ai/output-caps"
import { firstRunAttempt, shouldRetryRunAttempt } from "@/lib/services/analysis/policy-analysis-orchestrator.service"

const doc = { data: "QUJDRA==", mimeType: "application/pdf" }
const metadata = {
    insurerName: "Test Insurer",
    policyNumber: "PN-123",
    lineOfBusiness: "motor",
    startDate: new Date("2026-01-01"),
    endDate: new Date("2027-01-01"),
    premiumAmount: 100,
    coverageSummary: "Test coverage",
}
const USAGE = { inputTokens: 30_000, outputTokens: 65_536 }

/** What the SDK throws when the model answered and the answer is not an object. */
function noObjectGenerated() {
    return Object.assign(new Error("No object generated: could not parse the response."), {
        name: "AI_NoObjectGeneratedError",
        usage: USAGE,
        finishReason: "length",
    })
}

beforeEach(() => {
    vi.clearAllMocks()
})

describe("a billed response that never became an object is metered", () => {
    it("extraction: writes a policy_analysis_failed row with the billed usage, then rethrows", async () => {
        vi.mocked(generateObject).mockRejectedValue(noObjectGenerated())
        const service = new GeminiAIService("test-api-key")

        await expect(
            service.extractPolicyData(asValidatedForTests(doc), { userId: "user-1", policyId: "pol-1" })
        ).rejects.toThrow(/No object generated/)

        // Not retried by the wrapper (not transient), so exactly one billed call.
        expect(generateObject).toHaveBeenCalledTimes(1)
        expect(trackTokenUsage).toHaveBeenCalledTimes(1)
        expect(trackTokenUsage.mock.calls[0]![0]).toMatchObject({
            userId: "user-1",
            policyId: "pol-1",
            operationType: "policy_analysis_failed",
            inputTokens: USAGE.inputTokens,
            outputTokens: USAGE.outputTokens,
        })
    })

    it("gap and clarity: the same, under their own operation", async () => {
        vi.mocked(generateObject).mockRejectedValue(noObjectGenerated())
        const service = new GeminiAIService("test-api-key")
        await expect(service.analyzeGaps(doc, metadata, [], { userId: "user-1" })).rejects.toThrow()
        await expect(service.analyzePolicyClarity(doc, metadata, [], { userId: "user-1" })).rejects.toThrow()
        expect(trackTokenUsage.mock.calls.map((c) => (c[0] as { operationType: string }).operationType)).toEqual([
            "gap_detection_failed",
            "policy_clarity_failed",
        ])
    })

    it("a response that validates is metered once, as ok", async () => {
        vi.mocked(generateObject).mockResolvedValue({
            object: { insurerName: "Insurer", policyNumber: "PN-1", lineOfBusiness: "motor", startDate: "2026-01-01", endDate: "2027-01-01", premiumAmount: 200, coverageSummary: "Summary" },
            usage: { inputTokens: 10, outputTokens: 5 },
        } as any)
        const service = new GeminiAIService("test-api-key")
        await service.extractPolicyData(asValidatedForTests(doc), { userId: "user-1" })
        expect(trackTokenUsage).toHaveBeenCalledTimes(1)
        expect(trackTokenUsage.mock.calls[0]![0]).toMatchObject({ operationType: "policy_analysis", inputTokens: 10, outputTokens: 5 })
    })

    it("validateMetered: a validation that throws records the usage as failed", async () => {
        const ctx = { userId: "user-1", operationType: "policy_analysis" as const, model: "m", provider: "gemini" as const }
        await expect(validateMetered(ctx, { inputTokens: 3, outputTokens: 4 }, () => { throw new Error("schema") })).rejects.toThrow("schema")
        expect(trackTokenUsage.mock.calls[0]![0]).toMatchObject({ operationType: "policy_analysis_failed", inputTokens: 3, outputTokens: 4 })
    })

    it("every schema-bound Gemini call carries its output cap", async () => {
        vi.mocked(generateObject)
            .mockResolvedValueOnce({ object: { insurerName: "I", policyNumber: "P" }, usage: {} } as any)
            .mockResolvedValueOnce({ object: { verifiedMetadata: {}, gapResults: [] }, usage: {} } as any)
            .mockResolvedValueOnce({ object: { plainLanguageSummary: "x", coverageSnapshot: {} }, usage: {} } as any)
        const service = new GeminiAIService("test-api-key")
        await service.extractPolicyData(asValidatedForTests(doc))
        await service.analyzeGaps(doc, metadata, [])
        await service.analyzePolicyClarity(doc, metadata, [])
        const caps = vi.mocked(generateObject).mock.calls.map((c) => (c[0] as { maxOutputTokens?: number }).maxOutputTokens)
        expect(caps).toEqual([EXTRACTION_MAX_OUTPUT_TOKENS, GAP_ANALYSIS_MAX_OUTPUT_TOKENS, CLARITY_MAX_OUTPUT_TOKENS])
    })
})

describe("the run ladder does not re-buy a failure", () => {
    const err = (over: Partial<{ hardFailure: boolean; retryable: boolean; code: string; failureClass: any }>) => ({
        hardFailure: false,
        retryable: true,
        code: "TRANSIENT_FAILURE",
        failureClass: "transient" as const,
        ...over,
    })

    it("SCHEMA_MISMATCH earns no second run attempt — by class or by code", () => {
        expect(shouldRetryRunAttempt(err({ code: "SCHEMA_MISMATCH", failureClass: "schema" }), 1)).toBe(false)
        expect(shouldRetryRunAttempt(err({ code: "SCHEMA_MISMATCH", failureClass: undefined }), 1)).toBe(false)
    })

    it("a transient failure still retries until the ladder's top", () => {
        expect(shouldRetryRunAttempt(err({}), 1)).toBe(true)
        expect(shouldRetryRunAttempt(err({}), 5)).toBe(false)
        expect(shouldRetryRunAttempt(err({ hardFailure: true }), 1)).toBe(false)
        expect(shouldRetryRunAttempt(err({ retryable: false }), 1)).toBe(false)
    })

    it("a run found `running` was killed mid-attempt: the next execution starts at the next number", () => {
        expect(firstRunAttempt({ status: "queued", runAttempt: 1 })).toBe(1)
        expect(firstRunAttempt({ status: "running", runAttempt: 1 })).toBe(2)
        expect(firstRunAttempt({ status: "running", runAttempt: 5 })).toBe(6)
    })

    it("executeRun is wired to both (source)", () => {
        const src = readFileSync(join(process.cwd(), "lib/services/analysis/policy-analysis-orchestrator.service.ts"), "utf8")
        const start = src.indexOf("    async executeRun(")
        const body = src.slice(start, src.indexOf("    private async executePipelineAttempt(", start))
        expect(body).toMatch(/firstRunAttempt\(existing\)/)
        expect(body).toMatch(/shouldRetryRunAttempt\(orchestrationError, runAttempt\)/)
        expect(body).not.toMatch(/runAttempt = existing\.runAttempt;/)
    })
})

// ── 3. Source guard ─────────────────────────────────────────────────────

const METERED_METHODS = ["extractPolicyData", "analyzeGaps", "analyzePolicyClarity"] as const

/** Blank comments and string/template contents so braces in them cannot mislead the walker. */
function blank(src: string): string {
    const out = src.split("")
    const n = src.length
    const clear = (a: number, b: number) => { for (let k = a; k < b && k < n; k++) if (out[k] !== "\n") out[k] = " " }
    let i = 0
    while (i < n) {
        const c = src[i], d = src[i + 1]
        if (c === "/" && d === "/") { const e = src.indexOf("\n", i); const end = e === -1 ? n : e; clear(i, end); i = end; continue }
        if (c === "/" && d === "*") { const e = src.indexOf("*/", i + 2); const end = e === -1 ? n : e + 2; clear(i, end); i = end; continue }
        if (c === "'" || c === '"' || c === "`") {
            let j = i + 1
            while (j < n && src[j] !== c) { if (src[j] === "\\") j++; j++ }
            clear(i + 1, j)
            i = j + 1
            continue
        }
        i++
    }
    return out.join("")
}

function methodBody(code: string, name: string): string | null {
    const m = new RegExp(`\\basync\\s+${name}\\s*\\(`).exec(code)
    if (!m) return null
    let depth = 0
    let i = m.index + m[0].length - 1
    for (; i < code.length; i++) {
        if (code[i] === "(") depth++
        else if (code[i] === ")" && --depth === 0) break
    }
    const open = code.indexOf("{", i)
    depth = 0
    for (let j = open; j < code.length; j++) {
        if (code[j] === "{") depth++
        else if (code[j] === "}" && --depth === 0) return code.slice(open, j + 1)
    }
    return null
}

export function unmeteredSchemaCalls(source: string, label: string): string[] {
    const code = blank(source)
    const findings: string[] = []
    for (const method of METERED_METHODS) {
        const body = methodBody(code, method)
        if (!body) continue
        if (!/\bwithFailureMetering\s*\(/.test(body)) findings.push(`${label}#${method}: provider attempt not wrapped in withFailureMetering`)
        if (!/\bvalidateMetered\s*\(/.test(body)) findings.push(`${label}#${method}: response not metered through validateMetered`)
        if (/\btrackTokenUsage\s*\(/.test(body)) findings.push(`${label}#${method}: meters directly (after validation) instead of through call-metering`)
        if (!/\bmaxOutputTokens\s*:/.test(body)) findings.push(`${label}#${method}: no output cap`)
    }
    return findings
}

describe("source guard — every provider meters failed schema-bound responses and caps their output", () => {
    const dir = join(process.cwd(), "lib/services/ai")
    const providers = readdirSync(dir)
        .filter((f) => /\.service\.ts$/.test(f) && f !== "mock-ai.service.ts")
        .filter((f) => /\basync\s+extractPolicyData\s*\(/.test(readFileSync(join(dir, f), "utf8")))

    it("enumerates a real universe", () => {
        expect(providers).toEqual(expect.arrayContaining(["gemini-ai.service.ts", "anthropic-ai.service.ts", "openai-ai.service.ts"]))
    })

    it("no provider leaves a billed response unmetered or uncapped", () => {
        const findings = providers.flatMap((f) => unmeteredSchemaCalls(readFileSync(join(dir, f), "utf8"), f))
        expect(findings, findings.join("\n")).toEqual([])
    })

    it("the matcher is proven against a committed probe", () => {
        const probe = readFileSync(join(process.cwd(), "tests/fixtures/guard-probes/failed-call-metering-unmetered.ts.txt"), "utf8")
        expect(unmeteredSchemaCalls(probe, "probe")).toEqual([
            "probe#extractPolicyData: provider attempt not wrapped in withFailureMetering",
            "probe#extractPolicyData: response not metered through validateMetered",
            "probe#extractPolicyData: meters directly (after validation) instead of through call-metering",
            "probe#extractPolicyData: no output cap",
            "probe#analyzeGaps: no output cap",
            "probe#analyzePolicyClarity: provider attempt not wrapped in withFailureMetering",
        ])
    })
})
