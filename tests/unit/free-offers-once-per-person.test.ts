/**
 * Every free trial and free first reading is given once per person (owner,
 * 2026-12-23), on policyholder and agent plans alike. Outcomes, not calls: what
 * the Stripe session actually carries for someone who already had theirs.
 *
 * Guard arm: every file that sets `trial_period_days` / `trial_end` on Stripe
 * asks `trialAvailable(` in code. Universe from the filesystem. Probe:
 * tests/fixtures/guard-probes/trial-without-person-check.ts.txt.
 */
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const S = vi.hoisted(() => ({
    users: {} as Record<string, any>,
    plans: {} as Record<string, any>,
    subscriptions: [] as any[],
    logs: [] as any[],
    sessions: {} as Record<string, any>,
}))

vi.mock("@/lib/db", () => ({
    isUniqueConstraintViolation: () => false,
    db: {
        user: { findUnique: async ({ where }: any) => S.users[where.id] ?? null },
        plan: { findUnique: async ({ where }: any) => S.plans[where.id] ?? null, findMany: async () => Object.values(S.plans) },
        tokenUsage: { findFirst: async () => null },
        subscription: {
            findFirst: async ({ where }: any) =>
                S.subscriptions.find((row) => {
                    if (row.userId !== where.userId) return false
                    if (where.planId) return row.planId === where.planId && where.status.in.includes(row.status)
                    const plan = S.plans[row.planId]
                    const [byDays, byId] = where.plan.OR
                    return plan.planType === where.plan.planType && (plan.trialDays > byDays.trialDays.gt || byId.id.in.includes(plan.id))
                }) ?? null,
        },
        activityLog: {
            create: async ({ data }: any) => void S.logs.push({ ...data, id: String(S.logs.length), timestamp: new Date() }),
            findFirst: async ({ where }: any) =>
                S.logs.find((r) => r.targetUserId === where.targetUserId && r.actionType === where.actionType) ?? null,
            findMany: async ({ where }: any) =>
                S.logs.filter((r) => r.targetUserId === where.targetUserId && r.actionType === where.actionType),
        },
    },
}))
vi.mock("@/lib/stripe", () => ({
    stripe: {
        checkout: {
            sessions: {
                create: async (params: any) => {
                    const id = `cs_${Object.keys(S.sessions).length + 1}`
                    S.sessions[id] = { id, url: `https://stripe.test/${id}`, status: "open", params }
                    return S.sessions[id]
                },
                retrieve: async (id: string) => S.sessions[id],
                expire: async (id: string) => {
                    if (S.sessions[id].status !== "open") throw new Error("not open")
                    S.sessions[id].status = "expired"
                },
            },
        },
    },
}))

import { initialExtractionState } from "@/lib/ai-spend/initial-extraction"
import { createCheckoutSession } from "@/lib/billing"
import { carryClaimsThroughErasure, normalizeInbox, recordClaim } from "@/lib/billing/once-per-person"

const trialOf = (id: string) => S.sessions[id].params.subscription_data?.trial_period_days ?? 0
const buy = async (user: string, plan = "ph-pro", period: "monthly" | "annual" = "monthly") =>
    (await createCheckoutSession(user, plan, period)).id

beforeEach(() => {
    vi.stubEnv("AUTH_SECRET", "test-secret")
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fixture")
    vi.stubEnv("STRIPE_POLICYHOLDER_TAX_CODE", "")
    S.users = {
        maria: { email: "maria@example.com", roles: "policyholder" },
        again: { email: "Maria+2@Example.com", roles: "policyholder" },
        nikos: { email: "nikos@example.com", roles: "policyholder,agent" },
    }
    S.plans = {
        "ph-plus": { id: "ph-plus", planType: "policyholder", displayName: "Plus", price: 4.99, annualPrice: 39, trialDays: 0 },
        "ph-pro": { id: "ph-pro", planType: "policyholder", displayName: "Family", price: 8.99, annualPrice: 79, trialDays: 14 },
        "agent-pro": { id: "agent-pro", planType: "agent", displayName: "Agent Pro", price: 79, annualPrice: 790, trialDays: 30 },
    }
    S.subscriptions = []
    S.logs = []
    S.sessions = {}
})
afterEach(() => vi.unstubAllEnvs())

