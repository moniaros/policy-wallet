import { describe, it, expect } from "vitest"
import {
    isConsentedRelationship,
    isPhantomCustomer,
    agentMaySeeCustomerIdentity,
    presentCustomerIdentity,
} from "@/lib/agent-consent"

const ME = "agent-1"
const preparedByMe = [{ agentUserId: ME }]
const rel = (activationStatus: string) => ({ agentUserId: ME, activationStatus })
const phantom = { termsVersionAccepted: null, customerRelationshipsAsCustomer: preparedByMe }
// Whether the owner ever clicked the verification link plays no part: an
// unverified account used to pass for a phantom and be shown to any advisor.
const claimedUnverified = { termsVersionAccepted: "2026-01", emailVerified: null, customerRelationshipsAsCustomer: preparedByMe }

describe("isConsentedRelationship", () => {
    it("true only when activationStatus is 'activated' (the redeemInvite state)", () => {
        expect(isConsentedRelationship({ activationStatus: "activated" })).toBe(true)
    })
    it("false for invited / no_policies / null", () => {
        expect(isConsentedRelationship({ activationStatus: "invited" })).toBe(false)
        expect(isConsentedRelationship({ activationStatus: "no_policies" })).toBe(false)
        expect(isConsentedRelationship({})).toBe(false)
        expect(isConsentedRelationship(null)).toBe(false)
    })
})

describe("isPhantomCustomer", () => {
    it("true only while no person has claimed the row", () => {
        expect(isPhantomCustomer(phantom)).toBe(true)
        expect(isPhantomCustomer(claimedUnverified)).toBe(false)
    })
})

describe("agentMaySeeCustomerIdentity", () => {
    it("consented real customer → visible", () => {
        expect(agentMaySeeCustomerIdentity(rel("activated"), claimedUnverified, 0)).toBe(true)
    })
    it("agent-created phantom → visible even without consent", () => {
        expect(agentMaySeeCustomerIdentity(rel("no_policies"), phantom, 0)).toBe(true)
    })
    it("another advisor's prepared customer → hidden: typing the email gives a relationship, not their record", () => {
        const theirs = { ...phantom, customerRelationshipsAsCustomer: [{ agentUserId: "agent-2" }] }
        expect(agentMaySeeCustomerIdentity(rel("no_policies"), theirs, 0)).toBe(false)
        expect(agentMaySeeCustomerIdentity(rel("no_policies"), { ...phantom, customerRelationshipsAsCustomer: [] }, 0)).toBe(false)
        // A person who then accepts this advisor, or shares a policy, is visible again.
        expect(agentMaySeeCustomerIdentity(rel("activated"), theirs, 0)).toBe(true)
        expect(agentMaySeeCustomerIdentity(rel("no_policies"), theirs, 1)).toBe(true)
    })
    it("has ≥1 visible policy → visible (legitimately managed)", () => {
        expect(agentMaySeeCustomerIdentity(rel("invited"), claimedUnverified, 1)).toBe(true)
    })
    it("LEAK CASE — unconsented real user, no visible policy → hidden", () => {
        // agent typed a stranger's email → invited relationship, real account,
        // no policy the agent may see: identity must stay masked.
        expect(agentMaySeeCustomerIdentity(rel("invited"), claimedUnverified, 0)).toBe(false)
        expect(agentMaySeeCustomerIdentity(rel("no_policies"), claimedUnverified, 0)).toBe(false)
    })
})

describe("presentCustomerIdentity — the ONE serialization path", () => {
    const customer = {
        name: "Γιώργος Παπαδόπουλος",
        email: "gp@example.com",
        image: "https://cdn/avatar.png",
        ...claimedUnverified,
    }

    it("consented → real name and avatar", () => {
        const p = presentCustomerIdentity(rel("activated"), customer, 0)
        expect(p).toEqual({
            identityVisible: true,
            name: "Γιώργος Παπαδόπουλος",
            image: "https://cdn/avatar.png",
        })
    })

    it("unconsented real account → email stands in, avatar stripped", () => {
        const p = presentCustomerIdentity(rel("invited"), customer, 0)
        expect(p).toEqual({
            identityVisible: false,
            name: "gp@example.com",
            image: null,
        })
    })

    it("a hidden customer with no email is their ΑΦΜ, never the synthetic address", () => {
        const p = presentCustomerIdentity(rel("invited"), { ...customer, email: "noemail+123456789@customers.policywallet.invalid" }, 0)
        expect(p.name).toBe("ΑΦΜ 123456789")
    })

    it("visible policy count unlocks identity", () => {
        const p = presentCustomerIdentity(rel("invited"), customer, 2)
        expect(p.identityVisible).toBe(true)
        expect(p.name).toBe("Γιώργος Παπαδόπουλος")
    })

    it("consented but nameless → email fallback", () => {
        const p = presentCustomerIdentity(
            rel("activated"),
            { ...customer, name: null },
            0
        )
        expect(p.name).toBe("gp@example.com")
    })
})
