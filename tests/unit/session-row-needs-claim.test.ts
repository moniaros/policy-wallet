import { describe, expect, it } from "vitest"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"

/**
 * A session reaches a user row only through the claim check (security review
 * 2026-11-25, C1 — docs/audits/access-changes-security-review-2026-11-25.md).
 *
 * Supabase hands out an identity for any address (the anon key is public and
 * "Confirm email" is off), so an identity whose address matches a row proves
 * nothing about the inbox. `lib/auth-helpers.ts` refuses a row nobody has
 * claimed (`rowIsClaimed`); four copies of "getUser, then find the row by
 * email" in wallet/actions.ts did not, and now go through it.
 *
 * Universe: every .ts/.tsx under app/, lib/ and components/, plus proxy.ts,
 * read from disk. A file that both reads a Supabase session AND reads user
 * rows must be one of the files below, each of which decides the claim itself
 * — and must call `rowIsClaimed`. Anything else gets the row from
 * getAuthenticatedUser / getAuthenticatedUserOrNull.
 */

const ROOTS = ["app", "lib", "components"]
const EXTRA = ["proxy.ts"]

const ALLOWED: Record<string, string> = {
    "lib/auth-helpers.ts": "the resolver itself: refuses an unclaimed row in both helpers",
    "app/auth/claim/page.tsx": "exists to tell a claimed row from an unclaimed one; writes nothing",
    "app/auth/actions.ts": "claimAccountFromSession: completes a claim only on proof of the inbox",
    "app/auth/callback/route.ts": "the code exchange: decides proof and claim itself (review M1)",
}

const READS_SESSION = /\bauth\.(getUser|exchangeCodeForSession|getClaims|getSession)\(/
const READS_USER_ROW = /\.user\.(findUnique|findFirst|findMany|findUniqueOrThrow|findFirstOrThrow)\(|\b(FROM|JOIN)\s+users\b/i

function strip(src: string): string {
    return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")
}

function collect(dir: string): string[] {
    if (!existsSync(dir)) return []
    return readdirSync(dir).flatMap((name) => {
        const p = join(dir, name)
        if (/(^|\/)(node_modules|\.next)$/.test(p)) return []
        if (statSync(p).isDirectory()) return collect(p)
        return /\.tsx?$/.test(name) && !/\.d\.ts$/.test(name) ? [p] : []
    })
}

export function bindsSessionToRow(src: string): boolean {
    const code = strip(src)
    return READS_SESSION.test(code) && READS_USER_ROW.test(code)
}

describe("a session reaches a user row only through the claim check", () => {
    const files = [...ROOTS.flatMap(collect), ...EXTRA.filter(existsSync)]

    it("sees the tree at all — an empty universe is a broken guard", () => {
        expect(files.length).toBeGreaterThan(500)
    })

    it("no file binds a session to a row outside the allowed resolvers", () => {
        const offenders = files.filter((f) => !(f in ALLOWED) && bindsSessionToRow(readFileSync(f, "utf8")))
        expect(offenders, "read the row through getAuthenticatedUser / getAuthenticatedUserOrNull (lib/auth-helpers.ts)").toEqual([])
    })

    it("every allowed resolver decides the claim itself", () => {
        for (const file of Object.keys(ALLOWED)) {
            expect(existsSync(file), `${file} is allowlisted but gone — delete its entry`).toBe(true)
            const code = strip(readFileSync(file, "utf8"))
            expect(bindsSessionToRow(code), `${file} no longer binds a session to a row — delete its entry`).toBe(true)
            expect(code, `${file} must call rowIsClaimed`).toMatch(/\browIsClaimed\(/)
        }
        // Both helpers, not one of them.
        expect(strip(readFileSync("lib/auth-helpers.ts", "utf8")).match(/\browIsClaimed\(/g)?.length ?? 0).toBeGreaterThanOrEqual(2)
    })

    it("the committed probe turns it red", () => {
        const probe = readFileSync("tests/fixtures/guard-probes/session-row-unclaimed.ts.txt", "utf8")
        expect(bindsSessionToRow(probe)).toBe(true)
    })
})
