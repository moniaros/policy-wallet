import { beforeEach, describe, expect, it, vi } from "vitest"
import { readFileSync } from "node:fs"

/** The advisor's activity list says what happened, in the reader's language (review 2026-12-22). */
const relationships = vi.hoisted(() => ({ rows: [] as unknown[] }))
vi.mock("@/lib/auth-helpers", () => ({ getAuthenticatedUserOrNull: async () => ({ dbUser: { id: "agent-1" } }) }))
vi.mock("@/lib/agent-visibility", async (original) => ({
    ...(await original<object>()),
    getVisiblePolicyCountsByOwner: async () => new Map(),
}))
vi.mock("@/lib/db", () => {
    const none = { findMany: async () => [] }
    const db = { notificationEvent: none, opportunity: none, questionnaireInstance: none, customerRelationship: { findMany: async () => relationships.rows } }
    return { db, prisma: db }
})

import { getActivityFeed } from "@/app/(protected)/activity/actions"

const row = (status: string) => ({
    id: `rel-${status}`, agentUserId: "agent-1", status, activationStatus: status === "active" ? "activated" : "no_policies",
    createdAt: new Date(), lastInteractionAt: null, policyholderUserId: "c1",
    customer: { id: "c1", name: "Μαρία", email: "maria@example.gr", termsVersionAccepted: "x", customerRelationshipsAsCustomer: [{ agentUserId: "agent-1" }] },
})

describe("the advisor's activity feed", () => {
    beforeEach(() => { relationships.rows = [] })

    it("says a customer connected only once they accepted", async () => {
        relationships.rows = [row("pending_activation")]
        const [added] = await getActivityFeed()
        expect(added.title.el).toBe("Προσθήκη πελάτη")
        expect(added.description.el).not.toContain("συνδέθηκε")
        // Not accepted: the address the advisor typed, not the person's name.
        expect(added.customerName).toBe("maria@example.gr")

        relationships.rows = [row("active")]
        const [connected] = await getActivityFeed()
        expect(connected.title.el).toBe("Νέα σύνδεση πελάτη")
        expect(connected.customerName).toBe("Μαρία")
    })

    it("is shown in the reader's language, not always in English", () => {
        const page = readFileSync("app/(protected)/dashboard/agent/page.tsx", "utf8")
        expect(page).toContain("details: f.title[lang]")
        expect(page).not.toMatch(/f\.title[^\n]*\.en/)
    })
})
