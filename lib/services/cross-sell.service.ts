import { db } from "../db"
import { logger } from "../logger"
import { getAgentPolicyVisibilityWhere } from "@/lib/agent-visibility"
import { isPolicyCoverageActive } from "@/lib/policy-status"
import { commissionOn } from "@/lib/agent/commission"
import { branchFamilyId } from "@/lib/insurance/taxonomy"

/**
 * Greek insurance coverage matrix.
 * Lines of business a typical Greek household/individual might hold,
 * ordered by prevalence and relevance.
 *
 * DELIBERATELY NOT EXTENDED with the specialty lines added in the insurance
 * intelligence expansion (boat, fine_art, marine_*, money, fidelity).
 *
 * `analyzePortfolioGaps` is a pure set-difference against this list, so every
 * entry here is recommended to every customer who does not already hold it.
 * That is defensible for motor, home and health — a Greek household is presumed
 * to have a car, a roof and a body. It is not defensible for a boat: adding it
 * would tell an advisor to cross-sell marine cover to customers who own no
 * vessel, which is the "recommend a product from the absence of that product"
 * defect the risk-engine audit removed from the profile rules.
 *
 * The exposure-conditional lines belong in `RISK_CATALOG`, which gates on
 * `requires` — `boat_liability` already fires only when `ownsBoat` is known and
 * true, and matches a `boat_hull` or `boat_tpl` policy through the branch family.
 */
export const GREEK_COVERAGE_MATRIX = [
    { lob: "motor", label: { en: "Motor", el: "Αυτοκίνητο" }, essential: true },
    { lob: "home", label: { en: "Home", el: "Κατοικία" }, essential: true },
    { lob: "health", label: { en: "Health", el: "Υγεία" }, essential: true },
    { lob: "life", label: { en: "Life", el: "Ζωή" }, essential: false },
    { lob: "travel", label: { en: "Travel", el: "Ταξίδι" }, essential: false },
    { lob: "pet", label: { en: "Pet", el: "Κατοικίδιο" }, essential: false },
    { lob: "liability", label: { en: "Liability", el: "Αστική Ευθύνη" }, essential: false },
    { lob: "legal_expenses", label: { en: "Legal Expenses", el: "Νομική Προστασία" }, essential: false },
] as const

export type CoverageLineItem = (typeof GREEK_COVERAGE_MATRIX)[number]

export interface CrossSellResult {
    customerId: string
    customerName: string
    existingLines: string[]
    missingLines: Array<{
        lob: string
        label: { en: string; el: string }
        essential: boolean
        reason: { en: string; el: string }
    }>
    coverageScore: number // 0-100
    opportunitiesCreated: number
}

/**
 * Analyze a single customer's portfolio for missing lines of business.
 */
export function analyzePortfolioGaps(
    existingLobs: string[]
): CrossSellResult["missingLines"] {
    // Match on branch FAMILY, not the raw line. The coverage matrix lists parent
    // branches (motor, home, life); a customer's policy may be a child branch
    // (motorbike, renters, income_protection). Comparing raw meant a motorbike
    // owner was flagged as missing MOTOR — an essential line — so the agent was
    // told to cross-sell a customer coverage they already hold. Every branchFamilyId
    // defect the taxonomy exists to end, here in the opportunity engine.
    const normalizedExisting = new Set(existingLobs.map((l) => branchFamilyId(l)))

    return GREEK_COVERAGE_MATRIX
        .filter((line) => !normalizedExisting.has(line.lob))
        .map((line) => ({
            lob: line.lob,
            label: line.label,
            essential: line.essential,
            reason: getReasonForLine(line.lob, normalizedExisting),
        }))
}

/**
 * Calculate coverage score (0-100) based on how many essential + optional lines are covered.
 */
export function calculateCoverageScore(existingLobs: string[]): number {
    // Branch family, not raw line — see analyzePortfolioGaps. Otherwise a
    // motorbike/renters/income-protection holder scored as having NO motor/home/
    // life cover, understating their coverage and inflating the cross-sell pitch.
    const normalizedExisting = new Set(existingLobs.map((l) => branchFamilyId(l)))
    const essentialLines = GREEK_COVERAGE_MATRIX.filter((l) => l.essential)
    const optionalLines = GREEK_COVERAGE_MATRIX.filter((l) => !l.essential)

    const essentialCovered = essentialLines.filter((l) => normalizedExisting.has(l.lob)).length
    const optionalCovered = optionalLines.filter((l) => normalizedExisting.has(l.lob)).length

    // Essentials worth 70%, optionals worth 30%
    const essentialScore = essentialLines.length > 0
        ? (essentialCovered / essentialLines.length) * 70
        : 70
    const optionalScore = optionalLines.length > 0
        ? (optionalCovered / optionalLines.length) * 30
        : 30

    return Math.round(essentialScore + optionalScore)
}

