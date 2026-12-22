import { describe, expect, it } from "vitest"
import { readFileSync, readdirSync, statSync } from "node:fs"
import path from "node:path"
import { createElement } from "react"
import { render } from "@testing-library/react"
import { monitorRisk, type MonitoringInputs } from "@/lib/services/risk-dna/monitoring"
import { el } from "@/lib/i18n/translations/el"
import { en } from "@/lib/i18n/translations/en"
import { AttentionList } from "@/components/dashboard/home/AttentionList"

import { getBaseEmailTemplate } from "@/lib/email/templates/base-template"
import {
    getChurnDay7Email,
    getChurnDay14Email,
    getChurnDay30Email,
    getChurnDay60Email,
} from "@/lib/email/templates/churn-prevention"
import {
    getDeletionApprovedEmail,
    getDeletionRejectedEmail,
    getDeletionCompletedEmail,
    getDataExportReadyEmail,
} from "@/lib/email/templates/dsr-emails"
import { getWelcomeEmail, getDay3Email, getDay7Email } from "@/lib/email/templates/engagement-drip"
import { getWeeklyDigestEmail } from "@/lib/email/templates/weekly-digest"
import {
    getAgentApprovalEmail,
    getAgentRejectionEmail,
    getAgentWelcomeEmail,
} from "@/lib/email/templates/agent-emails"

/**
 * ABSENCE OF A DETECTED PROBLEM IS NOT EVIDENCE OF NO PROBLEM.
 *
 * The dashboard's monitoring card renders three checks, each with a verdict, and
 * `clear` is drawn as reassurance. On a wallet whose cover had entirely expired
 * it rendered «Κάλυψη που λήγει: Εντάξει» — because the lapse window was
 * `days >= 0 && days <= 45`, which silently excluded every policy that had
 * ALREADY ended. The check found nothing about to lapse because there was
 * nothing left to lapse, and said so as good news.
 *
 * Same shape as the protection score over a never-analysed portfolio and the
 * gap engine's `is_false` operators: silence is not a negative finding. See the
 * invariant in CLAUDE.md.
 */
const base = (policies: MonitoringInputs["policies"]): MonitoringInputs => ({
    ctx: {} as any,
    dimensions: [],
    lastAssessedAt: new Date("2026-08-20T00:00:00Z"),
    policies,
    now: new Date("2026-08-23T00:00:00Z"),
})

const lapse = (inputs: MonitoringInputs) =>
    monitorRisk(inputs).find((s) => s.id === "cover_lapsing")!

const policy = (id: string, endsInDays: number | null) => ({
    id,
    endDate: endsInDays === null ? null : new Date(Date.UTC(2026, 7, 23 + endsInDays)),
    lineOfBusiness: "motor",
})

describe("the lapse watch never calls an expired portfolio clear", () => {
    it("does not report `clear` when every policy has already ended", () => {
        const signal = lapse(base([policy("a", -20), policy("b", -200)]))
        expect(signal.verdict).not.toBe("clear")
        expect(signal.verdict).toBe("action")
    })

    it("says what is wrong, in Greek, rather than staying silent", () => {
        const signal = lapse(base([policy("a", -20), policy("b", -200)]))
        expect(signal.detail?.el).toMatch(/έχουν ήδη λήξει/)
        expect(signal.action?.el).toBeTruthy()
    })

    it("counts the expired ones AND the ones about to go", () => {
        const signal = lapse(base([policy("a", -20), policy("b", 10)]))
        expect(signal.detail?.el).toMatch(/1 ασφαλιστήριο έχει ήδη λήξει/)
        // Was `άλλα 1 λήγουν` — this assertion pinned the agreement bug that
        // production later showed. Fixed with the string it was guarding.
        expect(signal.detail?.el).toMatch(/και άλλο 1 λήγει μέσα σε 45 ημέρες/)
    })

    it("still reports `action` for cover that is merely about to lapse", () => {
        expect(lapse(base([policy("a", 10)])).verdict).toBe("action")
    })

    it("is `clear` only when there is live cover and none of it is ending", () => {
        // The one state that genuinely warrants reassurance.
        const signal = lapse(base([policy("a", 200), policy("b", 300)]))
        expect(signal.verdict).toBe("clear")
        expect(signal.detail).toBeNull()
    })

    it("is `clear` on an empty wallet, which the hero handles separately", () => {
        expect(lapse(base([])).verdict).toBe("clear")
    })
})

