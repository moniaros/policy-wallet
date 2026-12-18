import type { Details } from "./rules"
import type { Overview } from "./service"

type Benefit = Overview["benefits"][number]
type Row = Overview["records"][number]
type Receipt = Extract<Details, { kind: "receipt" }>
type Identity = Pick<Receipt, "item" | "source" | "period">

export function receiptIdentity(b: Benefit, today: string): Identity {
    return {
        item: b.item.id,
        source: b.item.sourceVersion,
        period: b.item.period?.key ?? b.item.logPeriod?.key ?? today.slice(0, 4),
    }
}

// Existing period totals keep their original key. Each subsequent visit has a stable retry token.
export function receiptKey(d: Identity) {
    return JSON.stringify([d.item, d.period, d.source])
}

export function additionalVisit(row: Pick<Row, "key">, d: Identity) {
    return row.key?.startsWith(receiptKey(d) + "|") ?? false
}

export function matchesUseLog(
    use: { status: string; usedOn: string | null | undefined; sourceVersion: string } | undefined,
    row: Pick<Row, "key">,
    d: Receipt,
) {
    return (
        use?.status === "used" &&
        use.sourceVersion === d.source &&
        (!use.usedOn || d.date === use.usedOn || additionalVisit(row, d))
    )
}

export function matchesUsage(b: Benefit, row: Pick<Row, "key">, d: Receipt) {
    return !b.stale && matchesUseLog({ ...b, sourceVersion: b.item.sourceVersion }, row, d)
}

export function receiptsFor(v: Pick<Overview, "today" | "records">, b: Benefit) {
    const id = receiptIdentity(b, v.today)
    return v.records
        .flatMap((row) => {
            const d = row.details
            if (
                d.kind !== "receipt" ||
                row.policyId !== b.item.policyId ||
                d.item !== id.item ||
                d.source !== id.source ||
                d.period !== id.period
            )
                return []
            return [{ row, details: d, current: matchesUsage(b, row, d) }]
        })
        .sort((a, b) => b.details.date.localeCompare(a.details.date))
}

// An edit replaces its own amount. Reject a replay as another visit even with a new form token.
export function sameVisit(a: Receipt, b: Receipt) {
    const normal = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase()
    return (
        receiptKey(a) === receiptKey(b) &&
        a.date === b.date &&
        a.cents === b.cents &&
        a.currency === b.currency &&
        normal(a.provider) === normal(b.provider) &&
        normal(a.member) === normal(b.member)
    )
}
