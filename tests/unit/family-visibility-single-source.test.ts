import { describe, expect, it } from "vitest"
import { readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"

/**
 * ONE source for "what family wallets let this person see" (journeys audit
 * 2026-11-25, B9).
 *
 * The defect: /wallet composed the family set inline (memberships by
 * `memberUserId`, then the owners' rows minus `privateToOwner`), and the home
 * did not compose it at all. A family member with no policies of their own
 * saw the family's policies in the wallet, while the home counted zero, sent
 * them to the protection onboarding as a newcomer, and showed the empty-wallet
 * invitation. Two surfaces, two universes, no error anywhere.
 *
 * The rule: a surface that lists or counts the policies a person sees through
 * family membership reads lib/wallet/family-visibility.ts. The per-POLICY
 * decision stays lib/policy-access.ts (getPolicyAccess), which this set form
 * mirrors.
 *
 * THE UNIVERSE: every .ts/.tsx file under app/, lib/ and components/,
 * enumerated from the filesystem at test time. Comments are stripped before
 * matching, so prose naming the predicate neither trips nor satisfies it.
 *
 * WHAT COUNTS AS COMPOSING THE SET — either shape, in code:
 *   (a) a `walletMembership` READ whose `where` names `memberUserId` — "which
 *       wallets does this person belong to";
 *   (b) a `privateToOwner: false` / `privateToOwner: { not: true }` filter —
 *       "the rows a member may open".
 * A file doing either is the source, or is named below with the reason it is
 * not a second copy. Exact in both directions: a new composer fails, and a
 * sanctioned file that stops matching fails until its entry is removed.
 *
 * And the two consumers the defect was about must read the source: /wallet and
 * the home, plus every caller of `shouldEnterProtectionOnboarding` (the
 * redirect that sent members to onboarding), enumerated from the tree.
 *
 * PROBE: tests/fixtures/guard-probes/family-visibility-handrolled.ts.txt is a
 * hand-rolled copy of the wallet's old inline read; the detector must flag
 * both of its shapes or the guard has gone blind.
 */

const ROOT = process.cwd()
const SOURCE = "lib/wallet/family-visibility.ts"

const SANCTIONED: Record<string, string> = {
    [SOURCE]: "the source: familyWalletsOf (a) and familySharedPolicyWhere (b)",
    "lib/policy-access.ts":
        "the per-POLICY decision (getPolicyAccess): one membership row for ONE owner; this module is its set form",
    "app/(protected)/account/family/page.tsx":
        "manages the membership rows themselves («Πορτοφόλια στα οποία συμμετέχετε», leave); lists and counts no policies",
    "app/(protected)/account/family/actions.ts":
        "writes membership rows (invite, leave) by their compound key; reads no policies",
    "lib/services/compliance.service.ts":
        "the Art. 15 export of the person's membership ROWS — what we hold about them, not what they can see",
}

function walk(dir: string, out: string[] = []): string[] {
    for (const entry of readdirSync(dir)) {
        if (entry === "node_modules" || entry === ".next") continue
        const full = path.join(dir, entry)
        if (statSync(full).isDirectory()) walk(full, out)
        else if (/\.(ts|tsx)$/.test(entry)) out.push(full)
    }
    return out
}

/** Strip // and /* comments, keeping string contents (a lexer, so "https://…" survives). */
function stripComments(source: string): string {
    let out = ""
    let i = 0
    while (i < source.length) {
        const c = source[i]
        const next = source[i + 1]
        if (c === "/" && next === "/") {
            while (i < source.length && source[i] !== "\n") i++
            continue
        }
        if (c === "/" && next === "*") {
            i += 2
            while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) i++
            i += 2
            continue
        }
        if (c === '"' || c === "'" || c === "`") {
            const quote = c
            out += c
            i++
            while (i < source.length && source[i] !== quote) {
                if (source[i] === "\\") {
                    out += source[i] + (source[i + 1] ?? "")
                    i += 2
                    continue
                }
                out += source[i]
                i++
            }
            out += source[i] ?? ""
            i++
            continue
        }
        out += c
        i++
    }
    return out
}

/** The balanced ( … ) or { … } span starting at `open`. */
function balanced(src: string, open: number): string {
    const [o, c] = src[open] === "{" ? ["{", "}"] : ["(", ")"]
    let depth = 0
    for (let i = open; i < src.length; i++) {
        if (src[i] === o) depth++
        else if (src[i] === c) {
            depth--
            if (depth === 0) return src.slice(open, i + 1)
        }
    }
    return src.slice(open)
}

