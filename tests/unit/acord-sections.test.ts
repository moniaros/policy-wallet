/**
 * Each call carries the part of the ACORD shape it needs (platform-costs audit
 * 2026-11-25, B5).
 *
 *   • Extraction with a line-of-business hint is SHOWN the hinted family's
 *     sections and the shared arrays; it is VALIDATED against the full schema.
 *   • Clarity is asked for the two arrays persistence takes from it, and
 *     persistence takes only those two — so a clarity answer can no longer
 *     replace a section the gap rules read.
 *   • Gap and clarity context is the detected line's sections and the shared
 *     arrays: no other line, no enrichment envelope, no policyholder PII.
 *
 * Two enumerating guards keep the section map honest: every top-level key of
 * AcordDataSchema is classified (a new section cannot fall out of every scoped
 * schema unnoticed), and every authored gap rule reads only sections its own
 * branch's scoped schema contains. Both are proven red on committed probes.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"
import { readFileSync } from "node:fs"
import path from "node:path"

const { generateObject, findMany, updateMany } = vi.hoisted(() => ({
    generateObject: vi.fn(),
    findMany: vi.fn(),
    updateMany: vi.fn(),
}))

vi.mock("ai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("ai")>()
    return { ...actual, generateObject, generateText: vi.fn() }
})
vi.mock("@google/generative-ai", () => ({ GoogleGenerativeAI: class { constructor(_key: string) {} } }))
vi.mock("@ai-sdk/google", () => ({ createGoogleGenerativeAI: () => (model: string) => ({ model }) }))
vi.mock("@/lib/env", () => ({
    env: {
        GEMINI_MODEL_EXTRACTION: "test-extraction-model",
        GEMINI_MODEL_GAP_ANALYSIS: "test-gap-model",
        GEMINI_MODEL_CLARITY_ANALYSIS: "test-clarity-model",
        GEMINI_MODEL_QA: "test-qa-model",
    },
}))
vi.mock("@/lib/logger", () => ({ logger: vi.fn() }))
vi.mock("@/lib/token-tracking", () => ({ trackTokenUsage: vi.fn(() => Promise.resolve()) }))
vi.mock("@/lib/db", () => ({ db: { gapDefinition: { findMany }, policyDocument: { updateMany } } }))

import { AcordDataSchema } from "@/lib/schemas/acord-data"
import { WRITE_BRANCH_IDS } from "@/lib/insurance/taxonomy"
import { BRANCH_FAMILIES } from "@/lib/ingestion/types"
import { AUTHORED_GAP_DEFINITIONS } from "@/lib/gaps/authored-catalogue"
import { decideGapsForPolicy } from "@/lib/gap-detection"
import {
    ACORD_BRANCH_SECTIONS,
    ACORD_CROSS_BRANCH_KEYS,
    ACORD_META_KEYS,
    CLARITY_ACORD_KEYS,
    ClarityAcordDataSchema,
    acordContextFor,
    acordFamilyOf,
    clarityAcordContribution,
    extractionCoversItsScope,
    scopedAcordDataSchema,
} from "@/lib/services/ai/acord-sections"
import { schemaPromptBlock } from "@/lib/services/ai/json-mode-schema"
import { buildExtractionSchema } from "@/lib/services/ai/extraction-schema"
import { buildClarityPrompt, buildGapAnalysisPrompt, buildQaPrompt } from "@/lib/services/ai/prompts"
import { GeminiAIService } from "@/lib/services/ai/gemini-ai.service"
import { composeAnalysisAcord } from "@/lib/services/analysis/analysis-acord"
import { setCachedExtraction, SCOPE_MISMATCH_VERSION_SUFFIX } from "@/lib/services/analysis/extraction-cache"
import { asValidatedForTests } from "../helpers/validated-document"
import type { AIPolicyExtractionResponse, PolicyMetadata } from "@/lib/services/ai/ai-service.interface"

const probe = (name: string) => readFileSync(path.join(process.cwd(), "tests/fixtures/guard-probes", name), "utf8")

// ── Guard 1: every ACORD key is classified exactly once ─────────────────────

const CLASSIFIED: string[] = [
    ...ACORD_META_KEYS,
    ...ACORD_CROSS_BRANCH_KEYS,
    ...BRANCH_FAMILIES.flatMap((family) => [...ACORD_BRANCH_SECTIONS[family]]),
]

/** Keys no class names, and keys two classes name. */
export function classificationFindings(keys: readonly string[]): string[] {
    const findings: string[] = []
    for (const key of keys) {
        const homes = CLASSIFIED.filter((k) => k === key).length
        if (homes === 0) findings.push(`${key}: not classified (meta, cross-branch, or a family's section)`)
        if (homes > 1) findings.push(`${key}: classified ${homes} times`)
    }
    return findings
}

