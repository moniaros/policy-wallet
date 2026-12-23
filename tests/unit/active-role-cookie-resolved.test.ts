import { globSync, readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { resolveActiveRole } from "@/lib/auth/role-routing"

/**
 * The active-role cookie is a preference, and it outlives the account that set
 * it: signing in as an admin and then as an agent in the same browser left
 * "admin" behind. Pages that trusted it raw sent the agent to /dashboard, while
 * the proxy, which resolves it against the account's roles, let them through.
 * So every reader has to resolve it.
 */
const READS = /\.get\(\s*(?:ACTIVE_ROLE_COOKIE|["'`]pw_active_role["'`])\s*\)/g
const RESOLVED = /resolve(?:ActiveRole|RequestRole)\(/

const unresolved = (source: string) => {
    const reads = source.match(READS)?.length ?? 0
    return reads > 0 && !RESOLVED.test(source)
}

const files = globSync(["app/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}", "components/**/*.{ts,tsx}", "proxy.ts"])

describe("the active-role cookie is never trusted raw", () => {
    it("finds the known readers", () => {
        const readers = files.filter((file) => readFileSync(file, "utf-8").match(READS))
        expect(readers).toContain("app/(protected)/market-desk/page.tsx")
        expect(readers).toContain("proxy.ts")
    })

    it("every reader resolves it against the account's own roles", () => {
        expect(files.filter((file) => unresolved(readFileSync(file, "utf-8")))).toEqual([])
    })

    it("goes red on a raw read", () => {
        expect(unresolved(readFileSync("tests/fixtures/guard-probes/active-role-cookie-raw.ts.txt", "utf-8"))).toBe(true)
    })

    it.each([undefined, "", "admin", "policyholder", "garbage"])("an agent-only account is an agent with %s stored", (cookie) => {
        expect(resolveActiveRole("agent", cookie)).toBe("agent")
    })

    it("a second role the account does hold is still a choice", () => {
        expect(resolveActiveRole("policyholder, agent", "agent")).toBe("agent")
        expect(resolveActiveRole("policyholder, agent", "policyholder")).toBe("policyholder")
    })
})