const MEMBERSHIP_READ = /\bwalletMembership\s*\.\s*(findMany|findFirst|findFirstOrThrow|findUnique|findUniqueOrThrow|count|groupBy|aggregate)\s*\(/g
const NON_PRIVATE_FILTER = /\bprivateToOwner\s*:\s*(false\b|\{\s*not\s*:\s*true\s*\})/

/** Which of the two composing shapes a source carries (comments stripped). */
export function familySetShapes(raw: string): { membershipByMember: boolean; nonPrivateFilter: boolean } {
    const src = stripComments(raw)
    let membershipByMember = false
    MEMBERSHIP_READ.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = MEMBERSHIP_READ.exec(src))) {
        const args = balanced(src, MEMBERSHIP_READ.lastIndex - 1)
        // The WHERE block only: selecting `memberUserId` (who is in MY wallet)
        // is the owner's side, not the member's set.
        const where = /\bwhere\s*:\s*\{/.exec(args)
        if (!where) continue
        const block = balanced(args, where.index + where[0].length - 1)
        if (/\bmemberUserId\b/.test(block)) membershipByMember = true
    }
    return { membershipByMember, nonPrivateFilter: NON_PRIVATE_FILTER.test(src) }
}

const files = ["app", "lib", "components"]
    .flatMap((root) => walk(path.join(ROOT, root)))
    .map((file) => path.relative(ROOT, file).split(path.sep).join("/"))

const composers = files.filter((file) => {
    const shapes = familySetShapes(readFileSync(path.join(ROOT, file), "utf8"))
    return shapes.membershipByMember || shapes.nonPrivateFilter
})

/** Files that import the source module. */
const importers = files.filter((file) =>
    /from\s+["']@\/lib\/wallet\/family-visibility["']/.test(stripComments(readFileSync(path.join(ROOT, file), "utf8")))
)

describe("the family-visible set has one source", () => {
    it("walks a real tree (the scan is not vacuous)", () => {
        expect(files.length).toBeGreaterThan(500)
        expect(composers).toContain(SOURCE)
    })

    it("no file composes the set outside the source and the sanctioned readers", () => {
        const unsanctioned = composers.filter((file) => !(file in SANCTIONED)).sort()
        expect(
            unsanctioned,
            "These files read memberships by member, or filter policies to the non-private ones, " +
                "outside lib/wallet/family-visibility.ts. Read the set from that module (familyWalletsOf / " +
                "familySharedPolicyWhere / countFamilySharedPolicies), or add the file to SANCTIONED with " +
                `the reason it is not a second copy:\n  ${unsanctioned.join("\n  ")}`
        ).toEqual([])
    })

    it("every sanctioned entry still matches — a stale exemption is removed, not kept", () => {
        const stale = Object.keys(SANCTIONED).filter((file) => !composers.includes(file)).sort()
        expect(stale).toEqual([])
    })

    it("/wallet and the home both read the source", () => {
        expect(importers).toContain("app/(protected)/wallet/page.tsx")
        expect(importers).toContain("app/(protected)/dashboard/PolicyholderHome.tsx")
    })

    it("every caller of the onboarding redirect counts what is shared, from the source", () => {
        const callers = files.filter(
            (file) =>
                file !== "lib/services/protection-profile/state.ts" &&
                /\bshouldEnterProtectionOnboarding\s*\(/.test(stripComments(readFileSync(path.join(ROOT, file), "utf8")))
        )
        expect(callers.length).toBeGreaterThan(0)
        for (const file of callers) {
            const src = stripComments(readFileSync(path.join(ROOT, file), "utf8"))
            expect(importers, `${file} decides the onboarding redirect without the family set`).toContain(file)
            expect(src, `${file} passes no shared count`).toMatch(/\bsharedPolicyCount\s*:/)
            expect(src).toMatch(/\bcountFamilySharedPolicies\s*\(/)
        }
    })
})

describe("the detector sees a hand-rolled copy (probe)", () => {
    const probe = readFileSync(
        path.join(ROOT, "tests/fixtures/guard-probes/family-visibility-handrolled.ts.txt"),
        "utf8"
    )

    it("flags both composing shapes in the probe", () => {
        expect(familySetShapes(probe)).toEqual({ membershipByMember: true, nonPrivateFilter: true })
    })

    it("reads code, not prose: the same shapes inside comments are not a composer", () => {
        const commented = probe
            .split("\n")
            .map((line) => `// ${line}`)
            .join("\n")
        expect(familySetShapes(commented)).toEqual({ membershipByMember: false, nonPrivateFilter: false })
    })

    it("an OWNER-keyed membership read (who is in MY wallet) is not the member's set", () => {
        const ownerSide = `db.walletMembership.findMany({ where: { walletOwnerUserId: userId, status: "active" }, select: { memberUserId: true } })`
        expect(familySetShapes(ownerSide).membershipByMember).toBe(false)
    })
})
