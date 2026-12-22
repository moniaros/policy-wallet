/**
 * The €3 report lock is decided on the server.
 *
 * It lived in the browser: the policy page sent every explanation to the client
 * under a blur, and both policy APIs returned them to the owner on request. A
 * locked finding's prose must now be absent from what leaves the server.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"
import { readFileSync } from "node:fs"

const entitlements = vi.hoisted(() => ({ resolve: vi.fn() }))
vi.mock("@/lib/subscription-entitlements", () => ({ resolveUserEntitlements: entitlements.resolve }))
vi.mock("@/lib/db", () => ({ db: {} }))

import { lockUnpaidProse } from "@/lib/gaps/paid-report-lock"
import { FREE_GAP_PREVIEW_COUNT, lockedGapIds } from "@/lib/wallet/gap-report"

const SLUGS = ["glass-breakage", "roadside-assistance", "own-vehicle-damage", "fire-coverage", "legal-protection"]
const rows = SLUGS.map((slug, i) => ({
    id: `g${i}`,
    aiExplanation: `why ${i}`,
    aiExplanationEl: `γιατί ${i}`,
    aiSuggestion: `do ${i}`,
    aiSuggestionEl: `κάντε ${i}`,
    ruleInputs: null,
    definition: { slug, title: slug },
}))
const owner = { userId: "u1", isOwner: true, reportUnlockedAt: null }
const withProse = (list: typeof rows) => list.filter((r) => r.aiExplanation || r.aiExplanationEl || r.aiSuggestion || r.aiSuggestionEl)

beforeEach(() => entitlements.resolve.mockReset().mockResolvedValue({ tier: "free" }))

describe("lockUnpaidProse", () => {
    it("a free owner gets every finding and only the preview's explanations", async () => {
        const out = await lockUnpaidProse(rows, owner)
        expect(out.map((r) => r.id)).toEqual(rows.map((r) => r.id))
        expect(out.every((r) => r.definition.title)).toBe(true)
        expect(withProse(out)).toHaveLength(FREE_GAP_PREVIEW_COUNT)
    })

    it("an unlocked report, a paid plan and an advisor get all of it", async () => {
        expect(withProse(await lockUnpaidProse(rows, { ...owner, reportUnlockedAt: new Date() }))).toHaveLength(rows.length)
        expect(withProse(await lockUnpaidProse(rows, { ...owner, isOwner: false }))).toHaveLength(rows.length)
        entitlements.resolve.mockResolvedValue({ tier: "plus" })
        expect(withProse(await lockUnpaidProse(rows, owner))).toHaveLength(rows.length)
    })

    it("a collapsed duplicate of a locked finding is locked with it", () => {
        const items = SLUGS.map((slug, i) => ({ id: `g${i}`, slug, reportable: true, duplicateIds: [`twin${i}`] }))
        const locked = lockedGapIds(items, false)
        for (const item of items) expect(locked.has(item.duplicateIds[0])).toBe(locked.has(item.id))
        expect(locked.size).toBe((SLUGS.length - FREE_GAP_PREVIEW_COUNT) * 2)
    })
})

describe("every door out of the server applies it", () => {
    // The three places that hand an owner their raw gap rows.
    it.each([
        ["app/api/v1/policies/[id]/route.ts", /items: gaps\.map/, /policy\.gapInstances\.map/],
        ["app/api/v1/policies/[id]/gaps/route.ts", /const gaps = await lockUnpaidProse\(liveGaps/, /ordered = orderByProvenance\(liveGaps/],
        ["app/(protected)/wallet/[id]/page.tsx", /lockedIds\.has\(g\.id\) \? withoutPaidProse\(g\)/, /gapReportItems=\{allGapReportItems\}/],
    ])("%s", (file, applied, bypass) => {
        const source = readFileSync(file, "utf-8")
        expect(source).toMatch(applied)
        expect(source).not.toMatch(bypass)
    })

    it("the locked card renders no explanation text", () => {
        const card = readFileSync("components/wallet/gap-report/LockedGapCard.tsx", "utf-8")
        expect(card).not.toMatch(/aiExplanation|aiSuggestion|\bblur-/)
    })
})
