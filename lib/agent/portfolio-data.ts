import { db } from "@/lib/db"
import { startOfAthensMonth, startOfAthensDay } from "@/lib/policy-status"
import { visibleRenewalPolicies } from "./renewal-access"
import { loadReviewTasks } from "./review-tasks"
import { portfolioDigest } from "./portfolio"

export const reviewDocuments = {
    where: { supersededById: null, OR: [{ validationStatus: null }, { validationStatus: "validated" }] },
    select: { id: true, uploadedAt: true, effectiveFrom: true, documentKind: true, extractionCache: true },
}

export async function loadPortfolio(user: { id: string; roles: string | null }, now: Date, prices: boolean) {
    const where = await visibleRenewalPolicies(user)
    const book = await db.policy.findMany({
        where,
        select: {
            id: true, coverageEndDate: true,
            ownerUserId: prices, insurerName: true, policyNumber: true, lineOfBusiness: prices,
            premiumAmount: prices, premiumCurrency: prices,
            renewals: {
                where: { agentUserId: user.id, OR: [
                    { policyEndDate: { gte: startOfAthensDay(now) } },
                    { outcomeAt: { gte: startOfAthensMonth(now) } },
                ] },
                select: { policyEndDate: true, status: true, outcome: true, outcomeAt: true },
            },
        },
        orderBy: [{ coverageEndDate: "asc" }, { id: "asc" }],
    })
    const tasks = await loadReviewTasks(user.id, book)
    const followUps = tasks.flatMap(task => task.assignedToMe && !task.done && task.due ? [new Date(task.due)] : [])
    return { where, book, tasks, summary: portfolioDigest(book, followUps, now) }
}
