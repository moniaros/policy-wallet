// Offline only. Inputs are synthetic, opaque owner/step IDs and Athens calendar
// dates. Use one immutable choice per occurrence, not mutable progress snapshots.
type Kind = "preparation" | "clarification" | "benefit_use"
type Choice = { owner: string; occurrence: string; kind: Kind; day: string }
type Report = { owner: string; occurrence: string; day: string; finished: boolean }

function dayNumber(day: string) {
    const ms = Date.parse(day)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== day)
        throw new Error("Invalid observation date")
    return ms / 86400000
}

export function preventionPilot(choices: Choice[], reports: Report[], asOf: string, withdrawn: ReadonlySet<string>) {
    const cutoff = dayNumber(asOf)
    const cohort = new Map<string, Choice>()
    // Index on first choice, never the first *successful* choice.
    for (const choice of choices) {
        if (dayNumber(choice.day) > cutoff) continue
        const first = cohort.get(choice.owner)
        if (!first || choice.day < first.day || (choice.day === first.day && choice.occurrence < first.occurrence))
            cohort.set(choice.owner, choice)
    }
    const group = () => ({ owners: 0, finished: 0, unknown: 0, reportedIncomplete: 0, daysToFinish: [] as number[] })
    const summary = { optOuts: 0, immature: 0, total: group(), preparation: group(), clarification: group(), benefit_use: group() }
    for (const choice of cohort.values()) {
        if (withdrawn.has(choice.owner)) { summary.optOuts++; continue }
        const start = dayNumber(choice.day)
        if (start + 30 > cutoff) { summary.immature++; continue }
        const followup = reports.filter(r => r.owner === choice.owner && r.occurrence === choice.occurrence &&
            dayNumber(r.day) >= start && dayNumber(r.day) <= start + 30)
        const times = followup.filter(r => r.finished).map(r => dayNumber(r.day) - start)
        for (const bucket of [summary.total, summary[choice.kind]]) {
            bucket.owners++
            if (times.length) {
                bucket.finished++
                bucket.daysToFinish.push(Math.min(...times))
            } else if (followup.length) bucket.reportedIncomplete++
            else bucket.unknown++
        }
    }
    return summary
}
