export const runtime = 'nodejs'

import Link from "next/link"
import { getPlanTableRows } from "@/lib/admin/plan-table"
import { verifyAdminRole } from "@/lib/admin/admin-guard"
import { PlanTable } from "./PlanTable"

export default async function AdminPlansPage() {
    await verifyAdminRole()
    return (
        <div className="max-w-6xl mx-auto px-4 py-8">
            <h1 className="text-3xl font-bold mb-2 text-stone-900 dark:text-stone-100">Manage Plans</h1>
            <p className="text-sm text-stone-500 dark:text-stone-400 mb-8">
                Prices, annual prices, trials, visibility and entitlement limits are live within
                ~5 minutes of saving (usually immediately). Price changes apply to <strong>new checkouts
                only</strong> — current subscribers keep the price they signed up at.
            </p>

            <div className="mb-4 flex gap-4 text-sm font-medium text-primary">
                <Link href="/pricing">View public pricing</Link>
                <Link href="/pricing?audience=agent">View agent pricing</Link>
            </div>
            <PlanTable plans={await getPlanTableRows()} />
        </div>
    )
}
