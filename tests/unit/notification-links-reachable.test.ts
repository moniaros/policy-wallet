import { describe, expect, it, vi } from "vitest"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative, sep } from "node:path"

// proxy.ts imports lib/rate-limit → lib/env, whose schema wants production
// secrets this test never touches; the ownership decision under test is pure.
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ success: true })) }))

import { ROUTE_OWNERSHIP, decideRoleRedirect } from "@/proxy"
import { LINKABLE_OBJECT_TYPES, notificationActionPath } from "@/lib/notifications/links"

/**
 * Every notification link opens a page its RECIPIENT's role can reach
 * (journeys audit 2026-11-25, A8).
 *
 * The defect: `sendQuestionnaire` notifies the policyholder with
 * `relatedObjectType: "questionnaire"`, which links to `/tasks/{id}` — the
 * customer's answer form — while the proxy owned all of `/tasks` as `agent`.
 * The bell, the email and the inbox therefore all bounced the customer to
 * /dashboard; no questionnaire could ever be answered. Each half was correct
 * on its own; nothing checked the pair.
 *
 * Universe: every `relatedObjectType: "<linkable type>"` written by code under
 * app/ and lib/, enumerated from the filesystem, keyed by type and event. Who
 * RECEIVES each one is declared below (the recipient expression is code — a
 * relationship's policyholder, an advisor id — so it is stated by a person and
 * checked by this file): a new call site fails until it is declared, and a
 * declaration whose call site is gone fails too. Each declared (type, role)
 * pair must resolve, through notificationActionPath and the proxy's own
 * decideRoleRedirect, to a page that role is not bounced from.
 *
 * Probe: tests/fixtures/guard-probes/notification-link-unreachable.ts.txt is
 * the questionnaire notification; against the PRE-FIX ownership table (no
 * `/tasks/*` row) the same check must flag it.
 */

type Role = "policyholder" | "agent"

const ROOT = process.cwd()
const ROOTS = ["app", "lib", "components"]
const LINKABLE = new Set<string>(LINKABLE_OBJECT_TYPES)

function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((entry) => {
        if (entry === "node_modules" || entry === ".next") return []
        const full = join(dir, entry)
        if (statSync(full).isDirectory()) return sourceFiles(full)
        return /\.tsx?$/.test(entry) ? [full] : []
    })
}

/** Comments blanked to spaces, so prose never counts and offsets stay true. */
function code(source: string): string {
    return source
        .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
        .replace(/(^|\s)\/\/.*$/gm, (m) => m.replace(/[^\n]/g, " "))
}

/** The `{ … }` literal that encloses `index`, as [start, end) — or null. */
function enclosingObject(text: string, index: number): [number, number] | null {
    let depth = 0
    for (let i = index; i >= 0; i--) {
        if (text[i] === "}") depth++
        else if (text[i] === "{") {
            if (depth === 0) {
                let d = 0
                for (let j = i; j < text.length; j++) {
                    if (text[j] === "{") d++
                    else if (text[j] === "}" && --d === 0) return [i, j + 1]
                }
                return [i, text.length]
            }
            depth--
        }
    }
    return null
}

