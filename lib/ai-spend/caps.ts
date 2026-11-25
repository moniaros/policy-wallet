/**
 * Upper bounds on AI extraction spend — every number in one place.
 *
 * An extraction is the expensive unit (about €0.08 at the production model,
 * docs/audits/platform-costs-2026-11-25.md §2.1), and until Nov 2026 three of
 * the paths that buy one had no upper bound at all (A1–A3). Each bound below is
 * DURABLE: it counts the caller's own `activity_logs` rows on the indexed
 * (admin_user_id, action_type, timestamp) tuple — the billable-call pattern
 * proven on the extract route — so it holds across serverless instances,
 * which the in-memory rate limiter does not (A7). Each row is written BEFORE
 * the billable call it stands for.
 *
 * A count that cannot be read (a DB error) ALLOWS, and says so in the log: the
 * same documented policy as enforceBillableCallPolicy. During a DB outage the
 * product is down anyway; a hiccup must not lock a person out of their own
 * document, and the token reservation still bounds the spend.
 *
 * None of these numbers is ever shown: a refusal reaches the person as the
 * Greek keep-and-inform copy for its code, never as a count.
 */
import { db } from "@/lib/db"
import { logger } from "@/lib/logger"

/** The audit rows each extraction path writes before its billable call. */
export const EXTRACTION_ACTIONS = {
    /** Free/Plus basic summary — the orchestrator's extractBasicSummary. */
    basic: "POLICY_BASIC_EXTRACTION",
    /** The deep pipeline's extraction step, on a cache miss (Family). */
    deep: "POLICY_DEEP_EXTRACTION",
    /** The bulk-upload quick parse — POST /api/policies/extract. */
    bulk: "POLICY_EXTRACT_REQUESTED",
    /** The agent smart-upload scan — parsePolicyPdfWithGemini. */
    agentScan: "AGENT_POLICY_SCANNED",
} as const

export const DAY_MS = 24 * 60 * 60 * 1000

// ── A1: the free/Plus basic extraction ──────────────────────────────────

/** Basic extractions one person may start in any 24 hours (rolling). */
export const BASIC_EXTRACTION_DAILY_CAP = 10
/**
 * How long a started basic extraction holds its policy. A live extraction
 * takes 20–90 s; a claim older than this belongs to a killed function and no
 * longer blocks a retry.
 */
export const IN_FLIGHT_WINDOW_MS = 5 * 60 * 1000

// ── A6: the B2C monthly extraction COUNT ────────────────────────────────

/**
 * Extractions per calendar month by B2C tier, every path counted (basic, deep,
 * bulk). The token budget is counted in TOKENS, and a token is not a euro:
 * Family's 8.7M tokens at the production extraction rate is ~€25 against
 * €5–7 of net revenue (A6). The count bounds the expensive unit directly:
 *   free 10  (3 policies)  ≈ €0.8 / month at the production model
 *   plus 30  (10 policies) ≈ €2.5
 *   pro  40  (25 policies; Family) ≈ €3.3 + the deep-run tail
 * Agents are bounded by their PUBLISHED analysis count, the scan's daily cap
 * and their token budget, not by this table.
 */
export const MONTHLY_EXTRACTION_CAP: Readonly<Record<"free" | "plus" | "pro", number>> = {
    free: 10,
    plus: 30,
    pro: 40,
}

const B2C_EXTRACTION_ACTIONS = [EXTRACTION_ACTIONS.basic, EXTRACTION_ACTIONS.deep, EXTRACTION_ACTIONS.bulk] as const

// ── A2: the bulk quick parse ────────────────────────────────────────────

export const EXTRACT_ROUTE_WINDOW_MS = 30 * DAY_MS
/** Policy limit assumed for the window cap when the plan has none. */
const UNLIMITED_POLICY_EQUIVALENT = 25

/**
 * Quick parses allowed in a rolling 30 days: twice the policies the person can
 * still SAVE, plus five for misreads and retries. The route never creates a
 * policy, so the policy cap alone never stopped someone who kept extracting
 * without saving; a parse beyond what can be saved buys nothing.
 *   free (3):  11 with an empty wallet · plus (10): 25 · Family (25): 55
 */
