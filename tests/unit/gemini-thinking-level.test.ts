/**
 * Gemini 3 thinking level is an env knob per step, and model-specific by default
 * (platform-costs audit 2026-11-25, B4).
 *
 * Only Gemini 3 Flash extraction defaults to low reasoning. Set, each step sends its own level and only its own, as
 * `providerOptions.google.thinkingConfig.thinkingLevel`. A value that is not a
 * level is ignored rather than failing an analysis. Non-Gemini providers never
 * receive it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { generateObject } = vi.hoisted(() => ({ generateObject: vi.fn() }))
vi.mock("ai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("ai")>()
    return { ...actual, generateObject, generateText: vi.fn() }
})
vi.mock("@google/generative-ai", () => ({ GoogleGenerativeAI: class { constructor(_key: string) {} } }))
vi.mock("@ai-sdk/google", () => ({ createGoogleGenerativeAI: () => (model: string) => ({ model }) }))
vi.mock("@/lib/env", () => ({
    env: {
        GEMINI_API_KEY: "test-key",
        GEMINI_MODEL_EXTRACTION: "m-extraction",
        GEMINI_MODEL_GAP_ANALYSIS: "m-gap",
        GEMINI_MODEL_CLARITY_ANALYSIS: "m-clarity",
        GEMINI_MODEL_TRANSLATION: "m-translation",
    },
}))
vi.mock("@/lib/logger", () => ({ logger: vi.fn() }))
vi.mock("@/lib/token-tracking", () => ({ trackTokenUsage: vi.fn(() => Promise.resolve()) }))
vi.mock("@/lib/services/ai/runtime-config", () => ({ getAiRuntimeOverrides: vi.fn(async () => ({})) }))
vi.mock("@/lib/db", () => ({
    db: { translationCache: { findMany: vi.fn(async () => []), createMany: vi.fn(async () => ({ count: 0 })), findUnique: vi.fn(async () => null), upsert: vi.fn() } },
}))

import { GEMINI_THINKING_ENV, geminiThinkingLevel, geminiThinkingOptions } from "@/lib/services/ai/thinking-level"
import { GeminiAIService } from "@/lib/services/ai/gemini-ai.service"
import { batchTranslateToEnglish } from "@/lib/services/translation/batch-translator"
import { runDocumentClassification } from "@/lib/services/ai/document-classification"
import { asValidatedForTests } from "../helpers/validated-document"
import type { PolicyMetadata } from "@/lib/services/ai/ai-service.interface"

afterEach(() => vi.unstubAllEnvs())

function clearLevels() {
    for (const name of Object.values(GEMINI_THINKING_ENV)) vi.stubEnv(name, "")
}

describe("the knob", () => {
    beforeEach(clearLevels)

    it("unset or blank: no level, and nothing to spread", () => {
        expect(geminiThinkingLevel("extraction")).toBeNull()
        expect(geminiThinkingOptions("extraction")).toEqual({})
        vi.stubEnv("GEMINI_THINKING_LEVEL_EXTRACTION", "   ")
        expect(geminiThinkingOptions("extraction")).toEqual({})
    })

    it("a level: normalised, and shaped as the Google provider option", () => {
        vi.stubEnv("GEMINI_THINKING_LEVEL_TRANSLATION", " Minimal ")
        expect(geminiThinkingOptions("translation")).toEqual({ providerOptions: { google: { thinkingConfig: { thinkingLevel: "minimal" } } } })
    })

    it("not a level: ignored, never sent", () => {
        vi.stubEnv("GEMINI_THINKING_LEVEL_GAP", "turbo")
        expect(geminiThinkingLevel("gap")).toBeNull()
        expect(geminiThinkingOptions("gap")).toEqual({})
    })

    it("names one variable per step", () => {
        expect(Object.values(GEMINI_THINKING_ENV).sort()).toEqual([
            "GEMINI_THINKING_LEVEL_CLARITY",
            "GEMINI_THINKING_LEVEL_CLASSIFICATION",
            "GEMINI_THINKING_LEVEL_EXTRACTION",
            "GEMINI_THINKING_LEVEL_GAP",
            "GEMINI_THINKING_LEVEL_TRANSLATION",
        ])
    })
})

const metadata: PolicyMetadata = {
    insurerName: "Εθνική",
    policyNumber: "M-1",
    lineOfBusiness: "motor",
    startDate: new Date("2026-01-01T00:00:00Z"),
    endDate: new Date("2027-01-01T00:00:00Z"),
    premiumAmount: 300,
    coverageSummary: "Αστική ευθύνη",
}
const checklist = [{ key: "k", title: { en: "t", el: "τ" }, description: { en: "d", el: "δ" }, checks: ["c"] }]
const doc = asValidatedForTests({ data: "QUJDRA==", mimeType: "application/pdf" })

async function runAnalysisCalls(modelOverride?: string) {
    generateObject.mockReset()
    generateObject
        .mockResolvedValueOnce({ object: { insurerName: "Εθνική", policyNumber: "1", lineOfBusiness: "motor", startDate: "2026-01-01", endDate: "2027-01-01", premiumAmount: 1 }, usage: {} })
        .mockResolvedValueOnce({ object: { gapResults: [] }, usage: {} })
        .mockResolvedValueOnce({ object: { plainLanguageSummary: "Σύνοψη" }, usage: {} })
    const service = new GeminiAIService("k")
    await service.extractPolicyData(doc, { modelOverride })
    await service.analyzeGaps(null, metadata, [{ slug: "s", name: "n", description: null, checkCriteria: "c" }], {})
    await service.analyzePolicyClarity(null, metadata, checklist, {})
    return generateObject.mock.calls.map((call) => call[0] as Record<string, any>)
}

describe("Gemini extraction, gap and clarity calls", () => {
    beforeEach(clearLevels)

    it("limits Flash extraction reasoning without changing other steps or overriding configuration", async () => {
        const [extract, gap, clarity] = await runAnalysisCalls("gemini-3-flash-preview")
        expect(extract.providerOptions.google.thinkingConfig.thinkingLevel).toBe("low")
        expect(gap.providerOptions).toBeUndefined()
        expect(clarity.providerOptions).toBeUndefined()
        vi.stubEnv("GEMINI_THINKING_LEVEL_EXTRACTION", "medium")
        const [custom] = await runAnalysisCalls("gemini-3-flash-preview")
        expect(custom.providerOptions.google.thinkingConfig.thinkingLevel).toBe("medium")
    })

    it("other models receive no thinking configuration by default", async () => {
        const calls = await runAnalysisCalls()
        expect(calls).toHaveLength(3)
        for (const call of calls) expect("providerOptions" in call).toBe(false)
    })

    it("each step sends its own level and only its own", async () => {
        vi.stubEnv("GEMINI_THINKING_LEVEL_EXTRACTION", "low")
        vi.stubEnv("GEMINI_THINKING_LEVEL_CLARITY", "medium")
        const [extraction, gap, clarity] = await runAnalysisCalls()
        expect(extraction.providerOptions).toEqual({ google: { thinkingConfig: { thinkingLevel: "low" } } })
        expect("providerOptions" in gap).toBe(false)
        expect(clarity.providerOptions).toEqual({ google: { thinkingConfig: { thinkingLevel: "medium" } } })
    })
})

describe("translation and classification", () => {
    beforeEach(() => {
        clearLevels()
        generateObject.mockReset()
    })

    it("translation: off by default, its own level when set", async () => {
        generateObject.mockResolvedValue({ object: { translations: ["Policy"] }, usage: {} })
        await batchTranslateToEnglish(["Ασφαλιστήριο αυτοκινήτου τύπου Α"])
        expect("providerOptions" in (generateObject.mock.calls[0][0] as object)).toBe(false)

        vi.stubEnv("GEMINI_THINKING_LEVEL_TRANSLATION", "minimal")
        await batchTranslateToEnglish(["Ασφαλιστήριο κατοικίας τύπου Β"])
        expect((generateObject.mock.calls[1][0] as any).providerOptions).toEqual({ google: { thinkingConfig: { thinkingLevel: "minimal" } } })
    })

    it("classification: Gemini only — another provider never receives a Google option", async () => {
        vi.stubEnv("GEMINI_THINKING_LEVEL_CLASSIFICATION", "minimal")
        generateObject.mockResolvedValue({
            object: { documentType: "insurance_policy", isInsuranceDocument: true, insuranceConfidence: 0.9, detectedBranch: "motor", branchConfidence: 0.9, readable: true, signals: [] },
            usage: {},
        })
        const input = { kind: "text" as const, text: "Ασφαλιστήριο", declaredBranch: null }
        await runDocumentClassification({ model: {} as any, modelName: "g", provider: "gemini", input })
        await runDocumentClassification({ model: {} as any, modelName: "o", provider: "openai", input })
        expect((generateObject.mock.calls[0][0] as any).providerOptions).toEqual({ google: { thinkingConfig: { thinkingLevel: "minimal" } } })
        expect("providerOptions" in (generateObject.mock.calls[1][0] as object)).toBe(false)
    })
})