/**
 * Same slip, same cause: the fixtures never reached a count of one.
 *
 * Production rendered «1 ασφαλιστήριο έχει ήδη λήξει και άλλα 1 λήγουν μέσα σε
 * 45 ημέρες» — the first clause inflected, the second did not.
 */
describe("the lapse detail agrees with its counts", () => {
    it("uses the singular for one more policy about to lapse", () => {
        const s = lapse(base([policy("a", -20), policy("b", 10)]))
        expect(s.detail?.el).toContain("και άλλο 1 λήγει")
        expect(s.detail?.el).not.toContain("άλλα 1 λήγουν")
        expect(s.detail?.en).toContain("1 more ends within")
    })

    it("uses the plural for two or more", () => {
        const s = lapse(base([policy("a", -20), policy("b", 10), policy("c", 20)]))
        expect(s.detail?.el).toContain("άλλα 2 λήγουν")
        expect(s.detail?.en).toContain("2 more end within")
    })
})

/* ────────────────────────────────────────────────────────────────────────────
 * THE OUTBOUND ARM.
 *
 * The suite above imports ONE function and asserts on its output, so it
 * structurally cannot see an email template — and the worst instance of this
 * invariant lived in one: the day-7 drip's gap tile rendered green over
 * `gapCount === 0` (lib/email/templates/engagement-drip.ts, P1-02), where zero
 * meant "no GapInstance rows", which a portfolio nobody has ever analysed also
 * produces. A green all-clear, mailed to people whose documents were never
 * opened, with colour as the only carrier.
 *
 * This arm enforces "no all-clear where the check could not run" against
 * RENDERED outbound templates:
 *
 *   - The universe is enumerated from the filesystem (lib/email/templates/*.ts
 *     and their exported render functions) — a new template cannot dodge the
 *     guard by not being on a list, because the list is the directory.
 *   - Every enumerated export must be registered below: either rendered in the
 *     never-looked portfolio state and swept for all-clear claims, or skipped
 *     WITH A REASON (repo rule: guards enumerate, exemptions carry reasons).
 *   - The matcher is proven against committed probe fixtures — red on the
 *     removed defect's exact shape, green on the honest disclosure — because a
 *     guard never shown to fail is not a guard.
 * ──────────────────────────────────────────────────────────────────────────── */

const ROOT = process.cwd()
const TEMPLATE_DIR = path.join(ROOT, "lib/email/templates")

/** HTML → the text a reader actually sees (same mechanics as tests/measure). */
function toText(html: string): string {
    return html
        .replace(/<!--[\s\S]*?-->/g, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/\s+/g, " ")
        .trim()
}

/**
 * Reassurance about coverage-gap state. Narrow on purpose: these are CLAIMS
 * that a check ran and found nothing («0 κενά κάλυψης», «δεν εντοπίσαμε»,
 * "all clear"), not mere mentions of gaps — welcome copy saying "discover
 * your coverage gaps" claims nothing. In the never-looked state, ANY match is
 * a lie: the honest rendering states that nobody has looked, which none of
 * these patterns match.
 */
