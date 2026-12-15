import { redirect } from "next/navigation"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { isAgentRole } from "@/lib/auth/require-agent"
import { visibleRenewalPolicies } from "@/lib/agent/renewal-access"
import { compareTerms, reviewWindow } from "@/lib/agent/renewal-review"
import { db } from "@/lib/db"
import { displayInsurerName, displayPersonName, displayPolicyNumber } from "@/lib/wallet/policy-identity"
import { ReviewClient } from "./ReviewClient"

const size = 25
export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ period?: string; page?: string }> }) {
    const { dbUser } = await getAuthenticatedUser()
    if (!isAgentRole(dbUser.roles)) redirect("/dashboard")
    const query = await searchParams
    const where = await visibleRenewalPolicies(dbUser)
    // Read the denormalized lifecycle date for the book. Load extraction
    // caches for just the requested page, reapplying the same access rule.
    const book = await db.policy.findMany({
        where, select: { id: true, coverageEndDate: true },
        orderBy: [{ coverageEndDate: "asc" }, { id: "asc" }],
    })
    const now = new Date()
    const groups = { due: [] as string[], unknown: [] as string[], past: [] as string[], later: [] as string[] }
    for (const policy of book) groups[reviewWindow(policy.coverageEndDate, now)].push(policy.id)
    groups.past.reverse()
    const periods = Object.keys(groups) as (keyof typeof groups)[]
    const period = periods.find(k => k === query.period) ?? periods.find(k => groups[k].length) ?? "due"
    const pages = Math.max(1, Math.ceil(groups[period].length / size))
    const page = Math.max(1, Math.min(pages, Math.floor(Number(query.page)) || 1))
    const ids = groups[period].slice((page - 1) * size, page * size)
    const policies = ids.length ? await db.policy.findMany({
        where: { ...where, id: { in: ids } },
        select: {
            id: true, policyNumber: true, insurerName: true, lineOfBusiness: true,
            owner: { select: { id: true, name: true } }, coverageEndDate: true,
            documents: {
                where: { supersededById: null, OR: [{ validationStatus: null }, { validationStatus: "validated" }] },
                select: { id: true, uploadedAt: true, effectiveFrom: true, documentKind: true, extractionCache: true },
            },
        },
    }) : []
    const rows = policies.sort((a,b) => ids.indexOf(a.id) - ids.indexOf(b.id)).map(p => ({
        id: p.id, number: displayPolicyNumber(p.policyNumber), insurer: displayInsurerName(p.insurerName),
        customerId: p.owner.id, customer: displayPersonName(p.owner.name), branch: p.lineOfBusiness,
        expiry: p.coverageEndDate?.toISOString() ?? null, comparison: compareTerms(p.documents),
    }))
    return <ReviewClient key={period + page} rows={rows} page={page} pages={pages} period={period}
        counts={{ due: groups.due.length, past: groups.past.length, unknown: groups.unknown.length, later: groups.later.length }} />
}
