import { db } from "@/lib/db"
import { formatEur } from "@/lib/pricing/pricing-view-model"

// Both callers verify the admin role. Read uncached rows, including retired
// and legacy plans, and serialize only the fields displayed in the table.
export async function getPlanTableRows() {
    const rows = await db.plan.findMany({
        select: {
            id: true, displayName: true, planType: true, tierKey: true,
            price: true, annualPrice: true, trialDays: true,
            isActive: true, isPublic: true, version: true,
        },
        orderBy: [{ planType: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
    })
    return rows.map(row => ({
        ...row,
        price: formatEur(Number(row.price)),
        annualPrice: row.annualPrice == null ? "—" : formatEur(Number(row.annualPrice)),
    }))
}

export type PlanTableRows = Awaited<ReturnType<typeof getPlanTableRows>>
