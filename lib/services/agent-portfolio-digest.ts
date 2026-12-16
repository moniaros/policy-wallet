import { db } from "@/lib/db"
import { getBaseEmailTemplate } from "@/lib/email/templates/base-template"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { workflowCopy } from "@/lib/i18n/review-workflow"
import { emit, isChannelSuppressed } from "@/lib/notifications/dispatch"
import { getSiteOrigin } from "@/lib/seo/site"
import { loadPortfolio } from "@/lib/agent/portfolio-data"
import type { portfolioDigest } from "@/lib/agent/portfolio"

type Digest = ReturnType<typeof portfolioDigest>
export function digestMessage(summary: Digest, lang: "el" | "en") {
    const t = workflowCopy[lang]
    return [t.due + " · " + summary.due, t.soon + " · " + summary.urgent,
        t.next + " · " + summary.followUps, t.missing + " · " + summary.missing]
}

export function digestHtml(summary: Digest, lang: "el" | "en") {
    const t = workflowCopy[lang]
    const lines = digestMessage(summary, lang)
    return getBaseEmailTemplate(`<h2>${t.digest}</h2><p>${lines.join("<br>")}</p>
        <a href="${getSiteOrigin()}/renewals/review">${t.open}</a>`, lang)
}

// The existing Monday job supplies the Athens week and active-account cutoff.
// No client identifiers, policy numbers or financial figures leave the app.
export async function runAgentDigest(now: Date, week: string, since: Date) {
    const result = { emailsSent: 0, errors: 0, skipped: 0 }
    const agents = await db.user.findMany({
        where: { roles: { contains: "agent" }, emailVerified: { not: null }, lastActiveAt: { gte: since } },
        select: { id: true, roles: true, preferredLanguage: true, email: true }, take: 5000,
    })
    for (const agent of agents) {
        if (!agent.roles?.split(",").some(role => role.trim() === "agent")) continue
        try {
            if (agent.email.endsWith("@phone.policywallet.local") || await isChannelSuppressed(agent.id, "weekly_digest", "email")) {
                result.skipped++
                continue
            }
            const { summary } = await loadPortfolio(agent, now, false)
            if (!summary.due && !summary.followUps && !summary.missing) {
                result.skipped++
                continue
            }
            const lang = resolveUserLanguage(agent.preferredLanguage)
            const t = workflowCopy[lang]
            const html = digestHtml(summary, lang)
            const sent = await emit({
                event: "weekly_digest", userId: agent.id, only: ["email"],
                dedupeKey: `agent_portfolio:${week}`,
                title: { el: workflowCopy.el.digest, en: workflowCopy.en.digest },
                message: { el: digestMessage(summary, "el").join(". "), en: digestMessage(summary, "en").join(". ") },
                content: { email: { subject: t.digest, html } },
            })
            if (sent.delivered.includes("email")) result.emailsSent++
            else if (sent.failed.length) result.errors++
            else result.skipped++
        } catch {
            result.errors++
        }
    }
    return result
}
