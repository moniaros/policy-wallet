/**
 * The one open-redirect guard (security review 2026-11-25, M4).
 *
 * Every `callbackUrl` / `next` / `returnTo` / `redirectTo` value that came from
 * a URL, a form or a client payload goes through `safeInternalPath` before it
 * reaches `router.push`, `router.replace`, `redirect()` or a `Location` header.
 *
 * Why a parser and not a prefix check. The hand-rolled guards this replaces all
 * read `startsWith("/") && !startsWith("//")`, and the WHATWG URL parser — which
 * the Next router, `redirect()` and every browser use to resolve the target —
 * does not agree with that reading:
 *
 *   - `\` is a path separator in http(s) URLs, so `/\evil.example` is the
 *     protocol-relative `//evil.example` and lands off-site.
 *   - ASCII tab and newline are deleted anywhere in the input, so `/\t/evil`
 *     is `//evil` too, and leading C0 controls and spaces are stripped.
 *   - Dot segments are resolved, so `/.//evil` passes a prefix check, parses as
 *     same-origin, and SERIALISES as `//evil` — which is off-site the moment it
 *     is handed on. The output is checked, not just the input.
 *
 * So the candidate is screened for the characters the parser rewrites, parsed
 * against a fixed internal origin, required to stay on it, and returned in its
 * normalised form (`pathname + search + hash`) so that the string the caller
 * navigates to is the string that was checked.
 *
 * A percent-encoded backslash (`/%5Cevil`) is NOT rejected: the parser leaves
 * it encoded in the pathname, it never acts as a separator, and the result is
 * a same-origin path that simply 404s. Rejecting it would buy nothing.
 *
 * `tests/unit/redirect-sanitiser-single-source.test.ts` fails on a new
 * hand-rolled `startsWith("//")` guard anywhere under app/, lib/, components/.
 */

const INTERNAL_ORIGIN = "https://internal.invalid"

/** C0 controls and DEL — the parser strips or rewrites several of them. */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/

/**
 * A same-origin path to navigate to, or `fallback`.
 *
 * `fallback` is returned verbatim; it is the caller's own constant and is not
 * re-validated. Pass `""` to learn whether the candidate was usable (a
 * successful result always starts with "/").
 */
export function safeInternalPath(candidate: unknown, fallback: string): string {
    if (typeof candidate !== "string") return fallback
    if (candidate.includes("\\")) return fallback
    if (CONTROL_CHARACTER.test(candidate)) return fallback
    if (!candidate.startsWith("/")) return fallback
    if (candidate.startsWith("//")) return fallback

    let parsed: URL
    try {
        parsed = new URL(candidate, INTERNAL_ORIGIN)
    } catch {
        return fallback
    }
    if (parsed.origin !== INTERNAL_ORIGIN) return fallback

    const path = `${parsed.pathname}${parsed.search}${parsed.hash}`
    // Dot-segment resolution can manufacture a protocol-relative result.
    if (!path.startsWith("/") || path.startsWith("//")) return fallback
    return path
}