const EVENT = /\b(?:event|eventType)\s*:\s*["'`]([A-Za-z_]+)["'`]/

/**
 * Every linkable notification written in `source`, keyed `type::event`. The
 * event is read from the object literal that carries the type, or the one
 * around it (the `...(id ? { relatedObjectType, relatedObjectId } : {})`
 * spread). A computed event name keys on the FILE instead: `type::@file`.
 */
export function linkSites(source: string, file: string): string[] {
    const text = code(source)
    const keys: string[] = []
    for (const match of text.matchAll(/relatedObjectType\s*:\s*["']([a-z_]+)["']/g)) {
        const type = match[1]
        if (!LINKABLE.has(type)) continue
        let event: string | null = null
        let at = match.index!
        for (let level = 0; level < 2; level++) {
            const span = enclosingObject(text, at)
            if (!span) break
            const literal = text.slice(span[0], span[1])
            event = literal.match(EVENT)?.[1] ?? null
            // An event key that is not a string literal is a COMPUTED name:
            // stop here rather than climb into a neighbouring object and
            // borrow its event.
            if (event !== null || /\b(?:event|eventType)\s*:/.test(literal)) break
            at = span[0] - 1
        }
        keys.push(`${type}::${event ?? `@${file}`}`)
    }
    return keys
}

/**
 * Who receives each linkable notification. Stated per call-site key, checked
 * against the code that writes it (the `userId` it is emitted to).
 */
const RECIPIENTS: Record<string, Role[]> = {
    // ── the defect this file exists for ──
    "questionnaire::questionnaire_received": ["policyholder"], // agent/actions.ts sendQuestionnaire → relationship.policyholderUserId

    "insurance_review::review_ready": ["policyholder"],
    "prevention::benefit_reminder": ["policyholder"],
    "prevention::prevention_reminder": ["policyholder"],
    "recommendation::GAP_DETECTED": ["policyholder"],
    "recommendation::risk_level_changed": ["policyholder"],
    "recommendation::recommendation_generated": ["policyholder"],
    "recommendation::@app/api/v1/recommendations/[id]/route.ts": ["policyholder"], // the customer's own dismiss/accept (analytics)

    "customer::advisor_assigned": ["agent"], // the advisor's half of the pair; the customer's half carries no link
    "customer::questionnaire_completed": ["agent"], // tasks/actions.ts → instance.sentByUserId
    "customer::@lib/notifications/orchestrator.ts": ["agent"], // the advisor's own copy of an owner event
    "customer::@app/api/v1/collaboration/proposals/[id]/route.ts": ["agent"], // → agentUserId
    "opportunity::opportunity_created": ["agent"], // → advisor.agentUserId

    // A subscription belongs to whoever pays for it: either role, same page.
    // Billing events delivered through the event log.
    "subscription::@lib/events/executor.ts": ["policyholder", "agent"],
    "subscription::subscription_started": ["policyholder", "agent"],
    "subscription::renewal_stopped": ["policyholder", "agent"],
    "subscription::upcoming_charge": ["policyholder", "agent"],
    "subscription::payment_failed": ["policyholder", "agent"],
    "subscription::subscription_expired": ["policyholder", "agent"],
    "subscription::subscription_upgraded": ["policyholder", "agent"],

    "team::team_invite": ["agent"], // team.service.ts → the invited advisor
    "team::team_invite_accepted": ["agent"], // team.service.ts → membership.invitedBy

    "thread::document_requested": ["policyholder"],
    "thread::proposal_received": ["policyholder"],
    "thread::document_uploaded": ["agent"],
    "thread::@lib/services/collaboration.service.ts": ["policyholder", "agent"], // either side of the thread

    "policy::agent_document_added": ["policyholder"],
    "policy::ai_consent_request": ["policyholder"],
    "policy::branded_report_generated": ["policyholder"],
    "policy::extraction_flagged": ["policyholder"],
    "policy::green_card_expiry": ["policyholder"],
    "policy::obligation_due": ["policyholder"],
    "policy::perk_reminder": ["policyholder"],
    "policy::policy_added": ["policyholder"],
    "policy::policy_analysis_failed": ["policyholder"],
    "policy::policy_analyzed": ["policyholder"],
    "policy::policy_details_confirmed": ["policyholder"],
    "policy::policy_expiring": ["policyholder"],
    "policy::policy_merged": ["policyholder"],
    "policy::renewal_outcome": ["policyholder"],
    "policy::renewal_overdue": ["policyholder"],
    "policy::policy_updated": ["policyholder", "agent"], // owner, and the grantees of a shared policy
    "policy::renewal_quote_requested": ["policyholder", "agent"], // the requester, and every advisor reached
    "policy::extraction_flag_raised": ["agent"], // the flagging advisor
    "policy::policy_shared": ["agent"], // wallet/actions.ts sharePolicy → agent.id
    "policy::policy_share_revoked": ["agent"], // revokeShare → grant.granteeUserId
    "policy::renewal_milestone": ["agent"], // renewal.service.ts → agentUserId
}

/**
 * Pairs known to be unreachable TODAY, each with why it is not fixed here.
 * The check below also fails when an entry stops being true (fixed, or no
 * longer emitted), so this list can only shrink.
 */
const KNOWN_UNREACHABLE: Record<string, string> = {
    "policy:agent":
        "A policy notification links to /wallet/{id}, which the proxy owns as policyholder; the advisor's view of the same policy is /customers/{ownerId}/policy/{id} and needs the owner id, which notificationActionPath does not receive. Reported with journeys audit A8 as a follow-up (six agent-facing events land on /dashboard/agent).",
}

function pathOf(type: string): string {
    const path = notificationActionPath(type, "seg-3f9a") ?? ""
    return path.split(/[?#]/)[0]
}

function unreachablePairs(keys: Iterable<string>, table: typeof ROUTE_OWNERSHIP = ROUTE_OWNERSHIP): string[] {
    const out = new Set<string>()
    for (const key of keys) {
        const type = key.split("::")[0]
        for (const role of RECIPIENTS[key] ?? []) {
            if (decideRoleRedirect(pathOf(type), role, table) !== null) out.add(`${type}:${role}`)
        }
    }
    return [...out].sort()
}

const files = ROOTS.flatMap((dir) => sourceFiles(join(ROOT, dir))).map((f) => relative(ROOT, f).split(sep).join("/"))
const discovered = new Set(files.flatMap((file) => linkSites(readFileSync(join(ROOT, file), "utf8"), file)))

describe("notification links reach their recipient (A8)", () => {
    it("enumerates the real universe — an empty scan is a broken guard", () => {
        expect(discovered.size).toBeGreaterThanOrEqual(25)
        expect(discovered).toContain("questionnaire::questionnaire_received")
        expect(discovered).toContain("policy::policy_added")
    })

    it("every linkable notification in the code declares who receives it, and no declaration is stale", () => {
        const undeclared = [...discovered].filter((key) => !(key in RECIPIENTS))
        const stale = Object.keys(RECIPIENTS).filter((key) => !discovered.has(key))
        expect(undeclared, "declare the recipient role(s) of these notifications in RECIPIENTS").toEqual([])
        expect(stale, "these declarations no longer match any call site — delete or re-key them").toEqual([])
    })

    it("every declared recipient can open the page its notification links to", () => {
        const unreachable = unreachablePairs(discovered).filter((pair) => !(pair in KNOWN_UNREACHABLE))
        expect(
            unreachable,
            "a notification sends its recipient to a page the proxy bounces their role from (type:role). " +
                "Fix the ownership in proxy.ts ROUTE_OWNERSHIP (and docs/transformation/SURFACES.md) or the link in lib/notifications/links.ts.",
        ).toEqual([])
    })

    it("the known-unreachable list is still true — it can only shrink", () => {
        const current = unreachablePairs(discovered)
        for (const [pair, reason] of Object.entries(KNOWN_UNREACHABLE)) {
            expect(reason.length, pair).toBeGreaterThan(60)
            expect(current, `${pair} is reachable now (or no longer emitted) — delete it from KNOWN_UNREACHABLE`).toContain(pair)
        }
    })

    it("the questionnaire answer form is reachable by the policyholder it is sent to", () => {
        expect(pathOf("questionnaire")).toBe("/tasks/seg-3f9a")
        expect(decideRoleRedirect("/tasks/seg-3f9a", "policyholder")).toBeNull()
        // The agent's own task list stays the agent's.
        expect(decideRoleRedirect("/tasks", "agent")).toBeNull()
        expect(decideRoleRedirect("/tasks", "policyholder")).toBe("/dashboard")
    })
})

describe("probe: the check rejects the defect it exists for", () => {
    const probe = readFileSync(join(ROOT, "tests/fixtures/guard-probes/notification-link-unreachable.ts.txt"), "utf8")
    const keys = linkSites(probe, "probe.ts")
    const preFixTable = ROUTE_OWNERSHIP.filter(([pattern]) => pattern !== "/tasks/*")

    it("the scanner reads the probe's notification and its event", () => {
        expect(keys).toEqual(["questionnaire::questionnaire_received"])
    })

    it("against the pre-fix ownership table, the probe's link is flagged", () => {
        expect(preFixTable.length).toBe(ROUTE_OWNERSHIP.length - 1)
        expect(unreachablePairs(keys, preFixTable)).toEqual(["questionnaire:policyholder"])
    })

    it("against the live table, it is not", () => {
        expect(unreachablePairs(keys)).toEqual([])
    })
})