describe("guard — every top-level ACORD key is classified", () => {
    const keys = Object.keys(AcordDataSchema.shape)

    it("enumerates the real schema", () => {
        expect(keys.length).toBeGreaterThan(25)
        expect(keys).toContain("vehicle")
        expect(keys).toContain("finePrintClauses")
    })

    it("classifies each key exactly once, and names no key the schema lacks", () => {
        expect(classificationFindings(keys)).toEqual([])
        expect(CLASSIFIED.filter((k) => !keys.includes(k))).toEqual([])
    })

    it("is proven red on a probe with an unclassified section", () => {
        expect(classificationFindings(JSON.parse(probe("acord-keys-unclassified.json.txt")))).toEqual([
            "yachtCharter: not classified (meta, cross-branch, or a family's section)",
        ])
    })
})

// ── Guard 2: every authored rule reads inside its branch's scope ────────────

type RuleSource = { slug: string; lineOfBusiness: string; detectionLogic: unknown }

/** Rule fields whose top-level section the branch's SCOPED schema does not contain. */
export function rulesOutsideScope(definitions: readonly RuleSource[]): string[] {
    const findings: string[] = []
    for (const def of definitions) {
        const shape = (scopedAcordDataSchema(def.lineOfBusiness) as { shape: Record<string, unknown> }).shape
        const logic = def.detectionLogic as { rules?: unknown[] } | null
        const rules = Array.isArray(logic?.rules) ? logic!.rules : [logic]
        for (const rule of rules as Array<Record<string, unknown> | null>) {
            if (!rule || typeof rule !== "object") continue
            const fields = [
                ...(Array.isArray(rule.fields) ? (rule.fields as string[]) : []),
                ...(typeof rule.field === "string" ? [rule.field] : []),
                ...(typeof rule.referenceField === "string" ? [rule.referenceField] : []),
            ]
            for (const field of fields) {
                const section = field.split(".")[0]
                if (!(section in shape)) findings.push(`${def.slug} (${def.lineOfBusiness}) reads ${field}, outside its scoped schema`)
            }
        }
    }
    return findings
}

describe("guard — every authored gap rule reads a section its branch's extraction is shown", () => {
    it("enumerates the authored catalogue", () => {
        expect(AUTHORED_GAP_DEFINITIONS.length).toBeGreaterThan(30)
    })

    it("no rule, active or parked, reads outside its branch's scope", () => {
        const findings = rulesOutsideScope(AUTHORED_GAP_DEFINITIONS)
        expect(findings, findings.join("\n")).toEqual([])
    })

    it("is proven red and green on a committed probe", () => {
        expect(rulesOutsideScope(JSON.parse(probe("gap-rule-outside-scope.json.txt")))).toEqual([
            "probe_motor_rule_reading_home (motor) reads property.insuredValue, outside its scoped schema",
        ])
    })
})

// ── The scoped extraction schema ────────────────────────────────────────────

describe("scopedAcordDataSchema — what a hinted extraction is shown", () => {
    const keysOf = (schema: unknown) => Object.keys((schema as { shape: Record<string, unknown> }).shape).sort()

    it("a motor hint shows the motor family's sections and every shared array, nothing else", () => {
        const keys = keysOf(scopedAcordDataSchema("motor"))
        expect(keys).toEqual([...ACORD_META_KEYS, ...ACORD_CROSS_BRANCH_KEYS, ...ACORD_BRANCH_SECTIONS.motor].sort())
        for (const other of ["property", "health", "lifeAndInvestment", "marineVessel", "professionalLiability", "travel", "pet", "home", "life"]) {
            expect(keys).not.toContain(other)
        }
    })

    it("no hint, `other`, or an unplaceable line shows the full schema — byte-identical to before", () => {
        for (const hint of [undefined, null, "", "other", "something-unknown"]) {
            expect(scopedAcordDataSchema(hint)).toBe(AcordDataSchema)
            expect(schemaPromptBlock(buildExtractionSchema({ acordScope: hint }))).toBe(schemaPromptBlock(buildExtractionSchema()))
        }
    })

    it("every write branch but `other` is placed in a family, so it is scoped", () => {
        const unplaced = WRITE_BRANCH_IDS.filter((id) => id !== "other" && acordFamilyOf(id) === null)
        expect(unplaced).toEqual([])
    })

    it("saves at least 8,000 characters of schema on every hinted family", () => {
        const full = schemaPromptBlock(buildExtractionSchema()).length
        for (const hint of ["motor", "home", "health", "life", "boat", "business", "travel", "pet"]) {
            const scoped = schemaPromptBlock(buildExtractionSchema({ acordScope: hint })).length
            expect(full - scoped, hint).toBeGreaterThan(8_000)
        }
    })
})

