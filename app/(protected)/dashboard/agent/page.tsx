import { pageTitle } from "@/lib/i18n/page-title"
import { Inbox } from "../../review/Packets"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { isAgentVerified } from "@/lib/agent/verification"
export const runtime = "nodejs"

import { redirect } from "next/navigation"
import { formatDate } from "@/lib/i18n/format"
import { getActivityFeed } from "../../activity/actions"
import { DashboardClient } from "../DashboardClient"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { latestContract } from "@/lib/billing/latest-contract"
import { PaymentFailedNotice } from "@/components/monetization/PaymentFailedNotice"
import { carriedAgentPlan } from "@/lib/pricing/carried-agent-plan"
import { CarriedAgentPlanCard } from "@/components/monetization/CarriedAgentPlanCard"
import { cookies } from "next/headers"
import { ACTIVE_ROLE_COOKIE } from "@/lib/auth/active-role"
import { resolveActiveRole } from "@/lib/auth/role-routing"
import { resolveAgentEntitlements } from "@/lib/subscription-entitlements"
import { isUnauthoredBranch } from "@/lib/gaps/assessment-coverage"
import { classifyUrgencyTier } from "@/lib/agent/format"
import { db as prisma } from "@/lib/db"
import { computeAgentBookRevenue, MAX_PLAUSIBLE_ANNUAL_PREMIUM } from "@/lib/agent/revenue"
import { currentTaskLabels } from "@/lib/agent/review-tasks"
import { currentRenewalTasks } from "@/lib/agent/renewal-tasks"
import { commissionOn } from "@/lib/agent/commission"
import { OPEN_GAP_STATUSES } from "@/lib/wallet/gap-status"
import { resolvePolicyLifecycle } from "@/lib/policy-status"
import { getAgentPortalData } from "@/lib/services/agent-portal.service"
import { getAgentPolicyVisibilityWhere, getVisiblePolicyCountsByOwner, liveAgentRelationshipsWhere } from "@/lib/agent-visibility"
import { CUSTOMER_IDENTITY_SIGNAL, agentMaySeeCustomerIdentity, presentCustomerIdentity } from "@/lib/agent-consent"
import type { AgentDashboardData, ActionQueueItem, ClientCardData, GapsSummary, CrossSellOpportunityItem } from "@/components/agent/types"
import { calendarDaysUntil, startOfAthensDay, endOfAthensDay } from "@/lib/policy-status"
import { excludeUnderReview } from "@/lib/gaps/provenance"
import { readLiveGapRows } from "@/lib/gaps/gap-rows"

export const generateMetadata = pageTitle((t) => t.nav.dashboard)

