/**
 * The team pipeline is an agent-facing surface: a member who never accepted the
 * advisor appears as the email that advisor typed, never by name.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"

const S = vi.hoisted(() => ({ rows: [] as any[], visible: new Map<string, number>() }))
vi.mock("@/lib/auth-helpers", () => ({ getAuthenticatedUser: async () => ({ dbUser: { id: "agent-1", roles: "agent" } }) }))
vi.mock("@/lib/services/team.service", () => ({ getTeamMemberIds: async () => ["agent-1"], isTeamManager: async () => false }))
vi.mock("@/lib/db", () => ({ db: { opportunity: { findMany: async () => S.rows } } }))
vi.mock("@/lib/services/credential-signals", () => ({ passwordPresence: async () => new Set() }))
vi.mock("@/lib/agent-visibility", async (original) => ({ ...(await original<object>()), getVisiblePolicyCountsByOwner: async () => S.visible }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

import { getTeamPipeline } from "@/app/(protected)/team/actions"

const opportunity = (activationStatus: string) => ({
    id: "o1", status: "open", lineOfBusiness: "home", ownerAgentUserId: "agent-1", updatedAt: new Date(),
    owner: { id: "agent-1", name: "Σύμβουλος", image: null },
    relationship: { activationStatus, customer: { id: "c1", name: "Μαρία Παπαδοπούλου", email: "maria@example.gr", emailVerified: new Date() } },
})

beforeEach(() => { S.visible = new Map() })

describe("getTeamPipeline", () => {
    it("shows the typed email until the customer accepts, or shares a policy", async () => {
        S.rows = [opportunity("not_invited")]
        expect((await getTeamPipeline())[0].customerName).toBe("maria@example.gr")
        S.visible = new Map([["c1", 1]])
        expect((await getTeamPipeline())[0].customerName).toBe("Μαρία Παπαδοπούλου")
        S.visible = new Map()
        S.rows = [opportunity("activated")]
        expect((await getTeamPipeline())[0].customerName).toBe("Μαρία Παπαδοπούλου")
    })
})