// ── Gemini: scoped prompt, full validation, scope recorded ──────────────────

const extractionPayload = {
    insurerName: "Εθνική",
    policyNumber: "M-1",
    lineOfBusiness: "motor",
    startDate: "2026-01-01",
    endDate: "2027-01-01",
    premiumAmount: 300,
    coverageSummary: "Αστική ευθύνη οχήματος",
    acordData: {
        vehicle: { plateNumber: "ΙΚΧ-1234", hasRoadsideAssistance: true },
        // A section the motor-scoped schema did not show — the model filled it anyway.
        property: { insuredValue: 100000 },
    },
}

function schemaShown(call: unknown): any {
    const parts = (call as { messages: Array<{ content: Array<{ type: string; text?: string }> }> }).messages[0].content
    const text = parts.map((p) => p.text ?? "").join("\n")
    const json = text.match(/JSON SCHEMA:\n(\{.*\})/)
    expect(json, "no JSON SCHEMA block in the request").not.toBeNull()
    return JSON.parse(json![1])
}

describe("Gemini extraction — shown the hinted family, validated against everything", () => {
    beforeEach(() => {
        generateObject.mockReset()
        generateObject.mockResolvedValue({ object: extractionPayload, usage: { inputTokens: 10, outputTokens: 5 } })
    })
    const doc = asValidatedForTests({ data: "QUJDRA==", mimeType: "application/pdf" })

    it("a motor hint: the request's schema carries vehicle and no other line", async () => {
        await new GeminiAIService("k").extractPolicyData(doc, { lineOfBusinessHint: "motor" })
        const acord = schemaShown(generateObject.mock.calls[0][0]).properties.acordData.properties
        expect(Object.keys(acord)).toContain("vehicle")
        expect(Object.keys(acord)).toContain("coverages")
        expect(Object.keys(acord)).not.toContain("property")
        expect(Object.keys(acord)).not.toContain("health")
    })

    it("keeps a section the model filled outside the scope (validation is the full contract)", async () => {
        const result = await new GeminiAIService("k").extractPolicyData(doc, { lineOfBusinessHint: "motor" })
        expect(result.acordData.vehicle.plateNumber).toBe("ΙΚΧ-1234")
        expect(result.acordData.property).toEqual({ insuredValue: 100000 })
        expect(result.acordSchemaScope).toBe("motor")
    })

    it("no hint: the full schema is shown and no scope is recorded", async () => {
        const result = await new GeminiAIService("k").extractPolicyData(doc, {})
        const acord = schemaShown(generateObject.mock.calls[0][0]).properties.acordData.properties
        expect(Object.keys(acord)).toEqual(expect.arrayContaining(["vehicle", "property", "health", "pet"]))
        expect(result.acordSchemaScope).toBeUndefined()
    })
})