const ALL_CLEAR_CLAIMS: RegExp[] = [
    /\b0\s*κεν[όά]\s+κάλυψης/iu,
    /\b0\s+coverage\s+gaps?/iu,
    /κανένα\s+κενό/iu,
    /\bno\s+(?:coverage\s+)?gaps\b/iu,
    /δεν\s+εντοπίσαμε/iu,
    /δεν\s+εντοπίστηκ/iu,
    /found\s+nothing/iu,
    /nothing\s+that\s+needs\s+action/iu,
    /όλα\s+καλά/iu,
    /\ball\s+clear\b/iu,
    /εντάξει/iu,
    /καλή\s+κάλυψη/iu,
    /πλήρης\s+κάλυψη/iu,
    /fully\s+covered/iu,
    /you(?:'|’)re\s+all\s+set/iu,
    // The home's attention card (A6, 2026-11-25): «Τίποτα δεν χρειάζεται την
    // προσοχή σας αυτή τη στιγμή» rendered under a shield over an empty wallet
    // and over policies nothing had assessed. No pattern above matched it.
    /τίποτα\s+δεν\s+χρειάζεται/iu,
    /nothing\s+needs\s+your\s+attention/iu,
]

function findAllClearClaims(text: string): string[] {
    return ALL_CLEAR_CLAIMS.filter((re) => re.test(text)).map((re) => String(re))
}

/**
 * The portfolio state that matters: policies exist, NOTHING has been analysed.
 * `gapCount: 0` here is zero recorded rows, not a finding of zero gaps.
 */
const NEVER_LOOKED = { policyCount: 3, gapCount: 0, analysedPolicyCount: 0 }

type Rendered = string | { subject?: string; html: string }
type RegistryEntry =
    | { skip: string }
    | {
          render: () => Rendered[]
          /**
           * Pinned debt: the render CURRENTLY violates the invariant, the fix
           * belongs to another brief, and this entry is asserted still-red so
           * whoever fixes it must delete the entry (same pattern as the
           * severity-display migration-debt list).
           */
          knownDefect?: string
      }

const REGISTRY: Record<string, RegistryEntry> = {
    "agent-emails.ts#getAgentApprovalEmail": {
        render: () => [getAgentApprovalEmail({ agentName: "Νίκος", agentEmail: "agent@example.com", agencyName: "Agency" })],
    },
    "agent-emails.ts#getAgentRejectionEmail": {
        render: () => [getAgentRejectionEmail({ agentName: "Νίκος", reason: "Ελλιπή δικαιολογητικά" })],
    },
    "agent-emails.ts#getAgentWelcomeEmail": {
        render: () => [getAgentWelcomeEmail("Νίκος")],
    },
    "base-template.ts#getBaseEmailTemplate": {
        // The shell around every other render; swept with neutral content so a
        // reassuring footer or header could not hide in the chrome.
        render: () => [getBaseEmailTemplate("<p>.</p>", "el"), getBaseEmailTemplate("<p>.</p>", "en")],
    },
    "churn-prevention.ts#getChurnDay7Email": {
        render: () => [
            getChurnDay7Email({ name: "Νίκος", language: "el", expiringPolicies: 0, openGaps: 0 }),
            getChurnDay7Email({ name: "Νίκος", language: "en", expiringPolicies: 0, openGaps: 0 }),
        ],
        // The «Δεν εντοπίσαμε κάτι που να απαιτεί ενέργεια» all-clear was removed (PW-CONTENT-02, review pass 7):
        // the template now says «Δεν έχουμε κάτι νέο να σας δείξουμε». The known-defect pin is deleted as its comment required.
    },
    "churn-prevention.ts#getChurnDay14Email": {
        render: () => [
            getChurnDay14Email({ name: "Νίκος", language: "el" }),
            getChurnDay14Email({ name: "Νίκος", language: "en" }),
        ],
    },
    "churn-prevention.ts#getChurnDay30Email": {
        render: () => [
            getChurnDay30Email({ name: "Νίκος", language: "el" }),
            getChurnDay30Email({ name: "Νίκος", language: "en" }),
        ],
    },
    "churn-prevention.ts#getChurnDay60Email": {
        render: () => [
            getChurnDay60Email({ name: "Νίκος", language: "el" }),
            getChurnDay60Email({ name: "Νίκος", language: "en" }),
        ],
    },
    "dsr-emails.ts#getDeletionApprovedEmail": {
        render: () => [getDeletionApprovedEmail("el"), getDeletionApprovedEmail("en")],
    },
    "dsr-emails.ts#getDeletionRejectedEmail": {
        render: () => [getDeletionRejectedEmail("el", "λόγος"), getDeletionRejectedEmail("en", "reason")],
    },
    "dsr-emails.ts#getDeletionCompletedEmail": {
        render: () => [getDeletionCompletedEmail("el"), getDeletionCompletedEmail("en")],
    },
    "dsr-emails.ts#getDataExportReadyEmail": {
        render: () => [
            getDataExportReadyEmail("el", "https://example.invalid/export"),
            getDataExportReadyEmail("en", "https://example.invalid/export"),
        ],
    },
    "engagement-drip.ts#getWelcomeEmail": {
        render: () => [getWelcomeEmail("el", "Νίκος"), getWelcomeEmail("en", "Νίκος")],
    },
    "engagement-drip.ts#getDay3Email": {
        render: () => [getDay3Email("el", "Νίκος"), getDay3Email("en", "Νίκος")],
    },
    "engagement-drip.ts#getDay7Email": {
        render: () => [
            getDay7Email("el", "Νίκος", NEVER_LOOKED),
            getDay7Email("en", "Νίκος", NEVER_LOOKED),
        ],
    },
    "phrases.ts#counted": {
        skip: "Phrase fragment, not a template — `counted(0, …)` legitimately says «0 κενά» when a CALLER that analysed everything asks it to; the callers' rendered output is what this arm sweeps.",
    },
    "phrases.ts#daysToExpiryPhrase": {
        skip: "Phrase fragment, not a template — swept through the templates that interpolate it.",
    },
    "phrases.ts#greeting": {
        skip: "Phrase fragment, not a template — swept through the templates that interpolate it.",
    },
    "weekly-digest.ts#getWeeklyDigestEmail": {
        render: () => [
            getWeeklyDigestEmail("el", "Νίκος", { renewingSoon: [], newGaps: 0, unreadMessages: 0 }),
            getWeeklyDigestEmail("en", "Νίκος", { renewingSoon: [], newGaps: 0, unreadMessages: 0 }),
        ],
    },
}

/** Exported render functions, from source text — the universe, from disk. */
function exportedFunctions(file: string): string[] {
    const src = readFileSync(path.join(TEMPLATE_DIR, file), "utf-8")
    const names: string[] = []
    const re = /^export\s+(?:async\s+)?(?:function\s+(\w+)|const\s+(\w+)\s*=\s*(?:async\s*)?\()/gm
    let m: RegExpExecArray | null
    while ((m = re.exec(src))) names.push(m[1] ?? m[2])
    return names
}

describe("no outbound template mails an all-clear the engine never earned", () => {
    const files = readdirSync(TEMPLATE_DIR).filter((f) => f.endsWith(".ts")).sort()

    it("enumerates a real universe", () => {
        expect(files.length).toBeGreaterThanOrEqual(7)
        expect(files.flatMap(exportedFunctions).length).toBeGreaterThanOrEqual(15)
    })

    it("every exported template function is registered — render or skip with a reason", () => {
        const missing = files
            .flatMap((f) => exportedFunctions(f).map((fn) => `${f}#${fn}`))
            .filter((key) => !(key in REGISTRY))
        expect(
            missing,
            `Unregistered outbound template exports (add a renderer for the never-looked state, or a skip WITH a reason):\n${missing.join("\n")}`
        ).toEqual([])
    })

    it("carries no stale registry entries for exports that no longer exist", () => {
        const universe = new Set(files.flatMap((f) => exportedFunctions(f).map((fn) => `${f}#${fn}`)))
        const stale = Object.keys(REGISTRY).filter((key) => !universe.has(key))
        expect(stale, `Registry entries with no matching export:\n${stale.join("\n")}`).toEqual([])
    })

    it("no rendered template claims an all-clear in the never-looked state", () => {
        const offenders: string[] = []
        for (const [key, entry] of Object.entries(REGISTRY)) {
            if ("skip" in entry || entry.knownDefect) continue
            for (const rendered of entry.render()) {
                const html = typeof rendered === "string" ? rendered : rendered.html
                const subject = typeof rendered === "string" ? "" : rendered.subject ?? ""
                const claims = findAllClearClaims(`${subject} ${toText(html)}`)
                if (claims.length) offenders.push(`${key}: ${claims.join(", ")}`)
            }
        }
        expect(
            offenders,
            `All-clear claimed where nothing was checked (zero recorded findings is not a finding of zero):\n${offenders.join("\n")}`
        ).toEqual([])
    })

    it("pinned debt is still red — fixing it must delete its registry entry", () => {
        for (const [key, entry] of Object.entries(REGISTRY)) {
            if ("skip" in entry || !entry.knownDefect) continue
            const violating = entry.render().some((rendered) => {
                const html = typeof rendered === "string" ? rendered : rendered.html
                return findAllClearClaims(toText(html)).length > 0
            })
            expect(
                violating,
                `${key} no longer violates the invariant — delete its knownDefect entry so the guard enforces it:\n${entry.knownDefect}`
            ).toBe(true)
        }
    })
})

describe("the outbound matcher is proven against committed probes", () => {
    const probe = (name: string) =>
        readFileSync(path.join(ROOT, "tests/fixtures/guard-probes", name), "utf-8")

    it("flags the basis-free green zero (the removed day-7 tile's exact shape)", () => {
        expect(findAllClearClaims(toText(probe("allclear-basis-free-email.html.txt"))).length).toBeGreaterThan(0)
    })

    it("does not flag the honest disclosure of the same portfolio state", () => {
        expect(findAllClearClaims(toText(probe("allclear-declared-unanalysed-email.html.txt")))).toEqual([])
    })
})

/**
 * The day-7 tile itself, state by state. "0 κενά κάλυψης" (we looked and found
 * none) and «δεν έχει αναλυθεί ακόμη» (we have not looked) must not render
 * identically — and no meaning may ride on colour alone.
 */
describe("the day-7 snapshot tile states its basis in words", () => {
    const el = (stats: { policyCount: number; gapCount: number; analysedPolicyCount: number }) =>
        getDay7Email("el", "Νίκος", stats)

    it("never analysed: no count, no green, and it says nobody has looked", () => {
        const { html } = el(NEVER_LOOKED)
        const text = toText(html)
        expect(text).toContain("Δεν έχει αναλυθεί ακόμη")
        expect(text).toContain("δεν γνωρίζουμε αν υπάρχουν κενά κάλυψης")
        expect(text).not.toMatch(/0\s+Κενά κάλυψης/u)
        expect(html).not.toContain("#F0FDF4")
        expect(findAllClearClaims(text)).toEqual([])
    })

    it("analysed and clean: the zero carries its basis, in words", () => {
        const { html } = el({ policyCount: 3, gapCount: 0, analysedPolicyCount: 3 })
        const text = toText(html)
        expect(text).toMatch(/0\s+Κενά κάλυψης/u)
        expect(text).toContain("Αναλύθηκαν και τα 3 ασφαλιστήρια")
        const en = toText(getDay7Email("en", "Νίκος", { policyCount: 3, gapCount: 0, analysedPolicyCount: 3 }).html)
        expect(en).toContain("All 3 policies analysed")
    })

    it("the two zeros do not render identically", () => {
        const never = toText(el(NEVER_LOOKED).html)
        const clean = toText(el({ policyCount: 3, gapCount: 0, analysedPolicyCount: 3 }).html)
        expect(never).not.toBe(clean)
    })

    it("partially analysed: zero findings is scoped, not green, and the remainder is stated", () => {
        const { html } = el({ policyCount: 3, gapCount: 0, analysedPolicyCount: 1 })
        const text = toText(html)
        expect(text).toContain("Αναλύθηκε 1 από 3 ασφαλιστήρια")
        expect(text).toContain("2 ασφαλιστήρια δεν έχουν αναλυθεί ακόμη.")
        expect(html).not.toContain("#F0FDF4")
    })

    it("findings render amber with the warning text, whatever the colour does", () => {
        const { html } = el({ policyCount: 3, gapCount: 2, analysedPolicyCount: 3 })
        expect(html).toContain("#FEF3C7")
        expect(toText(html)).toContain("2 κενά κάλυψης χρειάζονται προσοχή")
    })

    it("agrees with itself at a count of one", () => {
        const one = toText(el({ policyCount: 1, gapCount: 0, analysedPolicyCount: 1 }).html)
        expect(one).toContain("Αναλύθηκε 1 ασφαλιστήριο")
        const oneEn = toText(getDay7Email("en", "Νίκος", { policyCount: 1, gapCount: 0, analysedPolicyCount: 1 }).html)
        expect(oneEn).toContain("1 policy analysed")
    })

    it("english never-analysed state says so in english", () => {
        const text = toText(getDay7Email("en", "Νίκος", NEVER_LOOKED).html)
        expect(text).toContain("Not analysed yet")
        expect(text).toContain("we do not know whether there are coverage gaps")
    })
})

/* ────────────────────────────────────────────────────────────────────────────
 * THE UPLOAD-SURFACE ARM — "running in the background" is a report, not a promise.
 *
 * Same invariant, fourth surface. The agent upload modal rendered «Η ανάλυση
 * εκτελείται στο παρασκήνιο» whenever the commit SUCCEEDED, while the token
 * gate that decides whether a run may start ran later, inside after() — and
 * on the free agent tier it refused every time. A verdict rendered before the
 * check ran; the check then failed silently.
 *
 *   - The copy is enumerated from the el bundle: every leaf whose text claims
 *     a background run («παρασκήνιο»), plus any inline literal saying so.
 *   - The universe is every client component under components/ and app/ that
 *     calls an agent upload/commit action — enumerated from the filesystem.
 *   - Each reference must sit under the action's own `'queued'` verdict.
 *   - The matcher is proven against committed probes: red on the removed
 *     defect's shape (`result.success && …`), green on the honest one.
 * ──────────────────────────────────────────────────────────────────────────── */
const BACKGROUND_RUN_CLAIM = /παρασκήνιο|in the background/iu
const UPLOAD_ACTION = /\b(?:commitScannedPolicy|addPolicyForCustomer|addCustomerManually|scanPolicyForResolution)\s*\(/

/** Leaf keys of the el bundle whose text claims a background run. */
function backgroundRunKeys(node: unknown, trail: string[] = [], out: Set<string> = new Set()): Set<string> {
    if (typeof node === "string") {
        if (BACKGROUND_RUN_CLAIM.test(node)) out.add(trail[trail.length - 1]!)
        return out
    }
    if (node && typeof node === "object") {
        for (const [key, value] of Object.entries(node as Record<string, unknown>)) backgroundRunKeys(value, [...trail, key], out)
    }
    return out
}

function stripSourceComments(source: string): string {
    return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
}

/**
 * Every reference to background-run copy (a bundle key, or an inline literal)
 * that is not guarded by the action's `'queued'` verdict in the 240 characters
 * before it — the span of one JSX conditional.
 */
export function unguardedBackgroundClaims(source: string, keys: Iterable<string>): string[] {
    const code = stripSourceComments(source)
    const offenders: string[] = []
    const line = (at: number) => code.slice(0, at).split("\n").length
    const guarded = (at: number) => /['"]queued['"]/.test(code.slice(Math.max(0, at - 240), at))
    for (const key of keys) {
        for (const m of code.matchAll(new RegExp(`\\.${key}\\b(?!\\s*[:=(])`, "g"))) {
            if (!guarded(m.index!)) offenders.push(`${key} @ line ${line(m.index!)}`)
        }
    }
    for (const m of code.matchAll(/(['"`])[^'"`\n]*?(?:παρασκήνιο|in the background)[^'"`\n]*?\1/giu)) {
        if (!guarded(m.index!)) offenders.push(`inline ${m[0].slice(0, 40)} @ line ${line(m.index!)}`)
    }
    return offenders
}

function clientComponents(dirAbs: string, out: string[] = []): string[] {
    for (const entry of readdirSync(dirAbs)) {
        if (entry === "node_modules" || entry.startsWith(".")) continue
        const p = path.join(dirAbs, entry)
        if (statSync(p).isDirectory()) clientComponents(p, out)
        else if (entry.endsWith(".tsx") && !/\.(test|spec)\.tsx$/.test(entry)) out.push(p)
    }
    return out
}

describe("no upload surface says the analysis is running unless the action said it was queued", () => {
    const keys = backgroundRunKeys(el)
    const surfaces = ["components", "app"]
        .flatMap((root) => clientComponents(path.join(ROOT, root)))
        .filter((file) => UPLOAD_ACTION.test(stripSourceComments(readFileSync(file, "utf-8"))))

    it("enumerates a real universe (the copy keys from the bundle, the surfaces from disk)", () => {
        expect([...keys]).toContain("analysisStarted")
        expect(surfaces.map((f) => path.relative(ROOT, f))).toContain("components/agent/UploadPolicyModal.tsx")
    })

    it("every background-run claim on an upload surface is guarded by the queued verdict", () => {
        const offenders = surfaces.flatMap((file) =>
            unguardedBackgroundClaims(readFileSync(file, "utf-8"), keys).map((o) => `${path.relative(ROOT, file)}: ${o}`)
        )
        expect(
            offenders,
            "Background-run copy rendered without the action's `analysis === 'queued'` verdict — a promise the " +
                "deferred token gate may break (it does, every time, on the free agent tier):\n" + offenders.join("\n")
        ).toEqual([])
    })

    it("the matcher is proven against committed probes", () => {
        const probe = (name: string) => readFileSync(path.join(ROOT, "tests/fixtures/guard-probes", name), "utf-8")
        const red = unguardedBackgroundClaims(probe("upload-surface-background-unguarded.tsx.txt"), keys)
        expect(red.length).toBe(2)
        expect(red[0]).toMatch(/^analysisStarted @ line/)
        expect(red[1]).toMatch(/^inline/)
        expect(unguardedBackgroundClaims(probe("upload-surface-background-guarded.tsx.txt"), keys)).toEqual([])
    })
})

/* ────────────────────────────────────────────────────────────────────────────
 * THE IN-APP ARM — «Χρειάζεται την προσοχή σας» (journeys audit 2026-11-25, A6).
 *
 * Same invariant, fifth surface. The home's attention card rendered a shield
 * and «Τίποτα δεν χρειάζεται την προσοχή σας αυτή τη στιγμή» whenever it had no
 * items — over an EMPTY wallet, and over policies nothing had ever assessed,
 * directly beneath its own tally saying «Δεν έχουμε ελέγξει ακόμη κανένα
 * ασφαλιστήριο». A check that never ran reported the good outcome.
 *
 *   - The component is rendered, with the real bundles, in the states that
 *     matter: empty wallet (no card), nothing assessed or unknown (no
 *     all-clear), something assessed (an all-clear that NAMES its denominator).
 *   - The universe of call sites is enumerated from the filesystem — every
 *     .tsx under app/ and components/ that renders <AttentionList — and each
 *     must pass `assessedCount`, `openFindingCount` and `policyCount`, without
 *     which the component cannot know whether its empty state was earned.
 *     (`openFindingCount` since 2026-12: the list holds recommendations, so an
 *     empty one sat under a tally of open findings and called it clear.)
 *   - Both scanners are proven against committed probes.
 * ──────────────────────────────────────────────────────────────────────────── */

function attentionLabels(bundle: typeof el | typeof en) {
    const home = bundle.dashboard.home
    return {
        kicker: home.attentionKicker,
        viewAll: home.viewAllActions,
        emptyTitle: home.attentionEmptyTitle,
        emptyTitleOne: home.attentionEmptyTitleOne,
        emptyBody: home.attentionEmptyBody,
        priorityNote: home.recPriorityNote,
    }
}

function renderAttention(bundle: typeof el | typeof en, props: { assessedCount?: number; openFindingCount?: number; policyCount?: number }) {
    return render(
        createElement(AttentionList, {
            items: [],
            totalCount: 0,
            language: bundle === en ? "en" : "el",
            labels: attentionLabels(bundle),
            ...props,
        })
    )
}

describe("the attention card earns its empty state", () => {
    for (const [name, bundle] of [["el", el], ["en", en]] as const) {
        it(`${name}: an empty wallet renders no card at all`, () => {
            const { container } = renderAttention(bundle, { policyCount: 0, assessedCount: 0 })
            expect(container.textContent).toBe("")
        })

        it(`${name}: policies nothing assessed — no all-clear, no shield`, () => {
            const { container } = renderAttention(bundle, { policyCount: 3, assessedCount: 0, openFindingCount: 0 })
            const text = container.textContent ?? ""
            expect(findAllClearClaims(text)).toEqual([])
            expect(container.querySelector("[data-attention-empty]")).toBeNull()
            expect(text).not.toContain(bundle.dashboard.home.attentionEmptyBody)
        })

        it(`${name}: an unknown assessment is treated as none`, () => {
            const { container } = renderAttention(bundle, { policyCount: 3, openFindingCount: 0 })
            expect(findAllClearClaims(container.textContent ?? "")).toEqual([])
            expect(container.querySelector("[data-attention-empty]")).toBeNull()
        })

        for (const [state, openFindingCount] of [["one open finding", 1], ["an unknown finding count", undefined]] as const) {
            it(`${name}: ${state} and no recommendation — still no all-clear`, () => {
                const { container } = renderAttention(bundle, { policyCount: 3, assessedCount: 3, openFindingCount })
                expect(findAllClearClaims(container.textContent ?? "")).toEqual([])
                expect(container.querySelector("[data-attention-empty]")).toBeNull()
            })
        }

        it(`${name}: an assessed portfolio's all-clear names its denominator`, () => {
            const many = renderAttention(bundle, { policyCount: 4, assessedCount: 2, openFindingCount: 0 }).container
            expect(many.querySelector("[data-attention-empty]")?.textContent).toContain("2")
            expect(many.textContent).not.toContain("{assessed}")
            const one = renderAttention(bundle, { policyCount: 4, assessedCount: 1, openFindingCount: 0 }).container
            expect(one.querySelector("[data-attention-empty]")?.textContent).toContain(bundle.dashboard.home.attentionEmptyTitleOne)
        })
    }

    it("the all-clear copy carries its denominator in both bundles", () => {
        expect(el.dashboard.home.attentionEmptyTitle).toContain("{assessed}")
        expect(en.dashboard.home.attentionEmptyTitle).toContain("{assessed}")
    })
})

/** The props text of one JSX opening tag, from just after its name to its closing `>` / `/>` at brace depth 0. */
function jsxPropsAt(source: string, from: number): string {
    let depth = 0
    for (let i = from; i < source.length; i++) {
        const ch = source[i]
        if (ch === "{") depth++
        else if (ch === "}") depth--
        else if (depth === 0 && ch === ">") return source.slice(from, i)
    }
    return source.slice(from)
}

/** Every `<AttentionList` that does not pass all of `assessedCount`, `openFindingCount` and `policyCount`. */
export function attentionListCallsWithoutDenominator(source: string): string[] {
    const code = stripSourceComments(source)
    const offenders: string[] = []
    for (const m of code.matchAll(/<AttentionList\b/g)) {
        const props = jsxPropsAt(code, m.index! + m[0].length)
        const missing = ["assessedCount", "openFindingCount", "policyCount"].filter((prop) => !new RegExp(`\\b${prop}=`).test(props))
        if (missing.length) offenders.push(`line ${code.slice(0, m.index!).split("\n").length}: missing ${missing.join(", ")}`)
    }
    return offenders
}

describe("every <AttentionList> call site passes what its empty state needs — enumerated from disk", () => {
    const sites = ["components", "app"]
        .flatMap((root) => clientComponents(path.join(ROOT, root)))
        .filter((file) => /<AttentionList\b/.test(stripSourceComments(readFileSync(file, "utf-8"))))
        .map((file) => path.relative(ROOT, file))

    it("enumerates a real universe", () => {
        expect(sites).toContain("app/(protected)/dashboard/PolicyholderHome.tsx")
        expect(sites.length).toBeGreaterThanOrEqual(2)
    })

    it("each passes assessedCount, openFindingCount and policyCount", () => {
        const offenders = sites.flatMap((file) =>
            attentionListCallsWithoutDenominator(readFileSync(path.join(ROOT, file), "utf-8")).map((o) => `${file}: ${o}`)
        )
        expect(
            offenders,
            "An <AttentionList> without assessedCount/openFindingCount/policyCount cannot tell an earned empty state " +
                "from one over nothing, or over open findings (A6) — pass derivePortfolioCounts().assessed, the live " +
                "finding count and the policy count:\n" + offenders.join("\n")
        ).toEqual([])
    })

    it("the call-site scanner is proven against committed probes", () => {
        const probe = (name: string) => readFileSync(path.join(ROOT, "tests/fixtures/guard-probes", name), "utf-8")
        const red = attentionListCallsWithoutDenominator(probe("attention-list-unscoped.tsx.txt"))
        expect(red).toHaveLength(2)
        expect(red[0]).toMatch(/missing assessedCount, openFindingCount, policyCount$/)
        expect(red[1]).toMatch(/missing openFindingCount, policyCount$/)
        expect(attentionListCallsWithoutDenominator(probe("attention-list-scoped.tsx.txt"))).toEqual([])
    })

    it("the text matcher is proven against the removed title, and passes the scoped one", () => {
        const [red, green] = readFileSync(path.join(ROOT, "tests/fixtures/guard-probes", "allclear-attention-unscoped.txt"), "utf-8").split("\n---\n")
        expect(findAllClearClaims(red).length).toBeGreaterThan(0)
        expect(findAllClearClaims(green)).toEqual([])
    })
})
