import { describe, expect, it } from "vitest"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative, sep } from "node:path"

/**
 * No unpaginated Supabase `listUsers()` anywhere in the tree (journeys audit
 * 2026-11-25, A11).
 *
 * The GoTrue admin API answers `listUsers()` with ONE page (50 users by
 * default). Every private "find the auth user by email" that called it bare
 * worked in development and failed silently in production once the project
 * passed the first page: the link-based password reset answered «Δεν βρέθηκε
 * λογαριασμός» (app/auth/actions.ts), the verify-email action quietly skipped
 * confirming the Supabase user (app/auth/verify-email/actions.ts), the public
 * verify route did the same (app/api/auth/verify/route.ts), and an operator
 * script reported «all in sync» over a fraction of the users.
 * `lib/supabase/admin.ts` had documented the defect and offered the paginated
 * lookup for months; the callers were never moved.
 *
 * Universe: every source file in the repository, enumerated from the
 * filesystem (app, lib, components, scripts — anything that is not a
 * dependency, build output or test). Rule: outside `lib/supabase/admin.ts`, a
 * `listUsers(` call must name a `page` — i.e. it walks pages itself, as the
 * GDPR erasure engine and the OTP reset route do. A bare or page-less call
 * fails. New code should not page by hand at all: use
 * `lookupSupabaseAuthUserByEmail` / `getSupabaseAuthUserByEmail` /
 * `listAllSupabaseAuthUsers`.
 *
 * Probe: tests/fixtures/guard-probes/supabase-list-users-bare.ts.txt is the
 * helper this audit found, verbatim in shape; it is fed through the same
 * scanner below and must be flagged.
 */

const ROOT = process.cwd()
const HELPER = "lib/supabase/admin.ts"
const SKIP_DIRS = new Set([
    "node_modules",
    ".next",
    ".git",
    ".claude",
    ".vercel",
    "coverage",
    "playwright-report",
    "test-results",
    // Tests mock the admin client; the probes live here too, as .txt.
    "tests",
    "public",
])
const SOURCE = /\.(ts|tsx|js|jsx|mjs|cjs)$/

function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((entry) => {
        if (SKIP_DIRS.has(entry)) return []
        const full = join(dir, entry)
        const stat = statSync(full)
        if (stat.isDirectory()) return sourceFiles(full)
        return SOURCE.test(entry) ? [full] : []
    })
}

/** Source without comments, so prose that names the defect is never graded as code. */
function code(source: string): string {
    return source
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(^|\s)\/\/.*$/gm, "$1")
}

/** The argument text of every `listUsers(` call, balanced on parentheses. */
export function listUsersCalls(source: string): string[] {
    const text = code(source)
    const calls: string[] = []
    const re = /\blistUsers\s*\(/g
    let match: RegExpExecArray | null
    while ((match = re.exec(text))) {
        let depth = 1
        let i = match.index + match[0].length
        const start = i
        while (i < text.length && depth > 0) {
            if (text[i] === "(") depth++
            else if (text[i] === ")") depth--
            i++
        }
        calls.push(text.slice(start, i - 1))
    }
    return calls
}

/** Calls that read one page and stop: no argument, or an argument with no `page`. */
export function unpaginatedCalls(source: string): string[] {
    return listUsersCalls(source).filter((args) => !/\bpage\b/.test(args))
}

const files = sourceFiles(ROOT).map((file) => relative(ROOT, file).split(sep).join("/"))
const callers = files.filter((file) => listUsersCalls(readFileSync(join(ROOT, file), "utf8")).length > 0)

describe("Supabase listUsers is always paginated", () => {
    it("enumerates the real universe — an empty scan is a broken guard", () => {
        expect(files.length).toBeGreaterThan(500)
        // The helper and the one hand-paginated caller that is allowed to exist.
        // (The emailed-code reset route paged by hand too until it moved onto
        // the shared helper through lib/auth/password-reset.ts.)
        expect(callers).toContain(HELPER)
        expect(callers).toContain("lib/services/gdpr-erasure.service.ts")
        expect(callers).not.toContain("app/api/auth/reset-password/route.ts")
    })

    it("no file outside lib/supabase/admin.ts reads a single page", () => {
        const offenders = callers
            .filter((file) => file !== HELPER)
            .flatMap((file) =>
                unpaginatedCalls(readFileSync(join(ROOT, file), "utf8")).map((args) => `${file}: listUsers(${args.trim()})`)
            )
        expect(
            offenders,
            "Unpaginated listUsers() reads ONE page of auth users and misses everyone after it. " +
                "Use lookupSupabaseAuthUserByEmail / getSupabaseAuthUserByEmail / listAllSupabaseAuthUsers from lib/supabase/admin.ts.",
        ).toEqual([])
    })

    it("the auth paths this audit found now go through the helper", () => {
        for (const file of ["app/auth/actions.ts", "app/auth/verify-email/actions.ts", "app/api/auth/verify/route.ts"]) {
            expect(listUsersCalls(readFileSync(join(ROOT, file), "utf8")), file).toEqual([])
        }
    })
})

describe("probe: the scanner rejects the defect it exists for", () => {
    const probe = readFileSync(join(ROOT, "tests/fixtures/guard-probes/supabase-list-users-bare.ts.txt"), "utf8")

    it("flags the bare call in the committed probe", () => {
        expect(unpaginatedCalls(probe)).toHaveLength(2)
    })

    it("does not grade a mention in a comment, and passes a paginated call", () => {
        expect(unpaginatedCalls("// the old code called admin.listUsers() here\nconst x = 1")).toEqual([])
        expect(unpaginatedCalls("/* listUsers() */ await admin.auth.admin.listUsers({ page, perPage })")).toEqual([])
        expect(unpaginatedCalls("await admin.auth.admin.listUsers({ perPage: 1000 })")).toHaveLength(1)
    })
})
