import { pageTitle } from "@/lib/i18n/page-title"
import { digestHtml } from "@/lib/services/agent-portfolio-digest"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { isChannelSuppressed } from "@/lib/notifications/dispatch"
import { startOfAthensDay } from "@/lib/policy-status"
import { redirect } from "next/navigation"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { isAgentRole } from "@/lib/auth/require-agent"
import { getPolicyAccess } from "@/lib/policy-access"
import { compareTerms, unreadTerms, reviewWindow } from "@/lib/agent/renewal-review"
import { loadPortfolio, reviewDocuments } from "@/lib/agent/portfolio-data"
import { revenueProtection } from "@/lib/agent/portfolio"
import { eligibleReviewers } from "@/lib/agent/review-tasks"
import { db } from "@/lib/db"
import { resolveAgentEntitlements } from "@/lib/subscription-entitlements"
import { displayInsurerName, displayPersonName, displayPolicyNumber } from "@/lib/wallet/policy-identity"
import { ReviewClient } from "./ReviewClient"
import { PortfolioOverview } from "./PortfolioOverview"

export const generateMetadata = pageTitle((t) => t.nav.renewals)
export const maxDuration = 120
const size = 25
export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ period?: string; page?: string; focus?: string }> }) {
    const { dbUser } = await getAuthenticatedUser()
    if (!isAgentRole(dbUser.roles)) redirect("/dashboard")
    const query = await searchParams
    const { limits, isPaid } = await resolveAgentEntitlements(dbUser.id)
    const now = new Date()
    const [{ where, book, tasks, summary }, profile, suppressed] = await Promise.all([
        loadPortfolio(dbUser, now, limits.commissionTracking),
        limits.commissionTracking ? db.agentProfile.findUnique({ where: { userId: dbUser.id }, select: { commissionRates: true } }) : null,
        query.focus ? false : isChannelSuppressed(dbUser.id, "weekly_digest", "email"),
    ])
    const revenue = limits.commissionTracking ? revenueProtection(book, profile?.commissionRates as Record<string, number> | null, now) : null
    const labels = new Map(book.map(p => [p.id, [displayInsurerName(p.insurerName), displayPolicyNumber(p.policyNumber)].filter(Boolean).join(" · ")]))
    const groups = { due: [] as string[], unknown: [] as string[], past: [] as string[], later: [] as string[] }
    for (const policy of book) groups[reviewWindow(policy.coverageEndDate, now)].push(policy.id)
    groups.past.reverse()
    const periods = Object.keys(groups) as (keyof typeof groups)[]
    const period = periods.find(k => groups[k].includes(query.focus ?? "")) ??
        periods.find(k => k === query.period) ?? periods.find(k => groups[k].length) ?? "due"
    const pages = Math.max(1, Math.ceil(groups[period].length / size))
    const page = Math.max(1, Math.min(pages, Math.floor(Number(query.page)) || 1))
    const ids = query.focus ? groups[period].filter(id => id === query.focus) : groups[period].slice((page - 1) * size, page * size)
    const [policies, reviewers] = await Promise.all([
        ids.length ? db.policy.findMany({
            where: { ...where, id: { in: ids } },
            select: {
                id: true, policyNumber: true, insurerName: true, lineOfBusiness: true,
                owner: { select: { id: true, name: true } }, coverageEndDate: true, documents: reviewDocuments,
            },
        }) : [],
        eligibleReviewers(dbUser.id, limits.teamMembers, ids),
    ])
    const readable = new Set(await Promise.all(policies.filter(p => isPaid && unreadTerms(p.documents).length)
        .map(async p => (await getPolicyAccess(p.id, dbUser)).canAnalyze ? p.id : null)))
    const rows = policies.sort((a,b) => ids.indexOf(a.id) - ids.indexOf(b.id)).map(p => ({
        id: p.id, number: displayPolicyNumber(p.policyNumber), insurer: displayInsurerName(p.insurerName),
        customerId: p.owner.id, customer: displayPersonName(p.owner.name), branch: p.lineOfBusiness,
        expiry: p.coverageEndDate?.toISOString() ?? null, comparison: compareTerms(p.documents, p.policyNumber),
        workflow: {
            canRead: readable.has(p.id),
            reviewers: reviewers.filter(m => m.ids.includes(p.id)).map(({ id, name }) => ({ id, name })),
            tasks: tasks.filter(task => task.policyId === p.id), report: limits.brandedReport,
        },
    }))
    const pending = tasks.filter(task => !task.done).map(task => ({ ...task, late: !!task.due && new Date(task.due) < startOfAthensDay(now) }))
    return <ReviewClient key={query.focus || period + page} rows={rows} page={page} pages={query.focus ? 1 : pages}
        focused={!!query.focus} period={period}
        counts={{ due: groups.due.length, past: groups.past.length, unknown: groups.unknown.length, later: groups.later.length }}>
        {!query.focus && <PortfolioOverview suppressed={suppressed} preview={digestHtml(summary, resolveUserLanguage(dbUser.preferredLanguage))} revenue={revenue} digest={summary} pending={pending}
            labels={Object.fromEntries([...pending.map(t => t.policyId), ...(revenue?.totals ?? []).flatMap(t => t.top.map(p => p.id))].map(id => [id, labels.get(id) ?? ""]))}/>}
    </ReviewClient>
}
