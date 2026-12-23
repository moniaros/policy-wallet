import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { classifyUrgencyTier, getUrgencyTierDisplay } from "@/lib/agent/format"

beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T12:00:00Z") }) })
afterAll(() => { vi.useRealTimers() })

const silent = { activationStatus: "invited", openGapsCount: 0, lastInteractionDate: null, policyCount: 1 }
const policy = (expiresAt: string | null) => [{ expiresAt, status: "active" }]

describe("where the dashboard files a client", () => {
    it("puts pending work first, connected or not", () => {
        expect(classifyUrgencyTier({ ...silent, policies: policy("2026-10-06T00:00:00Z") })).toBe("needs_attention")
        expect(classifyUrgencyTier({ ...silent, policies: policy("2027-01-05T00:00:00Z") })).toBe("needs_attention")
        expect(classifyUrgencyTier({ ...silent, openGapsCount: 1, policies: policy(null) })).toBe("needs_attention")
    })

    it("lists a client who never connected, with nothing pending, as not connected", () => {
        expect(classifyUrgencyTier({ ...silent, policies: policy("2027-06-29T00:00:00Z") })).toBe("inactive")
        expect(classifyUrgencyTier({ ...silent, policyCount: 0, policies: [] })).toBe("inactive")
    })

    it("never files an ended relationship as work", () => {
        expect(classifyUrgencyTier({ ...silent, activationStatus: "inactive", openGapsCount: 2 })).toBe("inactive")
    })

    it("does not reuse the directory's word for ended relationships", () => {
        expect(getUrgencyTierDisplay("inactive", "el").label).toBe("Χωρίς σύνδεση")
        expect(getUrgencyTierDisplay("inactive", "en").label).toBe("Not connected")
    })
})
