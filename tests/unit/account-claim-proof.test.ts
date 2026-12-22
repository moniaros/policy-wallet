import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/db", () => ({ db: {} }))

import { addressProvenBy, rowIsClaimed } from "@/lib/auth/account-claim"

/**
 * What counts as proof that a session holds an address (security review
 * 2026-11-25, M1). Supabase's `email_confirmed_at` is deliberately absent from
 * the inputs: under autoconfirm it is stamped on every identity.
 */
describe("addressProvenBy", () => {
    const email = "Maria@Example.gr"

    it("an emailed sign-in link or code proves the inbox — in either amr shape", () => {
        expect(addressProvenBy({ email, amr: [{ method: "otp", timestamp: 1 }] })).toBe(true)
        expect(addressProvenBy({ email, amr: ["magiclink"] })).toBe(true)
        expect(addressProvenBy({ email, amr: [{ method: "recovery", timestamp: 1 }] })).toBe(true)
    })

    it("a password, or nothing, proves nothing", () => {
        expect(addressProvenBy({ email, amr: [{ method: "password", timestamp: 1 }] })).toBe(false)
        expect(addressProvenBy({ email })).toBe(false)
        expect(addressProvenBy({ email, amr: "otp" })).toBe(false)
    })

    it("an OAuth identity proves the address only when the provider verified THAT address", () => {
        const google = (data: Record<string, unknown>) => [{ provider: "google", identity_data: data }]
        const amr = [{ method: "oauth", timestamp: 1 }]
        expect(addressProvenBy({ email, amr, identities: google({ email: "maria@example.gr", email_verified: true }) })).toBe(true)
        expect(addressProvenBy({ email, amr, identities: google({ email: "maria@example.gr", email_verified: false }) })).toBe(false)
        expect(addressProvenBy({ email, amr, identities: google({ email: "maria@example.gr" }) })).toBe(false)
        expect(addressProvenBy({ email, amr, identities: google({ email: "someone@else.gr", email_verified: true }) })).toBe(false)
    })

    it("a linked OAuth identity proves nothing for a session opened another way", () => {
        const identities = [{ provider: "google", identity_data: { email: "maria@example.gr", email_verified: true } }]
        expect(addressProvenBy({ email, identities, amr: [{ method: "password", timestamp: 1 }] })).toBe(false)
        expect(addressProvenBy({ email, identities })).toBe(false)
    })

    it("the email/phone providers' own identity data is not a provider's word", () => {
        expect(addressProvenBy({ email, amr: ["oauth"], identities: [{ provider: "email", identity_data: { email: "maria@example.gr", email_verified: true } }] })).toBe(false)
    })
})

describe("rowIsClaimed", () => {
    it("is the terms marker, and nothing else", () => {
        expect(rowIsClaimed({ termsVersionAccepted: "GR-GA-2026.10.22" })).toBe(true)
        expect(rowIsClaimed({ termsVersionAccepted: null })).toBe(false)
        expect(rowIsClaimed({ termsVersionAccepted: "  " })).toBe(false)
        expect(rowIsClaimed(null)).toBe(false)
    })
})