export default async function DashboardPage() {
    const { dbUser, supabaseUser } = await getAuthenticatedUser()
    const role = resolveActiveRole(dbUser.roles, (await cookies()).get(ACTIVE_ROLE_COOKIE)?.value)

    if (role !== "agent") {
        redirect(role === "admin" ? "/admin/dashboard" : "/dashboard")
    }

    const agentId = dbUser.id

    // Resolve agent tier
    const agentEntitlements = await resolveAgentEntitlements(agentId)
    const agentTier = agentEntitlements.tier
    const contract = agentTier === "agent_free" ? await latestContract(agentId, "agent") : null
    const carriedPlan = agentTier === "agent_free" && !contract
        ? carriedAgentPlan(supabaseUser.user_metadata?.selected_plan, supabaseUser.user_metadata?.selected_billing)
        : null

    // Day boundaries for the agent's own pending-task widget (due today +
    // overdue). Computed here so the task query can join the parallel batch.
    // The agent's day, not the server's. setHours is midnight in the RUNTIME
    // zone — UTC on Vercel — so between midnight and 03:00 Athens the widget was
    // a day behind: a task due today counted as upcoming, and yesterday's tasks
    // still showed as due today.
    const startOfToday = startOfAthensDay(new Date())
    const endOfToday = endOfAthensDay(new Date())

    // What this agent may see: policies they uploaded PLUS policies the owner
    // explicitly granted them. This query used to filter on createdByUserId
    // alone, so a policy shared with the agent by its owner was invisible to
    // every widget fed from it — the action queue skipped its renewal, the KPIs
    // and portfolio health under-counted it, and the queue told the agent the
    // client had "no policies linked yet" while the client's own page listed it.
    // getVisiblePolicyCountsByOwner (below) and the gaps query already resolved
    // visibility this way; this is the same rule, applied consistently.
    const policyVisibilityWhere = await getAgentPolicyVisibilityWhere(agentId)

    // Fetch policies and customers
    const [policies, relationships, opportunities, agentProfile, analysisRunCount, taskCandidates] = await Promise.all([
        prisma.policy.findMany({
            where: policyVisibilityWhere,
            // policyNumber/insurerName/acordData feed resolvePolicyLifecycle — the
            // real end date lives in the extracted envelope, not the endDate column.
            select: {
                id: true,
                premiumAmount: true,
                endDate: true,
                status: true,
                ownerUserId: true,
                lineOfBusiness: true,
                policyNumber: true,
                insurerName: true,
                acordData: true,
            },
        }),
        prisma.customerRelationship.findMany({
            // The live set only. An ended relationship (a removed client, an
            // erased account shown as "Deleted User") is not in the book.
            where: liveAgentRelationshipsWhere(agentId),
            include: {
                // termsVersionAccepted is the signal of the identity
                // rule (lib/agent-consent) — never serialized to the client.
                customer: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        image: true,
                        phoneNumber: true,
                        ...CUSTOMER_IDENTITY_SIGNAL,
                    },
                },
            },
        }),
        prisma.opportunity.findMany({
            where: { ownerAgentUserId: agentId },
            // customer name/id (via the relationship) feeds the cross-sell widget;
            // the money/lob fields feed both commissionPipeline and cross-sell.
            select: {
                id: true,
                status: true,
                estimatedPremium: true,
                estimatedCommission: true,
                wonPremium: true,
                lineOfBusiness: true,
                // MEDIC qualification-health tile inputs.
                medicScore: true,
                medic: true,
                relationship: { select: { customer: { select: { id: true, name: true } } } },
            },
        }),
        // commissionRates feeds Revenue Pulse; the other fields drive the
        // getting-started checklist's profile/license/commission signals.
        prisma.agentProfile.findUnique({
            where: { userId: agentId },
            select: {
                commissionRates: true,
                agencyName: true,
                phone: true,
                logoUrl: true,
                brandColor: true,
                licenseNumber: true,
                verificationStatus: true,
                documents: true,
            },
        }),
        // hasAnalysis: has the agent ever initiated an AI analysis? (run.userId —
        // the same signal the analysis-quota gate counts, covering both their own
        // uploads and grant-shared customer policies).
        prisma.policyAnalysisRun.count({ where: { userId: agentId } }),
        // The agent's OWN pending tasks that are due today or overdue
        // (userTask.userId === agentId). Bounded to the soonest 5.
        prisma.userTask.findMany({
            where: { userId: agentId, status: "pending", dueDate: { lte: endOfToday } },
            orderBy: { dueDate: "asc" },
            // More than the five shown: stale renewal tasks drop out below.
            take: 50,
            select: { id: true, title: true, dueDate: true, priority: true, type: true, actionUrl: true, creatorUserId: true },
        }),
    ])

    const taskLabels = await currentTaskLabels(dbUser, taskCandidates)
    const lang = resolveUserLanguage(dbUser.preferredLanguage)
    const renewalTasks = await currentRenewalTasks(dbUser, taskCandidates, lang)
    const agentTasks = taskCandidates
        .filter(t => t.type === "renewal" ? renewalTasks.has(t.id) : t.type !== "renewal_review" || taskLabels.has(t.id))
        .map(t => {
            const renewal = renewalTasks.get(t.id)
            return {
                ...t,
                title: renewal?.title ?? [t.title, taskLabels.get(t.id)].filter(Boolean).join(" · "),
                dueDate: renewal?.dueDate ?? t.dueDate,
                priority: renewal?.priority ?? t.priority,
                policyId: renewal?.policyId ?? null,
                href: renewal?.href ?? null,
                clientPhone: renewal?.customerPhone ?? null,
            }
        })
        .slice(0, 5)

    // Real per-line commission rates the agent configured on /commissions — the
    // Revenue Pulse used to invent a flat 15% (and call premium/12 "revenue").
    const commissionRates = (agentProfile?.commissionRates as Record<string, number> | null) ?? {}

    // ── Identity consent (lib/agent-consent) ─────────────────────
    // Visible-policy counts feed both the identity rule and the protection-
    // score privacy gate below. Every customer name/avatar this page emits
    // goes through presentName/presentCustomerIdentity — an unconsented real
    // account shows the email the agent typed, never its real name.
    // No .catch fallback: silently zeroing the counts would mask every name
    // and score on a transient DB error while the page renders "successfully".
    // Fail the render loudly, like the other consent-gated surfaces do.
    const visiblePolicyCounts = await getVisiblePolicyCountsByOwner(
        agentId,
        relationships.map((r) => r.policyholderUserId)
    )
    const relByCustomerId = new Map(relationships.map((r) => [r.customer.id, r]))
    const presentName = (customerId: string | null | undefined, fallback = "Client") => {
        const rel = customerId ? relByCustomerId.get(customerId) : undefined
        if (!rel) return fallback
        return presentCustomerIdentity(
            rel,
            rel.customer,
            visiblePolicyCounts.get(rel.policyholderUserId) ?? 0
        ).name
    }

    // The number follows the same rule as the name it belongs to.
    const presentPhone = (customerId: string) => {
        const rel = relByCustomerId.get(customerId)
        return rel && agentMaySeeCustomerIdentity(rel, rel.customer, visiblePolicyCounts.get(rel.policyholderUserId) ?? 0)
            ? rel.customer.phoneNumber
            : null
    }

    const totalPolicies = policies.length
    // In-force book revenue, DEDUPED by policy number (re-uploads of the same
    // policy are one exposure, not three) and guarded against mis-extracted
    // premiums (a sum-insured captured as premiumAmount). Without this, three
    // duplicate uploads tripled the premium total and MRR. See
    // computeAgentBookRevenue.
    const bookRevenue = computeAgentBookRevenue(policies, commissionRates)
    const totalPremium = bookRevenue.dedupedPremium

    const customersNow = relationships.length

    // Agent commission on the open pipeline, using the agent's real per-line
    // rates (mirrors /commissions' totalEstimated) — respecting any
    // per-opportunity estimatedCommission the system already stored.
    const commissionPipeline = opportunities
        .filter((o) => o.status !== "won" && o.status !== "lost")
        .reduce((sum, o) => sum + Number(o.estimatedCommission ?? commissionOn(commissionRates, o.lineOfBusiness, Number(o.estimatedPremium ?? 0))), 0)

    // ── Cross-sell opportunities (Pro+) ────────────────────────────
    // Read the ALREADY-PERSISTED cross-sell opportunity rows — never re-run the
    // bulk cross-sell engine on a dashboard load (that re-analyses every
    // customer). Cross-sell rows are the only opportunities the system prices
    // (estimatedCommission set); gap-request opportunities carry none, so a
    // positive estimatedCommission on an open/contacted row cleanly isolates
    // them. Server-gated on crossSellIntelligence: below-Pro agents get an empty
    // list (no data to un-blur), mirroring the pipelineAnalytics gate below.
    const crossSellOpportunities: CrossSellOpportunityItem[] = agentEntitlements.limits.crossSellIntelligence
        ? opportunities
            .filter((o) =>
                (o.status === "open" || o.status === "contacted") &&
                Boolean(o.lineOfBusiness)
            )
            .map((o) => ({
                id: o.id,
                customerId: o.relationship?.customer?.id ?? "",
                customerName: presentName(o.relationship?.customer?.id),
                lineOfBusiness: o.lineOfBusiness as string,
                estimatedCommission: Number(o.estimatedCommission ?? 0),
            }))
            .sort((a, b) => b.estimatedCommission - a.estimatedCommission)
            .slice(0, 5)
        : []

    // Estimated MONTHLY commission income from the in-force book (deduped +
    // guarded above) — the agent's actual recurring revenue, not premium / 12.
    const monthlyCommission = bookRevenue.monthlyCommission

    // Resolve the REAL end date per policy (renewal history → extracted
    // envelope → column) — the raw endDate column is placeholder-prone, so
    // renewal/expiry detection must use the lifecycle date, matching insights
    // and the portal. Null = unknown duration → not treated as due/expiring.
    const now = new Date()
    const resolvedEndByPolicy = new Map(policies.map((p) => [p.id, resolvePolicyLifecycle(p, now).endDate]))

    // Renewals due this month
    // To the END of the last day: cover that stops on the 31st is due this month.
    const endOfMonth = endOfAthensDay(new Date(now.getFullYear(), now.getMonth() + 1, 0, 12))
    const renewalsDue = policies.filter((p) => {
        const end = resolvedEndByPolicy.get(p.id)
        return Boolean(end && end >= now && end <= endOfMonth)
    })

    // Index the book once so every section below is a Map/Set lookup instead
    // of a repeated linear scan — this page used to do O(P·R)/O(R·P)/O(P·G) JS
    // joins (find/filter/some inside loops), which explode on a large book.
    const relByPolicyholder = new Map(relationships.map((r) => [r.policyholderUserId, r]))
    const policiesByOwner = new Map<string, typeof policies>()
    for (const p of policies) {
        const arr = policiesByOwner.get(p.ownerUserId)
        if (arr) arr.push(p)
        else policiesByOwner.set(p.ownerUserId, [p])
    }

    // ── Action Queue ──────────────────────────────────────────────
    const actionQueue: ActionQueueItem[] = []

    // Expiring policies (next 30 days)
    const thirtyDaysFromNow = new Date()
    thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30)
    for (const policy of policies) {
        const endDate = resolvedEndByPolicy.get(policy.id)
        if (!endDate) continue
        if (endDate >= now && endDate <= thirtyDaysFromNow) {
            const ownerRel = relByPolicyholder.get(policy.ownerUserId)
            const lobLabel = policy.lineOfBusiness || "Policy"
            // Commission at stake if this renewal lapses = renewal premium ×
            // the agent's per-line rate. Guard mis-extractions (a sum-insured
            // captured as premium) the same way the book-revenue figure does —
            // an implausible premium yields no revenue-at-risk, not a bogus one.
            const premium = Number(policy.premiumAmount ?? 0)
            const revenueAtRisk = Number.isFinite(premium) && premium > 0 && premium <= MAX_PLAUSIBLE_ANNUAL_PREMIUM
                ? commissionOn(commissionRates, policy.lineOfBusiness, premium)
                : undefined
            actionQueue.push({
                id: `expiring-${policy.id}`,
                type: "expiring_policy",
                clientId: ownerRel?.customer.id || policy.ownerUserId,
                clientName: presentName(ownerRel?.customer.id),
                clientPhone: ownerRel ? presentPhone(ownerRel.customer.id) : null,
                // Athens-pinned via the shared formatter; a bare call resolves
                // against the runtime zone (UTC on Vercel) and dated a policy
                // ending at Athens midnight to the previous day.
                description: `${lobLabel} expires ${formatDate(endDate, "el")}`,
                // The card localizes from this + dueDate; `description` above is
                // only a fallback (see ActionQueueItem).
                lineOfBusiness: policy.lineOfBusiness,
                dueDate: endDate.toISOString(),
                urgency: calendarDaysUntil(endDate, now) <= 7 ? "high" : "medium",
                oneTapAction: "renew",
                policyId: policy.id,
                revenueAtRisk,
            })
        }
    }

    // Clients with no policies
    for (const rel of relationships) {
        const clientPolicies = policiesByOwner.get(rel.policyholderUserId) ?? []
        if (clientPolicies.length === 0 && rel.status === "active") {
            actionQueue.push({
                id: `incomplete-${rel.id}`,
                type: "incomplete_profile",
                clientId: rel.customer.id,
                clientName: presentName(rel.customer.id),
                clientPhone: presentPhone(rel.customer.id),
                description: "No policies linked yet",
                // Nothing is due: a made-up "now" read «Μόλις τώρα» on every row.
                dueDate: "",
                urgency: "low",
                oneTapAction: "complete_profile",
            })
        }
    }

    // Composite sort: urgency tier first (keep the "act now" ordering
    // interpretable), then revenue-at-risk descending WITHIN a tier so the
    // high-urgency-high-commission renewals rise to the top. Items with no
    // revenue-at-risk (incomplete profiles) fall to the back of their tier.
    // This urgency is DAYS TO EXPIRY (line 287) and profile completeness —
    // never a finding's severity (PW-TRANSPARENCY-02 B1 exempts it by name).
    const urgencyOrder = { high: 0, medium: 1, low: 2 }
    actionQueue.sort((a, b) => {
        const tier = urgencyOrder[a.urgency] - urgencyOrder[b.urgency]
        if (tier !== 0) return tier
        return (b.revenueAtRisk ?? 0) - (a.revenueAtRisk ?? 0)
    })

    // Total agent commission riding on the queued renewals — surfaced as
    // "€X in renewals at risk" in the Action Queue header.
    const revenueAtRiskTotal = actionQueue.reduce((sum, i) => sum + (i.revenueAtRisk ?? 0), 0)

    // ── Revenue Metrics ───────────────────────────────────────────
    // The Revenue Pulse card is a paid entitlement (pipelineAnalytics, Starter+).
    // The AgentPlanGate blur was cosmetic — the real figures still shipped in the
    // free agent's payload. Withhold them server-side: below-tier agents get a
    // zeroed shape (same type) behind the upgrade gate, no real data to un-blur.
    const revenue = agentEntitlements.limits.pipelineAnalytics
        ? {
            mrr: monthlyCommission,
            renewalsDueThisMonth: renewalsDue.length,
            renewalsDueAmount: renewalsDue.reduce((sum, p) => sum + Number(p.premiumAmount || 0), 0),
            commissionPipeline,
        }
        : { mrr: 0, renewalsDueThisMonth: 0, renewalsDueAmount: 0, commissionPipeline: 0 }

    // ── Portfolio Health ───────────────────────────────────────────
    // Same visibility rule as the policy query above and as gapsVisibilityWhere
    // further down. Provenance (B3): findings still under review are never
    // counted in a summary, so this counts the CLASSIFIED open findings per policy.
    // One DISCLOSED read: the classified rows are the headline count (B3, D-B1); the under-review
    // rows are a separate labelled figure per client — the customer's home shows it, the agent's
    // card now does too (PW-BRIDGE-01 A-02).
    const gapRows = await readLiveGapRows({ scope: "disclosed",
        where: { policy: policyVisibilityWhere },
        select: { policyId: true, definition: { select: { slug: true } } },
    })
    const gapCountByPolicy = new Map<string, number>()
    // W2-02: the headline counts only findings the document confirmed (`gap`);
    // a finding below its evidence floor joins the under-review figure — the
    // same disclosed, never-summarised treatment, for a different reason.
    for (const row of excludeUnderReview(gapRows, (r) => r.definition?.slug ?? null)) {
        if (row.policyId && row.evidence === "gap") gapCountByPolicy.set(row.policyId, (gapCountByPolicy.get(row.policyId) ?? 0) + 1)
    }
    const underReviewByPolicy = new Map<string, number>()
    for (const row of gapRows) {
        if ((row.provenance === "under_review" || row.evidence !== "gap") && row.policyId) underReviewByPolicy.set(row.policyId, (underReviewByPolicy.get(row.policyId) ?? 0) + 1)
    }
    for (const policy of policies) {
        const count = underReviewByPolicy.get(policy.id)
        const relation = relByPolicyholder.get(policy.ownerUserId)
        if (!count || !relation) continue
        actionQueue.push({ id: `review-${policy.id}`, type: 'finding_review', clientId: relation.customer.id,
            clientName: presentName(relation.customer.id), clientPhone: presentPhone(relation.customer.id), description: '', dueDate: '', urgency: 'medium',
            oneTapAction: 'review_findings', policyId: policy.id, findingCount: count })
    }
    // A renewal already in the queue as an expiring policy is one job, not two.
    const queuedPolicies = new Set(actionQueue.filter((i) => i.type === "expiring_policy").map((i) => i.policyId))
    for (const task of agentTasks) {
        if (task.policyId && queuedPolicies.has(task.policyId)) continue
        actionQueue.push({ id: `task-${task.id}`, type: 'follow_up', clientId: '', clientName: '', description: task.title,
            dueDate: task.dueDate?.toISOString() ?? '', urgency: task.dueDate && task.dueDate < startOfToday ? 'high' : 'medium',
            oneTapAction: 'open_task', taskId: task.id, href: task.href ?? undefined, clientPhone: task.clientPhone })
    }
    // Operational urgency and real deadlines decide order; revenue does not hide customer work.
    actionQueue.sort((a, b) => urgencyOrder[a.urgency] - urgencyOrder[b.urgency]
        || (a.dueDate ? Date.parse(a.dueDate) : Infinity) - (b.dueDate ? Date.parse(b.dueDate) : Infinity)
        || a.id.localeCompare(b.id))

    // Intersect with the CURRENT client set: a policy whose owner is no longer a
    // relationship (orphaned / uploaded for a non-client) must not push the
    // numerator past customersNow → the percentages below could exceed 100%.
    const clientsWithGaps = new Set(
        policies
            .filter((p) => gapCountByPolicy.has(p.id) && relByPolicyholder.has(p.ownerUserId))
            .map((p) => p.ownerUserId)
    )
    const clientsWithPolicies = new Set(
        policies.filter((p) => relByPolicyholder.has(p.ownerUserId)).map((p) => p.ownerUserId)
    )
    const activeRelationships = relationships.filter((r) => r.status === "active")

    // Qualification health over the open pipeline (MEDIC blueprint §F tile).
    const { computeQualificationHealth } = await import("@/lib/medic/portfolio")
    const qualificationHealth = computeQualificationHealth(
        opportunities.map((o) => ({
            status: o.status,
            estimatedPremium: o.estimatedPremium ? Number(o.estimatedPremium) : null,
            medicScore: o.medicScore ?? null,
            medic: o.medic,
        }))
    )

    const portfolioHealth = {
        customersWithGaps: clientsWithGaps.size,
        customersWithPolicies: clientsWithPolicies.size,
        customersWithPendingFindings: new Set(policies.filter(p => underReviewByPolicy.has(p.id) && relByPolicyholder.has(p.ownerUserId)).map(p => p.ownerUserId)).size,
        totalClients: customersNow,
        coverageGapPercent: customersNow > 0
            ? Math.round((clientsWithGaps.size / customersNow) * 100)
            : 0,
        completeProfilePercent: customersNow > 0
            ? Math.round((clientsWithPolicies.size / customersNow) * 100)
            : 0,
        atRiskCount: actionQueue.filter((i) => i.urgency === "high").length,
        qualification: qualificationHealth,
    }

    // The per-customer protection score used to be fetched here and put on the
    // wire; nothing has rendered it since B1.7 (PW-TRANSPARENCY-02). One DB
    // round-trip per dashboard load, feeding nothing — removed (PW-BRIDGE-01 A-11).

    // ── Clients by Urgency ────────────────────────────────────────
    const clientsByUrgency: AgentDashboardData["clientsByUrgency"] = {
        needs_attention: [],
        on_track: [],
        inactive: [],
    }

    const actionsByClient = new Map<string, ActionQueueItem[]>()
    for (const a of actionQueue) {
        const arr = actionsByClient.get(a.clientId)
        if (arr) arr.push(a)
        else actionsByClient.set(a.clientId, [a])
    }

    for (const rel of relationships) {
        const clientPolicies = policiesByOwner.get(rel.policyholderUserId) ?? []
        const clientGaps = clientPolicies.reduce((sum, p) => sum + (gapCountByPolicy.get(p.id) ?? 0), 0)
        const clientUnderReview = clientPolicies.reduce((sum, p) => sum + (underReviewByPolicy.get(p.id) ?? 0), 0)

        const urgencyTier = classifyUrgencyTier({
            activationStatus: rel.status === "active" ? "activated" : rel.status === "pending_activation" ? "invited" : "inactive",
            openGapsCount: clientGaps,
            lastInteractionDate: rel.lastInteractionAt?.toISOString() || null,
            policyCount: clientPolicies.length,
            policies: clientPolicies.map((p) => ({
                expiresAt: resolvedEndByPolicy.get(p.id)?.toISOString() ?? null,
                status: p.status || "active",
            })),
        })

        // Find next action due
        const nextAction = actionsByClient.get(rel.customer.id)?.[0]
        // Identity through the consent presenter — an unconsented real account
        // shows its email (which the agent typed), never its real name/avatar.
        const identity = presentCustomerIdentity(
            rel,
            rel.customer,
            visiblePolicyCounts.get(rel.policyholderUserId) ?? 0
        )
        const nameParts = identity.name.split(" ")

        const clientCard: ClientCardData = {
            id: rel.customer.id,
            relationshipId: rel.id,
            name: nameParts[0] || "",
            surname: nameParts.slice(1).join(" ") || "",
            email: rel.customer.email,
            avatar: identity.image || undefined,
            policyCount: clientPolicies.length,
            urgencyTier,
            nextActionDue: nextAction?.dueDate || null,
            nextActionLabel: null,
            activationStatus: rel.status === "active" ? "activated" : rel.status === "pending_activation" ? "invited" : "inactive",
            gapCount: clientGaps,
            underReviewCount: clientUnderReview,
            // B1.5: a gap count of zero over unassessed policies is not a clean book.
            unassessedPolicyCount: clientPolicies.filter((p) => isUnauthoredBranch(p.lineOfBusiness)).length,
        }

        clientsByUrgency[urgencyTier].push(clientCard)
    }

    // ── Activity Feed ─────────────────────────────────────────────
    // The card is about clients. The product's own messages to the advisor have
    // the bell and /activity; here they pushed client news off the list.
    const feed = (await getActivityFeed(30)).filter((f) => f.customerName)
    const recentActivity = feed.map((f) => {
        let type = "policy_added"
        if (f.type.includes("join") || f.type.includes("invite") || f.type.includes("questionnaire")) type = "customer_invited"
        if (f.type.includes("renewal") || f.type.includes("updated")) type = "renewal_completed"
        if (f.type.includes("claim") || f.type.includes("won") || f.type.includes("lost")) type = "claim_filed"

        return {
            id: f.id,
            type,
            customerName: f.customerName!,
            timestamp: f.timestamp.toISOString(),
            details: f.title[lang] || f.title.el,
        }
    })

    // ── Gaps Summary (critical/high gaps across clients) ────────────
    // PRIVACY: only gaps on policies the agent may see (their own uploads or
    // owner-granted) — a relationship is not consent to read the customer's
    // whole portfolio. Same rule as agent-portal.service (see #95).
    const clientUserIds = relationships.map((r) => r.policyholderUserId)
    const gapsVisibilityWhere = await getAgentPolicyVisibilityWhere(agentId)
    const criticalHighGaps = clientUserIds.length > 0
        ? await readLiveGapRows({ scope: "classified",
            where: {
                status: { in: [...OPEN_GAP_STATUSES] },
                severity: { in: ["critical", "high"] },
                policy: { ownerUserId: { in: clientUserIds }, ...gapsVisibilityWhere },
            },
            select: {
                severity: true,
                policy: { select: { ownerUserId: true } },
            },
        }).catch(() => [])
        : []

    const gapsByClient = new Map<string, { critical: number; high: number }>()
    for (const gap of criticalHighGaps) {
        const ownerId = gap.policy?.ownerUserId
        if (!ownerId) continue
        const entry = gapsByClient.get(ownerId) || { critical: 0, high: 0 }
        if (gap.severity === "critical") entry.critical++
        else entry.high++
        gapsByClient.set(ownerId, entry)
    }

    const gapsSummary: GapsSummary | null = gapsByClient.size > 0
        ? {
            criticalClientsCount: [...gapsByClient.values()].filter((v) => v.critical > 0).length,
            highClientsCount: [...gapsByClient.values()].filter((v) => v.high > 0 && v.critical === 0).length,
            totalGapsCount: criticalHighGaps.length,
            topClients: [...gapsByClient.entries()]
                .sort((a, b) => (b[1].critical * 10 + b[1].high) - (a[1].critical * 10 + a[1].high))
                .slice(0, 3)
                .map(([userId, counts]) => {
                    const rel = relationships.find((r) => r.policyholderUserId === userId)
                    return {
                        clientId: rel?.customer.id || userId,
                        clientName: presentName(rel?.customer.id),
                        criticalGaps: counts.critical,
                        highGaps: counts.high,
                    }
                }),
        }
        : null

    // B2B portal KPI strip (book-of-business metrics)
    const portalStats = await getAgentPortalData(agentId)
        .then((portal) => portal.stats)
        .catch(() => null)

    const dashboardData: AgentDashboardData = {
        actionQueue,
        revenueAtRiskTotal,
        revenue,
        portfolioHealth,
        clientsByUrgency,
        crossSellOpportunities,
        gapsSummary,
        portalStats,
    }

    // ── Getting-started checklist signals (all derived from real data) ──────
    // A license was PROVIDED when either a license document was uploaded during
    // onboarding (documents[].type === "license") or a license number is on file
    // (agent settings). verificationStatus is unusable here — it defaults to
    // "pending" and is never null, so it can't distinguish "not started".
    const profileDocuments = Array.isArray(agentProfile?.documents)
        ? (agentProfile.documents as Array<{ type?: string }>)
        : []
    const checklistSignals = {
        // agencyName + a contact phone + some branding (logo or brand color).
        profileComplete:
            Boolean(agentProfile?.agencyName) &&
            Boolean(agentProfile?.phone) &&
            Boolean(agentProfile?.logoUrl || agentProfile?.brandColor),
        licenseUploaded:
            isAgentVerified(agentProfile?.verificationStatus) ||
            profileDocuments.some((d) => d?.type === "license") ||
            Boolean(agentProfile?.licenseNumber),
        hasClients: customersNow > 0,
        hasAnalysis: analysisRunCount > 0,
        // At least one per-line rate actually configured (default is {} / all 0).
        commissionRatesSet: Object.values(commissionRates).some((r) => Number(r) > 0),
    }

    return (
        <>
        <Inbox userId={dbUser.id} lang={lang}/>
        {contract?.status === "past_due" && (
            <div className="mx-auto max-w-page-wide px-4 pt-6 sm:px-6 lg:px-8 lg:pt-8">
                <PaymentFailedNotice contract={contract} language={lang} />
            </div>
        )}
        {carriedPlan && <CarriedAgentPlanCard plan={carriedPlan} />}
        <DashboardClient
            dashboardData={dashboardData}
            recentActivity={recentActivity}
            agentTier={agentTier}
            agentName={dbUser.name?.split(" ")[0]}
            isEmailVerified={!!dbUser.emailVerified}
            userEmail={dbUser.email}
            checklistSignals={checklistSignals}
        />
        </>
    )
}
