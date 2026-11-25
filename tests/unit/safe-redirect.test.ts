/**
 * `safeInternalPath` — the one open-redirect guard (security review
 * 2026-11-25, M4). Every case below is a string the WHATWG URL parser (and so
 * the Next router, `redirect()` and the browser) reads differently from a
 * `startsWith("/") && !startsWith("//")` check.
 */

import { describe, expect, it } from "vitest"

import { safeInternalPath } from "@/lib/auth/safe-redirect"
import { sanitizeReturnPath } from "@/lib/navigation/return-to"

const FALLBACK = "/dashboard"

describe("safeInternalPath — refuses every off-site reading", () => {
    it.each([
        // The reported bypass: `\` is a path separator in http(s) URLs.
        ["/\\evil.example", "backslash after the slash"],
        ["/\\evil.example/login", "backslash, with a path"],
        ["/\\\\evil", "two backslashes"],
        ["/x\\y", "a backslash anywhere"],
        // Protocol-relative.
        ["//evil", "protocol-relative"],
        ["//evil.example/path?x=1", "protocol-relative with a path"],
        // Control characters: tab and newline are DELETED by the parser.
        ["\t//evil", "leading tab before //"],
        ["/\t/evil", "tab between the slashes"],
        ["/\n/evil", "newline between the slashes"],
        ["/\r/evil", "carriage return between the slashes"],
        ["/\u0000evil", "NUL"],
        ["/wallet\u007f", "DEL"],
        // Not a path at all.
        ["javascript:alert(1)", "javascript: scheme"],
        ["https://evil", "absolute URL"],
        ["http://evil.example/x", "absolute http URL"],
        ["evil.example", "bare host"],
        [" /wallet", "leading space (the parser would strip it)"],
        ["", "empty string"],
        // Same-origin by the parser, protocol-relative once serialised.
        ["/.//evil", "dot segment that collapses to //"],
        ["/a/..//evil", "parent segment that collapses to //"],
    ])("%j (%s) → fallback", (candidate) => {
        expect(safeInternalPath(candidate, FALLBACK)).toBe(FALLBACK)
    })

    it.each([[undefined], [null], [42], [{ toString: () => "/wallet" }], [["/wallet"]], [true]])(
        "a non-string (%j) → fallback",
        (candidate) => {
            expect(safeInternalPath(candidate, FALLBACK)).toBe(FALLBACK)
        },
    )
})

describe("safeInternalPath — keeps a genuine in-app path", () => {
    it("returns pathname + search + hash unchanged for a normal path", () => {
        expect(safeInternalPath("/wallet?x=1#y", FALLBACK)).toBe("/wallet?x=1#y")
        expect(safeInternalPath("/", FALLBACK)).toBe("/")
        expect(safeInternalPath("/wallet/abc/edit?returnTo=%2Fdashboard", FALLBACK)).toBe("/wallet/abc/edit?returnTo=%2Fdashboard")
    })

    it("returns the NORMALISED form, so what is navigated to is what was checked", () => {
        expect(safeInternalPath("/wallet/../admin", FALLBACK)).toBe("/admin")
        expect(safeInternalPath("/ok path?q=a b", FALLBACK)).toBe("/ok%20path?q=a%20b")
    })

    it("treats a percent-encoded backslash as an ordinary same-origin path", () => {
        // Decision: `%5C` stays encoded in the pathname — the parser never
        // turns it into a separator — so the result is a same-origin path that
        // 404s, not an off-site hop. Rejecting it would buy nothing.
        expect(safeInternalPath("/%5Cevil", FALLBACK)).toBe("/%5Cevil")
        expect(safeInternalPath("/%5C%5Cevil.example", FALLBACK)).toBe("/%5C%5Cevil.example")
        expect(safeInternalPath("/%2F%2Fevil", FALLBACK)).toBe("/%2F%2Fevil")
    })

    it("returns the caller's fallback verbatim, including the empty string", () => {
        expect(safeInternalPath("//evil", "")).toBe("")
        expect(safeInternalPath("//evil", "/home")).toBe("/home")
    })
})

describe("sanitizeReturnPath delegates to the same guard", () => {
    it("keeps its null-on-reject shape and closes the tab bypass it had", () => {
        expect(sanitizeReturnPath("/wallet/abc?tab=analysis")).toBe("/wallet/abc?tab=analysis")
        expect(sanitizeReturnPath("/\t/evil.example")).toBeNull()
        expect(sanitizeReturnPath("/.//evil.example")).toBeNull()
        expect(sanitizeReturnPath("/\\evil.example")).toBeNull()
        expect(sanitizeReturnPath(null)).toBeNull()
        expect(sanitizeReturnPath("")).toBeNull()
    })
})