export function extractRouteWindowCap(policyLimit: number | null | undefined, policiesHeld: number): number {
    const limit = policyLimit ?? UNLIMITED_POLICY_EQUIVALENT
    return 2 * Math.max(0, limit - Math.max(0, policiesHeld)) + 5
}

// ── A3: the agent scan ──────────────────────────────────────────────────

/** Scans for an agent plan with no published analysis count. */
const UNPUBLISHED_COUNT_SCAN_CAP = 40

/**
 * Scans per rolling 24 hours, derived from the plan's PUBLISHED monthly
 * analysis count: a tenth of it, never under 10.
 *   agent_free (5) 10 · agent_starter (50) 10 · agent_pro (150) 15 · agency (400) 40
 * A large import that reaches it is raised on the plan row, not by removing it.
 */
export function agentScanDailyCap(aiAnalysesPerMonth: number | null | undefined): number {
    if (aiAnalysesPerMonth == null || !Number.isFinite(aiAnalysesPerMonth)) return UNPUBLISHED_COUNT_SCAN_CAP
    return Math.max(10, Math.ceil(aiAnalysesPerMonth / 10))
}

// ── Token reservation for one extraction ────────────────────────────────

/** The extraction prompt plus its JSON-schema block (~29k characters). */
const EXTRACTION_PROMPT_TOKENS = 12_000
/**
 * Per page: a PDF page bills 560 tokens on Gemini 3; a dense Greek page sent as
 * text (EXTRACTION_TEXT_FIRST) runs to ~1,000. The larger, so either mode fits.
 */
const TOKENS_PER_PAGE = 1_000
/** Pages assumed when nothing recorded the count (an image, a legacy row). */
const ASSUMED_PAGES = 10

/**
 * The tokens to RESERVE against the budget before one extraction: prompt +
 * pages + the output cap. An upper bound by construction now that output is
 * capped (lib/services/ai/output-caps.ts) — and far tighter than the 102,000
 * the deep pipeline reserves, which would have stopped a free user (150k
 * budget) at their second upload. The reservation is released when the call
 * returns; the real usage is what is recorded.
 */
export function estimateExtractionTokens(pageCount: number | null | undefined, maxOutputTokens: number): number {
    const pages = pageCount && pageCount > 0 ? pageCount : ASSUMED_PAGES
    return EXTRACTION_PROMPT_TOKENS + pages * TOKENS_PER_PAGE + maxOutputTokens
}

/** The page count the document gate recorded on a stored row (validationJson.evidence.pageCount). */
export function pageCountFromValidation(validationJson: unknown): number | null {
    const pages = (validationJson as { evidence?: { pageCount?: unknown } } | null)?.evidence?.pageCount
    return typeof pages === "number" && Number.isFinite(pages) && pages > 0 ? pages : null
}

// ── Durable counts ──────────────────────────────────────────────────────

/** Start of the server's calendar month — the month the token budget resets on (token-tracking billingMonth). */
export function startOfBillingMonth(now: Date = new Date()): Date {
    return new Date(now.getFullYear(), now.getMonth(), 1)
}

/** Rows of these action types the user wrote since `since`; null when the count cannot be read. */
export async function countActionsSince(userId: string, actionTypes: readonly string[], since: Date): Promise<number | null> {
    try {
        return await db.activityLog.count({
            where: {
                adminUserId: userId,
                actionType: actionTypes.length === 1 ? actionTypes[0] : { in: [...actionTypes] },
                timestamp: { gte: since },
            },
        })
    } catch (error) {
        logger("warn", "Extraction cap count failed — allowing (the token reservation still bounds spend)", {
            actionTypes,
            error: error instanceof Error ? error.message : String(error),
        })
        return null
    }
}

export type B2CTier = keyof typeof MONTHLY_EXTRACTION_CAP

/** A policyholder tier with a monthly count, or null (an agent tier, or unknown). Not the deep-analysis gate. */
export function asB2CTier(tier: string | null | undefined): B2CTier | null {
    return tier && Object.prototype.hasOwnProperty.call(MONTHLY_EXTRACTION_CAP, tier) ? (tier as B2CTier) : null
}