describe("the extraction cache never reuses a scoped result read as another line", () => {
    beforeEach(() => updateMany.mockReset())
    const base = extractionPayload as unknown as AIPolicyExtractionResponse

    it("a scope that matches the detected family covers it; no scope always covers", () => {
        expect(extractionCoversItsScope({ lineOfBusiness: "motorbike", acordSchemaScope: "motor" })).toBe(true)
        expect(extractionCoversItsScope({ lineOfBusiness: "home" })).toBe(true)
        expect(extractionCoversItsScope({ lineOfBusiness: "other", acordSchemaScope: "motor" })).toBe(true)
        expect(extractionCoversItsScope({ lineOfBusiness: "home", acordSchemaScope: "motor" })).toBe(false)
        // A scoped extraction that names NO line proves nothing about its scope
        // and is not cached (review of #422, L-1); unscoped, a blank line is fine.
        expect(extractionCoversItsScope({ lineOfBusiness: "", acordSchemaScope: "motor" })).toBe(false)
        expect(extractionCoversItsScope({ lineOfBusiness: null, acordSchemaScope: "motor" })).toBe(false)
        expect(extractionCoversItsScope({ lineOfBusiness: null })).toBe(true)
    })

    it("a covering result is cached under the version; a mismatched one is stored under a version no lookup expects", async () => {
        await setCachedExtraction("p1", "hash", { ...base, acordSchemaScope: "motor" }, "v1")
        expect(updateMany.mock.calls[0][0].data.extractionCache.version).toBe("v1")

        await setCachedExtraction("p1", "hash", { ...base, lineOfBusiness: "home", acordSchemaScope: "motor" }, "v1")
        expect(updateMany.mock.calls[1][0].data.extractionCache.version).toBe(`v1${SCOPE_MISMATCH_VERSION_SUFFIX}`)
        // Still written — the renewal differential reads extractionCache whatever its version.
        expect(updateMany.mock.calls[1][0].data.extractionCache.extraction.lineOfBusiness).toBe("home")
    })
})

// ── Gap and clarity context ─────────────────────────────────────────────────

const metadata: PolicyMetadata = {
    insurerName: "Εθνική",
    policyNumber: "M-1",
    lineOfBusiness: "motor",
    startDate: new Date("2026-01-01T00:00:00Z"),
    endDate: new Date("2027-01-01T00:00:00Z"),
    premiumAmount: 300,
    coverageSummary: "Αστική ευθύνη",
}

const enrichedCtx = {
    ...extractionPayload,
    acordData: {
        _version: 3,
        vehicle: { plateNumber: "ΙΚΧ-1234", hasRoadsideAssistance: true },
        property: { insuredValue: 100000 },
        coverages: [{ name: "Οδική βοήθεια" }],
        finePrintClauses: [{ clause: "Απαλλαγή 300€", section: "Ειδικοί Όροι", riskLevel: "warning", impactSummary: { en: "x", el: "ψ" } }],
        policy: { sumInsured: null, premium: { amount: 300 } },
        extraction: { confidence: { overall: 91 }, sources: { insurerName: { page: 1, snippet: "ΕΘΝΙΚΗ" } } },
        policyholder: { name: "Μαρία Παπαδοπούλου", email: "maria@example.gr", phone: "6900000000", taxId: "123456789" },
        insured: { name: "Μαρία Παπαδοπούλου", email: "maria@example.gr" },
    },
} as unknown as AIPolicyExtractionResponse

describe("acordContextFor — the context a gap or clarity call is sent", () => {
    it("keeps the detected family and the shared arrays; drops other lines and the envelope", () => {
        const ctx = acordContextFor(enrichedCtx.acordData, ["motor"])
        expect(Object.keys(ctx).sort()).toEqual(["coverages", "finePrintClauses", "policy", "vehicle"])
    })

    it("when no line can be placed, keeps every branch section rather than guess", () => {
        const ctx = acordContextFor(enrichedCtx.acordData, ["other", null])
        expect(Object.keys(ctx)).toEqual(expect.arrayContaining(["vehicle", "property"]))
        expect(Object.keys(ctx)).not.toContain("policyholder")
        expect(Object.keys(ctx)).not.toContain("extraction")
    })

    it("both prompts carry the vehicle data and none of the policyholder's details or citations", () => {
        const checklist = [{ key: "k", title: { en: "t", el: "τ" }, description: { en: "d", el: "δ" }, checks: ["c"] }]
        for (const prompt of [
            buildGapAnalysisPrompt(metadata, [], enrichedCtx, false),
            buildClarityPrompt(metadata, checklist, enrichedCtx, false),
        ]) {
            expect(prompt).toContain("ΙΚΧ-1234")
            expect(prompt).toContain("Απαλλαγή 300€")
            for (const leaked of ["maria@example.gr", "123456789", "6900000000", "insuredValue", '"sources"']) {
                expect(prompt).not.toContain(leaked)
            }
        }
    })
})