/**
 * Run cross-sell analysis for a specific customer and optionally auto-create opportunities.
 */
export async function runCrossSellForCustomer(
    agentUserId: string,
    policyholderUserId: string,
    autoCreateOpportunities: boolean = false
): Promise<CrossSellResult> {
    // Fetch relationship
    const relationship = await db.customerRelationship.findFirst({
        where: {
            agentUserId,
            policyholderUserId,
            status: { in: ["active", "pending_activation"] },
        },
        select: { id: true },
    })

    if (!relationship) {
        throw new Error("No active relationship found")
    }

    // Fetch customer info
    const customer = await db.user.findUnique({
        where: { id: policyholderUserId },
        select: { id: true, name: true, email: true },
    })

    // Only policies this agent may see, and only ones actually in force —
    // an expired policy is not coverage, and a policy the agent was never
    // given is none of their business.
    const policies = await db.policy.findMany({
        where: {
            ownerUserId: policyholderUserId,
            ...(await getAgentPolicyVisibilityWhere(agentUserId)),
        },
        select: {
            id: true,
            lineOfBusiness: true,
            premiumAmount: true,
            status: true,
            startDate: true,
            endDate: true,
            acordData: true,
        },
    })

    const existingLines = [
        ...new Set(
            policies
                .filter((p) => isPolicyCoverageActive(p))
                .map((p) => p.lineOfBusiness.toLowerCase())
        ),
    ]
    const missingLines = analyzePortfolioGaps(existingLines)
    const coverageScore = calculateCoverageScore(existingLines)

    let opportunitiesCreated = 0

    if (autoCreateOpportunities && missingLines.length > 0) {
        // The agent's real per-line commission rates, so the estimate matches
        // the dashboard and /commissions instead of a hardcoded 15%.
        const agentProfile = await db.agentProfile.findUnique({
            where: { userId: agentUserId },
            select: { commissionRates: true },
        })
        const commissionRates = (agentProfile?.commissionRates as Record<string, number> | null) ?? {}

        // Rough opportunity size from the customer's OWN in-force premiums —
        // never a flat per-line constant (which made every customer's missing
        // motor gap show an identical fabricated €400 in the pipeline). Null
        // when we have no basis: we don't invent a number.
        const realPremiums = policies
            .filter((p) => isPolicyCoverageActive(p))
            .map((p) => Number(p.premiumAmount ?? 0))
            .filter((n) => n > 0)
        const estimatedPremium = realPremiums.length
            ? Math.round(realPremiums.reduce((sum, n) => sum + n, 0) / realPremiums.length)
            : null

        // Check for existing cross-sell opportunities to avoid duplicates
        const existingOpportunities = await db.opportunity.findMany({
            where: {
                relationshipId: relationship.id,
                status: { in: ["open", "contacted"] },
                lineOfBusiness: { in: missingLines.map((l) => l.lob) },
            },
            select: { lineOfBusiness: true },
        })

        const existingOppLobs = new Set(
            existingOpportunities
                .map((o) => o.lineOfBusiness?.toLowerCase())
                .filter(Boolean)
        )

        for (const line of missingLines) {
            if (existingOppLobs.has(line.lob)) continue

            // Seed MEDIC pain from the missing line — AI-probable until an
            // advisor confirms (evidence ladder, blueprint §C).
            const { seedOpportunityMedic } = await import("@/lib/medic/seed")
            const medicSeed = seedOpportunityMedic({
                pain: {
                    category: 'coverage_gap',
                    gapInstanceIds: [],
                    summary: line.label.en,
                    validationState: 'probable',
                },
            })
            await db.opportunity.create({
                data: {
                    relationshipId: relationship.id,
                    ownerAgentUserId: agentUserId,
                    status: "open",
                    notes: `Cross-sell: Customer missing ${line.label.en} coverage. ${line.reason.en}`,
                    lineOfBusiness: line.lob,
                    estimatedPremium: estimatedPremium,
                    estimatedCommission: estimatedPremium ? commissionOn(commissionRates, line.lob, estimatedPremium) : null,
                    currency: "EUR",
                    medic: medicSeed.medic as any,
                    medicScore: medicSeed.medicScore,
                    medicUpdatedAt: medicSeed.medicUpdatedAt,
                },
            })

            opportunitiesCreated++
        }

        if (opportunitiesCreated > 0) {
            logger("info", `Cross-sell: created ${opportunitiesCreated} opportunities`, {
                agentUserId,
                customerId: policyholderUserId,
            })
        }
    }

    return {
        customerId: policyholderUserId,
        customerName: customer?.name || customer?.email || "Unknown",
        existingLines,
        missingLines,
        coverageScore,
        opportunitiesCreated,
    }
}

