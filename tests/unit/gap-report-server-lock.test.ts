/**
 * The €3 report lock is decided on the server.
 *
 * It lived in the browser: the policy page sent every explanation to the client
 * under a blur, and both policy APIs returned them to the owner on request. A
 * locked finding's prose must now be absent from what leaves the server.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"

const entitlements = vi.hoisted(() => ({ resolve: vi.fn() }))
vi.mock("@/lib/subscription-entitlements", () => ({ resolveUserEntitlements: entitlements.resolve }))
const gapRows = vi.hoisted(() => ({ findMany: vi.fn() }))
const recRows = vi.hoisted(() => ({ findMany: vi.fn() }))
vi.mock("@/lib/db", () => ({ db: { gapInstance: gapRows, recommendationInstance: recRows } }))

import { lockUnpaidProse, ownerLockedGapIds } from "@/lib/gaps/paid-report-lock"
import { getActiveRecommendations } from "@/lib/services/gap-engine/recommendation-generator"
import { AUTHORED_GAP_DEFINITIONS } from "@/lib/gaps/authored-catalogue"
import { isClassified, provenanceOf } from "@/lib/gaps/provenance"
import { FREE_GAP_PREVIEW_COUNT, lockedGapIds, resolveGapConcept } from "@/lib/wallet/gap-report"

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

describe("ownerLockedGapIds — surfaces that mix several policies", () => {
    it("locks per policy: a second policy's findings do not use up the first one's preview", async () => {
        const of = (policyId: string, count: number) => rows.slice(0, count).map((r) => ({ ...r, id: `${policyId}-${r.id}`, policyId }))
        gapRows.findMany.mockResolvedValue([...of("p1", 5), ...of("p2", 2)])
        const locked = [...(await ownerLockedGapIds("u1"))]
        expect(locked).toHaveLength(5 - FREE_GAP_PREVIEW_COUNT)
        expect(locked.every((id) => id.startsWith("p1-"))).toBe(true)
        expect(gapRows.findMany.mock.calls[0][0].where.AND[0]).toEqual({ policy: { ownerUserId: "u1", reportUnlockedAt: null } })
    })

    it("a recommendation made from a locked finding keeps the finding and loses its paid text", async () => {
        // Findings under review never become recommendations, so take classified ones, one per concept.
        const slugs = [...new Map(AUTHORED_GAP_DEFINITIONS.filter((d) => isClassified(provenanceOf(d.slug))).map((d) => [resolveGapConcept(d.slug), d.slug])).values()].slice(0, 6)
        const classified = slugs.map((slug, i) => ({ ...rows[0], id: `c${i}`, aiExplanation: `why ${i}`, aiExplanationEl: `γιατί ${i}`, aiSuggestion: `do ${i}`, aiSuggestionEl: `κάντε ${i}`, definition: { slug, title: slug } }))
        gapRows.findMany.mockResolvedValue(classified.map((r) => ({ ...r, policyId: "p1" })))
        recRows.findMany.mockResolvedValue(classified.map((r) => ({
            id: `rec-${r.id}`, ruleId: `policy_gap:motor:${r.definition.slug}`, lineOfBusiness: "motor", urgency: "high", status: "active", createdAt: new Date(),
            title: { en: r.id, el: r.id }, gapInstanceId: r.id, product: null, estimatedCostEur: null,
            description: { en: r.aiExplanation, el: r.aiExplanationEl }, personalReason: { en: r.aiSuggestion, el: r.aiSuggestionEl },
            gapInstance: { policyId: "p1", validationState: "probable", definition: r.definition },
        })))
        const withPaidText = (list: Awaited<ReturnType<typeof getActiveRecommendations>>) =>
            list.filter((r) => /^γιατί /.test(r.description.el) || /^κάντε /.test(r.personalReason.el)).map((r) => r.id)
        const free = await getActiveRecommendations("u1")
        expect(free).toHaveLength(6)
        expect(withPaidText(free)).toHaveLength(FREE_GAP_PREVIEW_COUNT)
        const locked = await ownerLockedGapIds("u1")
        expect(withPaidText(free).some((id) => locked.has(id.slice(4)))).toBe(false)
        expect(free.every((r) => r.title.el && r.description.el && r.personalReason.el)).toBe(true)
        entitlements.resolve.mockResolvedValue({ tier: "plus" })
        expect(withPaidText(await getActiveRecommendations("u1"))).toHaveLength(6)
    })

    it("a paid plan has nothing locked", async () => {
        entitlements.resolve.mockResolvedValue({ tier: "pro" })
        expect((await ownerLockedGapIds("u1")).size).toBe(0)
    })
})

/**
 * Every server file that touches a finding's paid text either applies the lock
 * or is listed with the reason it need not. The list of files comes from the
 * tree: naming "the three places" by hand is how the recommendations, the
 * protection page and the home page went on sending all of it.
 */
const PAID_TEXT = /\b(aiExplanation|aiSuggestion)(El)?\b/
const APPLIES_LOCK = /\b(lockUnpaidProse|ownerLockedGapIds|withoutPaidProse)\(/
const NEEDS_NO_LOCK: Record<string, string> = {
    "lib/gaps/gap-instance-writer.ts": "writes the rows",
    "lib/services/analysis/policy-analysis-orchestrator.service.ts": "produces the text during a run",
    "lib/wallet/gap-report.ts": "defines the lock and the item type",
    "lib/services/analysis/portfolio-gap-view.ts": "behind the portfolioGapView entitlement, which free does not have",
    "lib/services/compliance.service.ts": "the person's own data export (GDPR Art. 15) is not a plan feature",
    "app/(protected)/wallet/actions.ts": "names the finding on the advisor's opportunity, never returned to the owner",
    "app/(protected)/wallet/[id]/AnalysisCard.tsx": "a client component: it can only show what the server sent it",
}
const unlockedReader = (source: string) => PAID_TEXT.test(source) && !APPLIES_LOCK.test(source)

describe("every door out of the server applies it", () => {
    const files = ["app", "lib"].flatMap((root) =>
        (readdirSync(root, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)).map((f) => join(root, f))
    )

    it("no server file hands over the paid text without the lock", () => {
        expect(files.length).toBeGreaterThan(500)
        const open = files.filter((f) => unlockedReader(readFileSync(f, "utf-8")))
        expect(open.filter((f) => !(f in NEEDS_NO_LOCK))).toEqual([])
        expect(Object.keys(NEEDS_NO_LOCK).filter((f) => !open.includes(f)), "stale exemptions").toEqual([])
    })

    it("probe: a reader without the lock is caught", () => {
        expect(unlockedReader(readFileSync("tests/fixtures/guard-probes/paid-gap-text-unlocked.ts.txt", "utf-8"))).toBe(true)
    })

    // Calling the lock is not applying it: these pin that the locked rows are the ones sent.
    it.each([
        ["app/api/v1/policies/[id]/route.ts", /items: gaps\.map/, /policy\.gapInstances\.map/],
        ["app/api/v1/policies/[id]/gaps/route.ts", /const gaps = await lockUnpaidProse\(liveGaps/, /ordered = orderByProvenance\(liveGaps/],
        ["app/(protected)/wallet/[id]/page.tsx", /lockedIds\.has\(g\.id\) \? withoutPaidProse\(g\)/, /gapReportItems=\{allGapReportItems\}/],
        ["app/(protected)/protection/page.tsx", /const meaning = lockedGaps\.has\(g\.id\) \? null/, /items: gapItems,/],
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