describe("no prompt carries who the people on a policy are", () => {
    const people = {
        policy: { sumInsured: 50000, effectiveDate: "2026-01-01", expirationDate: "2027-01-01", renewalDate: "2026-12-15" },
        beneficiaries: [{ name: "Νίκος Παπαδόπουλος", relationship: "spouse", percentage: 60 }, { name: "Ελένη Παπαδοπούλου", relationship: "child", percentage: 40 }],
        lifeAndInvestment: { deathBenefit: 50000, beneficiaryCount: 2, beneficiaries: ["Νίκος Παπαδόπουλος", "Ελένη Παπαδοπούλου"] },
        life: { beneficiaries: ["Ελένη Παπαδοπούλου"] },
        vehicle: { plateNumber: "ΙΚΧ-1234", namedDrivers: [{ name: "Ελένη Παπαδοπούλου", licenseNumber: "ΑΔ998877", ageBand: "under-25" }] },
        motor: { namedDrivers: [{ name: "Ελένη Παπαδοπούλου", licenseNumber: "ΑΔ998877" }] },
        property: { address: "Σόλωνος 1, Αθήνα", insuredValue: 100000 },
        insuredPersons: [{ role: "master", count: 1 }],
        benefitContract: { insuredName: "Μαρία Παπαδοπούλου", paymentRequired: true },
        coverages: [{ name: "Θάνατος από ατύχημα", limit: "50.000 €" }],
        exclusions: ["Επικίνδυνα σπορ"],
        analysis: { pipeline: { runId: "run-secret" }, clarity: { coverageSnapshot: { limits: ["Όριο 1.500 € ανά περιστατικό"] } } },
        extraction: { confidence: { overall: 91 } },
        policyholder: { name: "Μαρία Παπαδοπούλου", email: "maria@example.gr", phone: "6900000000", taxId: "123456789" },
        insured: { name: "Μαρία Παπαδοπούλου", email: "maria@example.gr" },
    }
    const PERSONAL = /Παπαδόπουλος|Παπαδοπούλου|maria@example|6900000000|123456789|ΑΔ998877/
    const life = { ...metadata, lineOfBusiness: "life" }
    const checklist = [{ key: "k", title: { en: "t", el: "τ" }, description: { en: "d", el: "δ" }, checks: ["c"] }]
    const ctx = (line: string) => ({ ...enrichedCtx, lineOfBusiness: line, acordData: people }) as unknown as AIPolicyExtractionResponse

    it("Q&A, gap and clarity prompts name nobody and carry no contact detail or tax number", () => {
        const prompts = [buildQaPrompt(life, "Ποιοι είναι οι δικαιούχοι;", people)]
        for (const line of ["life", "motor"]) {
            prompts.push(buildGapAnalysisPrompt(life, [], ctx(line), false), buildClarityPrompt(life, checklist, ctx(line), false))
        }
        for (const prompt of prompts) expect(prompt).not.toMatch(PERSONAL)
    })

    it("Q&A keeps what a customer asks about: shares, limits, dates, exclusions, the asset — whatever line it is filed under", () => {
        const prompt = buildQaPrompt(life, "Ποια είναι τα όριά μου;", people)
        for (const kept of [
            '"relationship":"spouse","percentage":60', '"beneficiaryCount":2', '"ageBand":"under-25"', '"role":"master"',
            "50.000 €", "Επικίνδυνα σπορ", "2026-12-15", "ΙΚΧ-1234", "Σόλωνος 1, Αθήνα", "Όριο 1.500 € ανά περιστατικό", '"paymentRequired":true',
        ]) {
            expect(prompt, kept).toContain(kept)
        }
        expect(prompt).not.toContain("run-secret")
        expect(prompt).not.toContain('"confidence"')
    })

    it("Q&A is told the names were withheld, so it does not answer that the policy has none", () => {
        expect(buildQaPrompt(life, "q", people).replace(/\s+/g, " ")).toMatch(/left out of this data on purpose.*never that the document does not mention it/)
        expect(buildQaPrompt(life, "q")).not.toMatch(/left out of this data/)
    })

    it("leaves the stored record as it was", () => {
        const before = JSON.stringify(people)
        buildQaPrompt(life, "q", people)
        expect(JSON.stringify(people)).toBe(before)
    })
})

// ── Clarity: asked for two arrays, contributes two arrays ───────────────────