/**
 * Run cross-sell analysis for all customers of an agent.
 */
/**
 * Default ceiling for one bulk run. The loop is sequential and writes as it
 * goes, so an unbounded book could hold a server action open past the platform
 * timeout and leave a half-finished sweep behind. Callers that need the whole
 * book should run it repeatedly — the pass is idempotent per customer.
 */
export const BULK_CROSS_SELL_MAX_CUSTOMERS = 250

export async function runBulkCrossSell(
    agentUserId: string,
    opts?: {
        maxCustomers?: number
        /**
         * Per-customer pass. Injectable so the sweep's bounds and
         * failure-isolation can be tested without a database — the default is
         * the real implementation, which callers never need to pass.
         */
        runForCustomer?: typeof runCrossSellForCustomer
    }
): Promise<{
    customersAnalyzed: number
    totalMissingLines: number
    opportunitiesCreated: number
    /** True when the cap stopped the sweep before the end of the book. */
    truncated: boolean
    results: CrossSellResult[]
}> {
    const cap = Math.max(1, opts?.maxCustomers ?? BULK_CROSS_SELL_MAX_CUSTOMERS)
    const runForCustomer = opts?.runForCustomer ?? runCrossSellForCustomer
    const relationships = await db.customerRelationship.findMany({
        where: {
            agentUserId,
            status: { in: ["active", "pending_activation"] },
        },
        select: { policyholderUserId: true },
        // Oldest relationships first, so repeated runs cover a book that
        // exceeds the cap in a stable order rather than re-doing the same head.
        orderBy: { createdAt: "asc" },
        take: cap + 1,
    })
    const truncated = relationships.length > cap
    if (truncated) relationships.length = cap

    const results: CrossSellResult[] = []
    let totalMissing = 0
    let totalCreated = 0

    for (const rel of relationships) {
        try {
            const result = await runForCustomer(
                agentUserId,
                rel.policyholderUserId,
                true
            )
            results.push(result)
            totalMissing += result.missingLines.length
            totalCreated += result.opportunitiesCreated
        } catch (err) {
            logger("error", `Cross-sell analysis failed for customer ${rel.policyholderUserId}`, { error: String(err) })
        }
    }

    return {
        customersAnalyzed: results.length,
        totalMissingLines: totalMissing,
        opportunitiesCreated: totalCreated,
        truncated,
        results,
    }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getReasonForLine(
    lob: string,
    existingLobs: Set<string>
): { en: string; el: string } {
    const reasons: Record<string, { en: string; el: string }> = {
        motor: {
            en: "Motor insurance is mandatory in Greece. Every vehicle must be insured.",
            el: "Η ασφάλιση αυτοκινήτου είναι υποχρεωτική στην Ελλάδα.",
        },
        home: {
            en: "Home insurance protects against fire, earthquake, theft, and natural disasters — critical in Greece.",
            el: "Η ασφάλιση κατοικίας προστατεύει από φωτιά, σεισμό, κλοπή και φυσικές καταστροφές.",
        },
        health: {
            en: "Private health insurance provides faster access to specialists and covers gaps in public healthcare.",
            el: "Η ιδιωτική ασφάλιση υγείας παρέχει ταχύτερη πρόσβαση σε ειδικούς και καλύπτει κενά του ΕΣΥ.",
        },
        life: {
            en: "Life insurance provides financial security for dependents and can include savings components.",
            el: "Η ασφάλιση ζωής παρέχει οικονομική ασφάλεια στους εξαρτώμενους.",
        },
        travel: {
            en: "Travel insurance covers medical emergencies, trip cancellation, and lost luggage abroad.",
            el: "Η ταξιδιωτική ασφάλιση καλύπτει ιατρικά έξοδα, ακύρωση ταξιδιού και απώλεια αποσκευών.",
        },
        pet: {
            en: "Pet insurance covers veterinary costs, liability, and emergency treatment.",
            el: "Η ασφάλιση κατοικιδίων καλύπτει κτηνιατρικά έξοδα και αστική ευθύνη.",
        },
        liability: {
            en: "Liability insurance protects against third-party claims for property damage or injury.",
            el: "Η ασφάλιση αστικής ευθύνης προστατεύει από αξιώσεις τρίτων.",
        },
        legal_expenses: {
            en: "Legal expenses insurance covers legal fees for disputes, employment, and property issues.",
            el: "Η νομική προστασία καλύπτει δικαστικά έξοδα για διαφορές και νομικά θέματα.",
        },
    }

    return reasons[lob] || {
        en: `Adding ${lob} coverage would strengthen overall protection.`,
        el: `Η προσθήκη κάλυψης ${lob} θα ενισχύσει τη συνολική προστασία.`,
    }
}
