import { describe, expect, it, vi } from "vitest"

const fixture = vi.hoisted(() => ({ policies: [] as any[], renewals: [] as any[], relationships: [] as any[] }))
vi.mock("@/lib/db", () => ({
    db: {
        policy: { findMany: async () => fixture.policies },
        policyRenewal: { findMany: async () => fixture.renewals },
        customerRelationship: { findMany: async () => fixture.relationships },
    },
}))
vi.mock("@/lib/agent-visibility", () => ({
    getAgentPolicyVisibilityWhere: async () => ({}),
    liveAgentRelationshipsWhere: (agentUserId: string) => ({ agentUserId }),
}))

import { opportunityTitle } from "@/lib/opportunity/title"
import { currentRenewalTasks, renewalTaskPolicyId } from "@/lib/agent/renewal-tasks"
import { advisoryImpact } from "@/lib/services/risk-dna/advisory-impact"

describe("an opportunity is titled from authored content", () => {
    it("uses the reader's language for a finding", () => {
        expect(opportunityTitle("glass-breakage", "motor", "el")).toMatch(/[Α-Ωα-ω]/)
        expect(opportunityTitle("glass-breakage", "motor", "en")).not.toMatch(/[Α-Ωα-ω]/)
    })

    it("names the branch when no finding stands behind it", () => {
        expect(opportunityTitle(null, "motor", "el")).toMatch(/^Ευκαιρία: ./)
        expect(opportunityTitle(null, null, "en")).toBe("Opportunity")
    })
})

describe("a renewal task says what is true today", () => {
    const NOW = new Date("2026-06-10T09:00:00Z")
    const agent = { id: "agent-1" }
    const task = { id: "t1", type: "renewal", actionUrl: "/customers?policy=p1&renewal=r1" }
    const policy = (endDate: string) => ({
        id: "p1", ownerUserId: "c1", status: "active", policyNumber: "ABC-1", insurerName: "Example",
        lineOfBusiness: "motor", startDate: new Date("2025-06-01"), endDate: new Date(endDate),
        coverageEndDate: null, acordData: null,
    })
    const relationship = {
        policyholderUserId: "c1", relationshipStatus: "active", activationStatus: "activated",
        customer: { id: "c1", name: "Test Client", email: "client@example.test", image: null },
    }

    it("reads the policy out of the stored link", () => {
        expect(renewalTaskPolicyId(task.actionUrl)).toBe("p1")
        expect(renewalTaskPolicyId("/renewals")).toBeNull()
    })

    it("a lapsed policy is urgent and is not described as expiring today", async () => {
        fixture.policies = [policy("2026-05-10")]
        fixture.renewals = [{ policyId: "p1" }]
        fixture.relationships = [relationship]
        const view = (await currentRenewalTasks(agent, [task], "en", NOW)).get("t1")
        expect(view?.priority).toBe("high")
        expect(view?.description).not.toMatch(/today/i)
        expect(view?.href).toBe("/customers/c1/policy/p1")
    })

    it.each([
        ["its outcome is recorded", { renewals: [] }],
        ["the policy is no longer visible", { policies: [] }],
        ["the relationship ended", { relationships: [] }],
        ["it was renewed for another year", { policies: [policy("2027-06-01")] }],
    ])("disappears when %s", async (_why, change) => {
        Object.assign(fixture, { policies: [policy("2026-06-20")], renewals: [{ policyId: "p1" }], relationships: [relationship] }, change)
        expect((await currentRenewalTasks(agent, [task], "en", NOW)).size).toBe(0)
    })
})

describe("a client we know little about is not given a ranked area", () => {
    const dimension = (confidence: string) => ({
        label: { en: "Health", el: "Υγεία" }, openCount: 3, applicableCount: 3, urgency: "later",
        confidence, ifActioned: { points: 9 },
    }) as any
    const impact = (confidence: "low" | "high") => advisoryImpact({
        userId: "c1", dimensions: [dimension(confidence)], health: { index: 10, confidence } as any,
        dependantCount: 0, worsening: 0,
    })

    it("asks for the details instead of naming one, and gives no all-clear", () => {
        expect(impact("low").nextAction.en).not.toContain("health")
        expect(impact("low").whyItMatters.en).toMatch(/^Not enough information/)
    })

    it("names the area once its facts are settled", () => {
        expect(impact("high").nextAction.en).toContain("health")
    })
})
