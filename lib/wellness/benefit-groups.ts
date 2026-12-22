import type { CheckupBenefit } from "@/lib/wellness/checkup-benefit"

/** The outcomes that say one sentence about a policy and offer nothing to do. */
export type StatementKind = "unverifiedFalse" | "statedNotIncluded" | "notRecorded" | "expired"

/** Null when the card carries its own evidence and next steps, so it stays a card. */
export function statementKind(benefit: Pick<CheckupBenefit, "state">, value: boolean | null): StatementKind | null {
    switch (benefit.state) {
        case "confirmed_by_document": return null
        case "needs_confirmation": return value === false ? "unverifiedFalse" : null
        case "stated_not_included": return "statedNotIncluded"
        case "expired": return "expired"
        default: return "notRecorded"
    }
}

export type BenefitRow<T> = { kind: null; items: [T] } | { kind: StatementKind; items: T[] }

/**
 * A wallet with several health policies repeated the same bold sentence once per
 * policy, with only the policy's name changing. Policies that share an outcome
 * share the sentence; each still appears by name, in the place its outcome first
 * came up.
 */
export function groupBenefits<T extends { benefit: Pick<CheckupBenefit, "state">; value: boolean | null }>(benefits: T[]): BenefitRow<T>[] {
    const rows: BenefitRow<T>[] = []
    for (const item of benefits) {
        const kind = statementKind(item.benefit, item.value)
        const same = kind === null ? undefined : rows.find((row) => row.kind === kind)
        if (same) (same.items as T[]).push(item)
        else rows.push(kind === null ? { kind: null, items: [item] } : { kind, items: [item] })
    }
    return rows
}