describe("clarity's acordData — two arrays in the schema, two arrays into the record", () => {
    it("the clarity schema offers exactly the arrays persistence takes", () => {
        expect(Object.keys(ClarityAcordDataSchema.shape).sort()).toEqual([...CLARITY_ACORD_KEYS].sort())
        expect(schemaPromptBlock(ClarityAcordDataSchema).length).toBeLessThan(schemaPromptBlock(AcordDataSchema).length / 5)
    })

    it("the Gemini clarity request shows only those two arrays under acordData", async () => {
        generateObject.mockReset()
        generateObject.mockResolvedValue({
            object: { plainLanguageSummary: "Περίληψη", coverageSnapshot: {}, checklistScores: [] },
            usage: { inputTokens: 1, outputTokens: 1 },
        })
        const checklist = [{ key: "k", title: { en: "t", el: "τ" }, description: { en: "d", el: "δ" }, checks: ["c"] }]
        await new GeminiAIService("k").analyzePolicyClarity(null, metadata, checklist, { structuredContext: enrichedCtx })
        const schema = schemaShown(generateObject.mock.calls[0][0])
        expect(Object.keys(schema.properties.acordData.properties).sort()).toEqual([...CLARITY_ACORD_KEYS].sort())
    })

    it("clarityAcordContribution passes the two arrays and nothing else", () => {
        expect(
            clarityAcordContribution({
                finePrintClauses: [{ clause: "a" }],
                notableConditions: [{ conditionType: "waiting_period" }],
                vehicle: { hasRoadsideAssistance: false },
                perksAndBenefits: [{ name: "x" }],
                notableConditionsTypo: "not an array",
            })
        ).toEqual({ finePrintClauses: [{ clause: "a" }], notableConditions: [{ conditionType: "waiting_period" }] })
        expect(clarityAcordContribution(null)).toEqual({})
        expect(clarityAcordContribution({ finePrintClauses: "not an array" })).toEqual({})
    })
})

// ── Outcome: what persistence composes, and what the rules then decide ──────

describe("persistence's composed acordData — clarity cannot change what the rules read", () => {
    const MOTOR = AUTHORED_GAP_DEFINITIONS.filter((d) => d.lineOfBusiness === "motor" && d.isActive).map((d, i) => ({ ...d, id: `def-${i}` }))
    const policy = { id: "p1", lineOfBusiness: "motor", insurerName: "Εθνική", coverageSummary: null, startDate: new Date("2026-01-01"), endDate: new Date("2027-01-01"), acordData: null } as any
    const extraction = {
        ...extractionPayload,
        acordData: {
            vehicle: { ownVehicleDamage: true, glassBreakage: true, hasRoadsideAssistance: true, accidentDeclarationPhone: "2101234567" },
            perksAndBenefits: [{ perkType: "assistance", name: { en: "Roadside", el: "Οδική βοήθεια" }, description: { en: "x", el: "ψ" } }],
        },
    } as unknown as AIPolicyExtractionResponse
    const clarity = {
        coverageSnapshot: { covered: [], notCovered: [], limits: [], deductibles: [], exclusions: [] },
        acordData: {
            vehicle: { hasRoadsideAssistance: false },
            finePrintClauses: [{ clause: "Απαλλαγή 300€", section: "Ειδικοί Όροι", riskLevel: "warning", impactSummary: { en: "x", el: "ψ" } }],
            perksAndBenefits: [],
        },
    }

    it("keeps the extraction's sections and perks, takes clarity's fine print", () => {
        const { acordData } = composeAnalysisAcord({ existingAcord: null, extraction, clarity, metadata, provider: "gemini" })
        expect(acordData.vehicle.hasRoadsideAssistance).toBe(true)
        expect(acordData.perksAndBenefits).toHaveLength(1)
        expect(acordData.finePrintClauses[0].clause).toBe("Απαλλαγή 300€")
    })

    it("a clarity answer claiming no roadside assistance does not create the gap", async () => {
        findMany.mockReset()
        findMany.mockResolvedValue(MOTOR)
        const { acordData } = composeAnalysisAcord({ existingAcord: null, extraction, clarity, metadata, provider: "gemini" })
        const decided = await decideGapsForPolicy(policy, acordData)
        expect(decided.map((d) => d.slug)).not.toContain("no_roadside_assistance")
        expect(decided).toEqual([])
    })
})
