import { expect, it, vi } from "vitest"
import { recordRiskProfileVersion } from "@/lib/services/life-events/risk-profile-version"

const { create, emitRiskEvents } = vi.hoisted(() => ({ create: vi.fn(), emitRiskEvents: vi.fn() }))
vi.mock("@/lib/db", () => ({
    db: { riskProfileVersion: { create, findFirst: async () => ({ version: 1, overallScore: 0, risks: [] }) } },
}))
vi.mock("@/lib/notifications/risk-events", () => ({ emitRiskEvents }))

it("records the first profile after a policy upload and keeps alerts for subsequent changes", async () => {
    const input = {
        userId: "test",
        trigger: "life_event" as const,
        assessments: [],
        score: { overallScore: 1, categoryScores: {}, gapCount: 0, expectedLines: [], actualLines: [], applicableCategories: [] },
    }
    const result = await recordRiskProfileVersion({ ...input, duringOnboarding: true })
    expect(result).toMatchObject({ written: true, version: 2 })
    expect(create).toHaveBeenCalledOnce()
    expect(emitRiskEvents).not.toHaveBeenCalled()
    await recordRiskProfileVersion(input)
    expect(emitRiskEvents).toHaveBeenCalledOnce()
})
