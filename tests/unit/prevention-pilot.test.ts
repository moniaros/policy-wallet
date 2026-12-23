import { expect, it } from "vitest"
import { preventionPilot } from "@/scripts/prevention-pilot"

it("counts each consenting owner once, for the same first action, through day 30 inclusive", () => {
    const first = { owner: "a", occurrence: "one", kind: "preparation" as const, day: "2026-12-10" }
    const report = { owner: "a", occurrence: "one", day: "2027-01-09", finished: true }
    const summary = preventionPilot([
        { ...first, occurrence: "two", day: "2026-12-11" }, first,
        { ...first, owner: "b", kind: "benefit_use" },
        { ...first, owner: "c", kind: "clarification" },
        { ...first, owner: "d", day: "2026-12-12" }, { ...first, owner: "e" },
    ], [report, report, { ...report, owner: "b", occurrence: "two" },
        { ...report, owner: "b", day: "2027-01-10" }, { ...report, owner: "c", finished: false }],
    "2027-01-10", new Set(["e"]))
    expect(summary).toMatchObject({
        total: { owners: 3, finished: 1, unknown: 1, reportedIncomplete: 1, daysToFinish: [30] },
        benefit_use: { owners: 1, finished: 0, unknown: 1 }, clarification: { reportedIncomplete: 1 },
        preparation: { owners: 1, finished: 1 }, optOuts: 1, immature: 1,
    })
})