/** A6: has this policyholder used their month's extractions? */
export async function monthlyExtractionAllowance(
    userId: string,
    tier: string | null | undefined,
    now: Date = new Date()
): Promise<{ allowed: boolean; used: number | null; cap: number | null }> {
    const b2c = asB2CTier(tier)
    if (!b2c) return { allowed: true, used: null, cap: null }
    const cap = MONTHLY_EXTRACTION_CAP[b2c]
    const used = await countActionsSince(userId, B2C_EXTRACTION_ACTIONS, startOfBillingMonth(now))
    return { allowed: used === null || used < cap, used, cap }
}

/** A1: has this person started their day's basic extractions? */
export async function basicExtractionDailyAllowance(
    userId: string,
    now: Date = new Date()
): Promise<{ allowed: boolean; used: number | null }> {
    const used = await countActionsSince(userId, [EXTRACTION_ACTIONS.basic], new Date(now.getTime() - DAY_MS))
    return { allowed: used === null || used < BASIC_EXTRACTION_DAILY_CAP, used }
}

// ── A1: one basic extraction per policy at a time ───────────────────────

export interface BasicExtractionClaim {
    /** False: another extraction of this policy by this person is in flight. */
    claimed: boolean
    /** Mark the claim finished, so a retry after a failure is not held for the window. */
    release: () => Promise<void>
}

const NO_CLAIM: BasicExtractionClaim = { claimed: true, release: async () => {} }

/**
 * Write the POLICY_BASIC_EXTRACTION row that both COUNTS toward the daily cap
 * and CLAIMS the policy, then look for an earlier unfinished claim on the same
 * policy inside IN_FLIGHT_WINDOW_MS. Insert-then-check is race-safe without a
 * lock: two concurrent callers both see both rows, order them identically
 * (timestamp, then id), and only the earlier proceeds. The later one deletes
 * its own row — it bought nothing — and reports `claimed: false`.
 *
 * A double tap on retry, a re-mounted onboarding screen and a scripted loop
 * all collapse into the one extraction already running.
 */
export async function claimBasicExtraction(userId: string, policyId: string, documentId: string | null): Promise<BasicExtractionClaim> {
    let rowId: string | undefined
    try {
        const row = await db.activityLog.create({
            data: {
                adminUserId: userId,
                // No email, no customer identifiers in the row (GDPR audit M3).
                adminEmail: "",
                actionType: EXTRACTION_ACTIONS.basic,
                description: "Basic policy extraction (free/Plus summary)",
                metadata: { policyId, documentId, state: "started" },
            },
            select: { id: true },
        })
        rowId = row?.id
    } catch (error) {
        logger("warn", "Basic extraction claim row failed — proceeding unclaimed", {
            policyId,
            error: error instanceof Error ? error.message : String(error),
        })
        return NO_CLAIM
    }

    try {
        const recent = await db.activityLog.findMany({
            where: {
                adminUserId: userId,
                actionType: EXTRACTION_ACTIONS.basic,
                timestamp: { gte: new Date(Date.now() - IN_FLIGHT_WINDOW_MS) },
            },
            select: { id: true, timestamp: true, metadata: true },
            orderBy: [{ timestamp: "asc" }, { id: "asc" }],
        })
        const live = recent.filter((r) => {
            const meta = (r.metadata ?? {}) as { policyId?: unknown; state?: unknown }
            return meta.policyId === policyId && meta.state !== "finished"
        })
        if (rowId && live.length > 0 && live[0].id !== rowId) {
            try {
                await db.activityLog.delete({ where: { id: rowId } })
            } catch {
                // Left behind, it over-counts one call toward the daily cap — the safe direction.
            }
            return { claimed: false, release: async () => {} }
        }
    } catch (error) {
        logger("warn", "Basic extraction in-flight check failed — proceeding", {
            policyId,
            error: error instanceof Error ? error.message : String(error),
        })
    }

    return {
        claimed: true,
        release: async () => {
            if (!rowId) return
            try {
                await db.activityLog.update({ where: { id: rowId }, data: { metadata: { policyId, documentId, state: "finished" } } })
            } catch {
                // Unreleased, the claim simply expires with the in-flight window.
            }
        },
    }
}
