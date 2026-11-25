/**
 * The extraction prompt is ordered for implicit caching (platform-costs audit
 * 2026-11-25, B11): static instructions, then the output contract (schema
 * block), then what varies by line or by admin (the line-of-business pack, the
 * operator guidance), then the document.
 *
 * Gemini's implicit cache serves a PREFIX that is byte-identical to a recent
 * request. The schema block (~20k characters) used to follow the pack and the
 * guidance, so it was shared only between calls with the same pack and the
 * same guidance. Inside the scoped schema (B5) the hinted family's sections
 * come last, so the prefix runs through every cross-branch array whatever the
 * line.
 */
import { describe, expect, it, vi, beforeEach } from "vitest"

const { generateObject } = vi.hoisted(() => ({ generateObject: vi.fn() }))
vi.mock("ai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("ai")>()
    return { ...actual, generateObject, generateText: vi.fn() }
})
vi.mock("@google/generative-ai", () => ({ GoogleGenerativeAI: class { constructor(_key: string) {} } }))
vi.mock("@ai-sdk/google", () => ({ createGoogleGenerativeAI: () => (model: string) => ({ model }) }))
vi.mock("@/lib/env", () => ({ env: { GEMINI_MODEL_EXTRACTION: "test-extraction-model" } }))
vi.mock("@/lib/logger", () => ({ logger: vi.fn() }))
vi.mock("@/lib/token-tracking", () => ({ trackTokenUsage: vi.fn(() => Promise.resolve()) }))

import { buildExtractionPrompt, OPERATOR_GUIDANCE_LABEL } from "@/lib/services/ai/prompts"
import { GeminiAIService } from "@/lib/services/ai/gemini-ai.service"
import { ACORD_CROSS_BRANCH_KEYS } from "@/lib/services/ai/acord-sections"
import { asValidatedForTests } from "../helpers/validated-document"

const LAYER1 = "You are an expert insurance document parser for Greek-market policies."
const CONTRACT = "OUTPUT CONTRACT PLACEHOLDER\nJSON SCHEMA:\n{}"
const GUIDANCE = "Prefer the Greek spelling of insurer names."
const PACK = "LINE-OF-BUSINESS GUIDANCE"

function commonPrefix(a: string, b: string): number {
    let i = 0
    while (i < a.length && i < b.length && a[i] === b[i]) i++
    return i
}

describe("buildExtractionPrompt — static first, variable last", () => {
    it("orders Layer 1, the output contract, the pack, then operator guidance", () => {
        const prompt = buildExtractionPrompt(GUIDANCE, "marine_cargo", CONTRACT)
        const at = [prompt.indexOf(LAYER1), prompt.indexOf(CONTRACT), prompt.indexOf(PACK), prompt.indexOf(OPERATOR_GUIDANCE_LABEL)]
        expect(at.every((i) => i >= 0)).toBe(true)
        expect([...at].sort((x, y) => x - y)).toEqual(at)
        expect(at[0]).toBe(0)
    })

    it("without a contract (schema-constrained providers) the prompt is what it was", () => {
        const withContract = buildExtractionPrompt(GUIDANCE, "marine_cargo", CONTRACT)
        expect(withContract.replace(`\n${CONTRACT}`, "")).toBe(buildExtractionPrompt(GUIDANCE, "marine_cargo"))
    })

    it("two calls that differ only in pack and guidance share everything up to the end of the contract", () => {
        const a = buildExtractionPrompt(GUIDANCE, "marine_cargo", CONTRACT)
        const b = buildExtractionPrompt(undefined, "motor", CONTRACT)
        expect(commonPrefix(a, b)).toBeGreaterThanOrEqual(a.indexOf(CONTRACT) + CONTRACT.length)
    })
})

describe("the Gemini extraction request, as sent", () => {
    beforeEach(() => {
        generateObject.mockReset()
        generateObject.mockResolvedValue({
            object: { insurerName: "Εθνική", policyNumber: "1", lineOfBusiness: "motor", startDate: "2026-01-01", endDate: "2027-01-01", premiumAmount: 1 },
            usage: { inputTokens: 1, outputTokens: 1 },
        })
    })

    const fileDoc = asValidatedForTests({ data: "QUJDRA==", mimeType: "application/pdf" })

    async function requestText(hint: string, guidance?: string): Promise<{ text: string; parts: Array<{ type: string; text?: string }> }> {
        generateObject.mockClear()
        await new GeminiAIService("k").extractPolicyData(fileDoc, { lineOfBusinessHint: hint, operatorGuidance: guidance })
        const parts = (generateObject.mock.calls[0][0] as { messages: Array<{ content: Array<{ type: string; text?: string }> }> }).messages[0].content
        return { text: parts[0].text ?? "", parts }
    }

    it("instructions → schema → pack → guidance in the text, and the file after it", async () => {
        const { text, parts } = await requestText("marine_cargo", GUIDANCE)
        const at = [text.indexOf(LAYER1), text.indexOf("JSON SCHEMA:"), text.indexOf(PACK), text.indexOf(OPERATOR_GUIDANCE_LABEL)]
        expect(at.every((i) => i >= 0)).toBe(true)
        expect([...at].sort((x, y) => x - y)).toEqual(at)
        expect(parts.map((p) => p.type)).toEqual(["text", "file"])
    })

    it("in the scoped schema every cross-branch section precedes the family's own", async () => {
        const { text } = await requestText("motor")
        const schema = text.slice(text.indexOf("JSON SCHEMA:"))
        const familyAt = schema.indexOf('"vehicle":')
        for (const key of ACORD_CROSS_BRANCH_KEYS) {
            const at = schema.indexOf(`"${key}":`)
            expect(at, key).toBeGreaterThan(-1)
            expect(at, key).toBeLessThan(familyAt)
        }
    })

    it("a motor call and a marine call with guidance share the prompt through every cross-branch section", async () => {
        const motor = (await requestText("motor")).text
        const marine = (await requestText("marine_cargo", GUIDANCE)).text
        const shared = commonPrefix(motor, marine)
        const lastShared = Math.max(...ACORD_CROSS_BRANCH_KEYS.map((key) => motor.indexOf(`"${key}":`)))
        expect(shared).toBeGreaterThan(lastShared)
        // …which is most of the request text.
        expect(shared / motor.length).toBeGreaterThan(0.75)
    })
})