describe("the free trial", () => {
    it("is given to someone who never had one, and the payment page says it is once per person", async () => {
        const id = await buy("maria")
        expect(trialOf(id)).toBe(14)
        expect(S.sessions[id].params.custom_text.submit.message).toMatch(/μία φορά ανά άτομο|once per person/)
    })

    it.each(["expired", "canceled", "past_due"])("is not given again after a %s Family plan, whatever the period", async (status) => {
        S.subscriptions = [{ userId: "maria", planId: "ph-pro", status: status === "past_due" ? "expired" : status }]
        const id = await buy("maria", "ph-pro", "annual")
        expect(trialOf(id)).toBe(0)
        // Charged from the first day, so the payment page must not mention a trial.
        expect(S.sessions[id].params.custom_text).toBeUndefined()
        expect(S.sessions[id].params.line_items[0].price_data.unit_amount).toBe(7900)
    })

    it("is still there for someone who only ever had Plus, which has no trial", async () => {
        S.subscriptions = [{ userId: "maria", planId: "ph-plus", status: "expired" }]
        expect(trialOf(await buy("maria"))).toBe(14)
    })

    it("holds for agent plans too, and one side does not use up the other", async () => {
        expect(trialOf(await buy("nikos", "agent-pro"))).toBe(30)
        S.subscriptions = [{ userId: "nikos", planId: "agent-pro", status: "expired" }]
        expect(trialOf(await buy("nikos", "agent-pro"))).toBe(0)
        expect(trialOf(await buy("nikos", "ph-pro"))).toBe(14)
    })

    it("does not come back with a deleted and re-created account, or a +tag of the same address", async () => {
        S.subscriptions = [{ userId: "maria", planId: "ph-pro", status: "expired" }]
        await carryClaimsThroughErasure("maria", "maria@example.com")
        S.subscriptions = []
        expect(trialOf(await buy("again"))).toBe(0)
        // What is kept names neither the address nor the account.
        const kept = JSON.stringify(S.logs.filter((r) => r.actionType === "FREE_OFFER_CLAIMED"))
        expect(kept).not.toMatch(/maria|example\.com/i)
    })

    it("two payment pages side by side: the older one closes", async () => {
        const first = await buy("maria")
        const second = await buy("maria")
        expect(S.sessions[first].status).toBe("expired")
        expect(S.sessions[second].status).toBe("open")
        expect(trialOf(second)).toBe(14)
    })

    it("a page completed a moment ago has taken the trial, before any notice of it arrives", async () => {
        const first = await buy("maria")
        S.sessions[first].status = "complete"
        const last = await buy("maria")
        expect(trialOf(last)).toBe(0)
        const open = Object.values(S.sessions).filter((s) => s.status === "open")
        expect(open.map((s) => s.id)).toEqual([last])
    })
})

describe("the free first reading", () => {
    it("is used up for a new account on the same inbox", async () => {
        expect(await initialExtractionState("maria")).toBe("available")
        await recordClaim("maria@example.com", "first_reading")
        expect(await initialExtractionState("again")).toBe("used")
        expect(await initialExtractionState("nikos")).toBe("available")
    })
})

it("reads one inbox behind its spellings, and keeps different people apart", () => {
    expect(normalizeInbox(" Eleni.P+x@GoogleMail.com ")).toBe("elenip@gmail.com")
    expect(normalizeInbox("eleni.p@example.gr")).not.toBe(normalizeInbox("elenip@example.gr"))
    expect(normalizeInbox("+30@example.gr")).toBe("+30@example.gr")
})

describe("guard: no other door gives a trial", () => {
    const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1")
    const givesUnchecked = (src: string) =>
        /\btrial_period_days\s*:|\btrial_end\s*:/.test(code(src)) && !/\btrialAvailable\(/.test(code(src))
    const walk = (dir: string): string[] =>
        readdirSync(dir).flatMap((name) => {
            const path = join(dir, name)
            return statSync(path).isDirectory() ? walk(path) : /\.tsx?$/.test(name) ? [path] : []
        })

    it("every file that sets a Stripe trial asks first", () => {
        const files = ["app", "lib", "components", "scripts"].flatMap(walk)
        expect(files.length).toBeGreaterThan(500)
        expect(files.filter((f) => givesUnchecked(readFileSync(f, "utf8")))).toEqual([])
    })

    it("probe: turns red on a trial given without asking", () => {
        expect(givesUnchecked(readFileSync("tests/fixtures/guard-probes/trial-without-person-check.ts.txt", "utf8"))).toBe(true)
    })
})
