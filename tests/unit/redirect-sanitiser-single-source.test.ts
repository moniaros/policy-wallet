/**
 * GUARD: one open-redirect guard, not many (security review 2026-11-25, M4).
 *
 * Every hand-rolled redirect guard in the tree read
 * `startsWith("/") && !startsWith("//")`, and every one of them let
 * `/\evil.example` through — the URL parser reads a backslash as a slash, so
 * the "single-slash path" was a protocol-relative URL to another host. The
 * copies had drifted, too: one rejected a backslash but not a tab, one
 * checked only `startsWith("/")`, one checked nothing at all.
 *
 * `safeInternalPath` (lib/auth/safe-redirect.ts) is now the only place that
 * decides whether a redirect target is in-app. This guard enumerates every
 * .ts/.tsx under app/, lib/ and components/ FROM THE FILESYSTEM and fails on a
 * `startsWith("//")` check written near a callback / next / redirect / return
 * variable anywhere else.
 *
 * Probe: tests/fixtures/guard-probes/redirect-sanitiser.tsx.txt (the old
 * sign-in guard). Copied under app/ it turns this file red.
 */

import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { globSync } from "glob"

const ROOT = process.cwd()
const HELPER = "lib/auth/safe-redirect.ts"

/**
 * Files allowed to carry a hand-rolled check, each with the reason. An entry
 * whose file no longer needs it fails the last test below: a stale exemption
 * is a hole the next regression walks through.
 */
const EXEMPT: Record<string, string> = {
    // pending: applied by the access fix in the same PR (another change owns
    // this file; its `next` guard moves to safeInternalPath there).
    "app/auth/callback/route.ts": "pending: applied by the access fix in the same PR",
}

const HAND_ROLLED = /startsWith\(\s*["'`]\/\/["'`]\s*\)/
/** Names a redirect target goes by in this codebase. */
const REDIRECT_WORD = /callback|redirect|\bnext\b|return(?:To|Path|Url|_to)|["'`]return["'`]/i
/** Lines above a match that can name the variable (a multi-line function). */
const LOOKBEHIND = 8
const LOOKAHEAD = 2

/** 1-based line numbers of hand-rolled redirect checks in `source`. */
export function handRolledRedirectChecks(source: string): number[] {
    const lines = source.split(/\r?\n/)
    const hits: number[] = []
    lines.forEach((line, i) => {
        if (!HAND_ROLLED.test(line)) return
        const window = lines.slice(Math.max(0, i - LOOKBEHIND), i + 1 + LOOKAHEAD).join("\n")
        if (REDIRECT_WORD.test(window)) hits.push(i + 1)
    })
    return hits
}

function universe(): string[] {
    return globSync("{app,lib,components}/**/*.{ts,tsx}", {
        cwd: ROOT,
        ignore: ["**/node_modules/**", "**/*.d.ts"],
        posix: true,
    }).sort()
}

describe("GUARD — redirect targets are checked by safeInternalPath alone (M4)", () => {
    it("enumerates the real tree, not a list", () => {
        const files = universe()
        // A broken glob would pass vacuously; anchor it to files that exist.
        expect(files.length).toBeGreaterThan(500)
        for (const known of [HELPER, "app/auth/signin/page.tsx", "app/auth/step-up/page.tsx", "lib/navigation/return-to.ts"]) {
            expect(files, known).toContain(known)
        }
    })

    it("no file but the helper hand-rolls a `startsWith(\"//\")` redirect check", () => {
        const offences: string[] = []
        for (const file of universe()) {
            if (file === HELPER || file in EXEMPT) continue
            const hits = handRolledRedirectChecks(readFileSync(join(ROOT, file), "utf8"))
            for (const line of hits) offences.push(`${file}:${line}`)
        }
        expect(
            offences,
            `hand-rolled redirect guard — use safeInternalPath from @/lib/auth/safe-redirect:\n${offences.join("\n")}`,
        ).toEqual([])
    })

    it("the sites M4 named route through the helper", () => {
        for (const file of [
            "app/auth/signin/page.tsx",
            "app/auth/step-up/page.tsx",
            "app/auth/step-up/StepUpClient.tsx",
            "app/auth/handover/page.tsx",
            "app/auth/social/actions.ts",
            "app/onboarding/actions.ts",
            "lib/navigation/return-to.ts",
        ]) {
            const src = readFileSync(join(ROOT, file), "utf8")
            expect(src, file).toMatch(/import \{ safeInternalPath \} from "@\/lib\/auth\/safe-redirect"/)
            expect(src, file).toMatch(/safeInternalPath\(/)
        }
    })

    it("the probe fixture turns the guard red", () => {
        const probe = readFileSync(join(ROOT, "tests/fixtures/guard-probes/redirect-sanitiser.tsx.txt"), "utf8")
        // The old sign-in function (14) and the inline step-up shape (21).
        expect(handRolledRedirectChecks(probe)).toEqual([14, 21])
    })

    it("every exemption is still needed", () => {
        for (const [file, reason] of Object.entries(EXEMPT)) {
            const hits = handRolledRedirectChecks(readFileSync(join(ROOT, file), "utf8"))
            expect(hits.length, `${file} no longer hand-rolls a check — delete its exemption (${reason})`).toBeGreaterThan(0)
        }
    })
})
