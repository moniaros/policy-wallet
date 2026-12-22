import { describe, it, expect } from "vitest"
import { readFileSync, existsSync, readdirSync } from "node:fs"
import { globSync } from "glob"
import { FILTERED, SENSITIVE_PATH_SEGMENTS, redactSensitiveQueryParams, scrubBreadcrumb, scrubEvent, scrubEventForBrowser, scrubText } from "@/lib/observability/sentry-scrub"
import { emailDomain, emailFingerprint, redactEmails } from "@/lib/observability/pii"

/**
 * Sentry is a processor outside the DSR export and erasure paths. Anything that
 * reaches it is not in the export a customer is entitled to and is not deleted
 * when they ask to be forgotten — so it must not contain them.
 */
describe("nothing personal reaches the error tracker", () => {
    it("redacts addresses, IBANs and Greek tax ids from any string", () => {
        expect(scrubText("bounced for maria@example.gr")).toBe("bounced for <redacted:email>")
        expect(scrubText("iban GR1601101250000000012300695")).toBe("iban <redacted:iban>")
        expect(scrubText("afm EL123456789 rejected")).toBe("afm <redacted:taxid> rejected")
    })

    it("scrubs the message, the tags and the exception value", () => {
        const event = scrubEvent({
            message: "Brevo send failed (400): invalid recipient nikos@example.gr",
            tags: { email_to: "nikos@example.gr", endpoint: "/api/v1/x" },
            exception: { values: [{ value: "could not reach nikos@example.gr" }] },
        } as any)

        expect(JSON.stringify(event)).not.toContain("nikos@example.gr")
        // Non-personal fields survive: scrubbing must not cost us the diagnosis.
        expect(event.tags.endpoint).toBe("/api/v1/x")
    })

    it("never throws away an error report to protect against a leak", () => {
        // A scrubber that can throw turns a reportable error into no report at
        // all, which is a worse failure than the one it guards.
        const weird: any = { message: 42, tags: "not-an-object", exception: { values: "nope" } }
        expect(() => scrubEvent(weird)).not.toThrow()
        expect(scrubEvent(weird)).toBe(weird)
    })

    it("keeps the operational signal that made the leak tempting", () => {
        // The reason call sites logged the address was to answer "same person
        // again?" and "whole domain down?". Both survive without the address.
        expect(emailDomain("Maria@Example.GR")).toBe("example.gr")
        expect(emailFingerprint("maria@example.gr")).toBe(emailFingerprint("MARIA@Example.gr "))
        expect(emailFingerprint("maria@example.gr")).not.toContain("maria")
        expect(redactEmails("failed for maria@example.gr")).toMatch(/^failed for <email:[0-9a-f]{12}>$/)
    })
})

/**
 * Security review 2026-11-25, L1. The claim, verify and reset links carry the
 * token and the address in the query string, and `sendDefaultPii: false` does
 * nothing for a URL: a browser event's `request.url` and every navigation or
 * fetch breadcrumb quoted them whole.
 */
describe("no link token or address reaches the error tracker inside a URL", () => {
    const CLAIM = "https://policywallet.gr/auth/reset-password?token=6f1c2a4e-1111-4222-8333-944455556666&email=maria%40example.gr&claim=1"

    it("filters the values of token, email, code, access_token and refresh_token — and nothing else", () => {
        expect(redactSensitiveQueryParams(CLAIM)).toBe(
            `https://policywallet.gr/auth/reset-password?token=${FILTERED}&email=${FILTERED}&claim=1`,
        )
        expect(redactSensitiveQueryParams("/auth/callback?code=abc123&next=%2Fwallet")).toBe(`/auth/callback?code=${FILTERED}&next=%2Fwallet`)
        // Supabase's implicit flow puts the session in the FRAGMENT.
        expect(redactSensitiveQueryParams("/auth/confirm#access_token=eyJ.a.b&refresh_token=t3lrjaccdywa&type=recovery")).toBe(
            `/auth/confirm#access_token=${FILTERED}&refresh_token=${FILTERED}&type=recovery`,
        )
        // A bare query string, and parameter names in another case.
        expect(redactSensitiveQueryParams("token=abc&Email=x%40y.gr")).toBe(`token=${FILTERED}&Email=${FILTERED}`)
        // Lookalike names are not parameters we filter.
        expect(redactSensitiveQueryParams("/x?mytoken=keep&postcode=10558&tokens=keep")).toBe("/x?mytoken=keep&postcode=10558&tokens=keep")
        // A path without a query is untouched.
        expect(redactSensitiveQueryParams("/wallet/abc/edit")).toBe("/wallet/abc/edit")
        // Idempotent.
        expect(redactSensitiveQueryParams(redactSensitiveQueryParams(CLAIM))).toBe(redactSensitiveQueryParams(CLAIM))
    })

    it("catches a link quoted, percent-encoded, inside another URL's parameter", () => {
        const signin = `/auth/signin?callbackUrl=${encodeURIComponent("/auth/verify-email?token=abc-123&email=maria@example.gr")}`
        const out = redactSensitiveQueryParams(signin)
        expect(out).not.toContain("abc-123")
        expect(out).not.toContain("maria")
        expect(out).toContain("callbackUrl=%2Fauth%2Fverify-email%3Ftoken%3D")
    })

    it("catches it however many times it was encoded — a chain of redirects encodes it again at each step", () => {
        let link = "/auth/reset-password?token=TOKEN123&email=maria@example.gr&claim=1"
        let invite = "/invite/TOKEN999"
        for (let depth = 1; depth <= 4; depth++) {
            link = encodeURIComponent(link)
            invite = encodeURIComponent(invite)
            for (const nested of [link, invite]) {
                const out = redactSensitiveQueryParams(`/auth/signin?callbackUrl=${nested}&x=keep`)
                expect(out, `encoded ${depth}×`).not.toMatch(/TOKEN|maria/)
                expect(out).toMatch(/^\/auth\/signin\?callbackUrl=%.*&x=keep$/)
            }
            // The parameter after the token survives at every depth.
            expect(redactSensitiveQueryParams(link)).toMatch(/claim%(25)*3D1$/)
        }
    })

    it("scrubs request.url, every query_string shape and the Referer", () => {
        const asString = scrubEvent({
            request: {
                url: CLAIM,
                query_string: "token=6f1c2a4e&email=maria%40example.gr&claim=1",
                headers: { Referer: "https://policywallet.gr/auth/verify-email?token=zzz&email=a%40b.gr", "User-Agent": "UA" },
            },
        } as any)
        const flat = JSON.stringify(asString)
        expect(flat).not.toContain("6f1c2a4e")
        expect(flat).not.toContain("maria")
        expect(flat).not.toContain("zzz")
        expect(asString.request.query_string).toBe(`token=${FILTERED}&email=${FILTERED}&claim=1`)
        expect(asString.request.headers["User-Agent"]).toBe("UA")

        const asObject = scrubEvent({ request: { query_string: { token: "t", email: "e@x.gr", claim: "1" } } } as any)
        expect(asObject.request.query_string).toEqual({ token: FILTERED, email: FILTERED, claim: "1" })

        const asPairs = scrubEvent({ request: { query_string: [["code", "c"], ["next", "/wallet"]] } } as any)
        expect(asPairs.request.query_string).toEqual([["code", FILTERED], ["next", "/wallet"]])
    })

    it("scrubs navigation, fetch/xhr and Node http breadcrumbs, before recording and again on the event", () => {
        const navigation = scrubBreadcrumb({
            category: "navigation",
            data: { from: "/auth/signin", to: "/auth/reset-password?token=abc&email=m%40x.gr&claim=1" },
        })
        expect(navigation.data.to).toBe(`/auth/reset-password?token=${FILTERED}&email=${FILTERED}&claim=1`)
        expect(navigation.data.from).toBe("/auth/signin")

        const fetchCrumb = scrubBreadcrumb({
            category: "fetch",
            data: { method: "POST", url: "/api/auth/verify?token=abc", status_code: 200 },
        })
        expect(fetchCrumb.data).toEqual({ method: "POST", url: `/api/auth/verify?token=${FILTERED}`, status_code: 200 })

        const http = scrubBreadcrumb({ category: "http", data: { url: "https://x/auth/callback", "http.query": "?code=abc&next=/" } })
        expect(http.data["http.query"]).toBe(`?code=${FILTERED}&next=/`)

        // Crumbs that reach the event without passing beforeBreadcrumb.
        const event = scrubEvent({
            breadcrumbs: [
                { category: "xhr", data: { url: "/api/x?email=m%40x.gr" } },
                { category: "navigation", data: { to: "/auth/verify-email?token=leak" } },
            ],
        } as any)
        expect(JSON.stringify(event)).not.toMatch(/leak|m%40x/)
    })

    it("scrubs the URLs a transaction carries in its request and span data", () => {
        const tx = scrubEvent({
            type: "transaction",
            transaction: "/auth/verify-email",
            request: { url: "https://policywallet.gr/auth/verify-email?token=tx-leak&email=a%40b.gr" },
            contexts: { trace: { data: { "url.full": "https://policywallet.gr/auth/verify-email?token=tx-leak" } } },
            spans: [{ description: "GET /invite/tx-leak", data: { "http.url": "/api/auth/verify-email?token=tx-leak", "http.method": "POST" } }],
        } as any)
        expect(JSON.stringify(tx)).not.toContain("tx-leak")
        expect(tx.spans[0].data["http.method"]).toBe("POST")
    })

    it("never throws away a breadcrumb or an event over a malformed URL field", () => {
        const weirdCrumb: any = { message: 7, data: "not-an-object" }
        expect(() => scrubBreadcrumb(weirdCrumb)).not.toThrow()
        expect(scrubBreadcrumb(weirdCrumb)).toBe(weirdCrumb)

        const weirdEvent: any = { request: { url: 5, query_string: 9, headers: "x" }, breadcrumbs: [null, 3], spans: [null] }
        expect(() => scrubEvent(weirdEvent)).not.toThrow()
        expect(scrubEvent(weirdEvent)).toBe(weirdEvent)
    })
})

describe("a credential in the URL PATH is filtered too (security review 2026-11-25, L1)", () => {
    it("the invite token, raw or quoted inside another URL", () => {
        expect(redactSensitiveQueryParams("https://www.policywallet.gr/invite/3f9a0c1d2e4b5a6978c0d1e2f3a4b5c6")).toBe(`https://www.policywallet.gr/invite/${FILTERED}`)
        expect(redactSensitiveQueryParams("/auth/signin?callbackUrl=%2Finvite%2F3f9a0c1d2e4b5a69")).toBe(`/auth/signin?callbackUrl=%2Finvite%2F${FILTERED}`)
        expect(redactSensitiveQueryParams("/invite/abc?x=1#y")).toBe(`/invite/${FILTERED}?x=1#y`)
        // Hex tokens start with any of 0-9a-f — including the letters of «Filtered».
        for (const token of ["deadbeef00112233", "e3b0c44298fc1c14", "f00d", "Filtered1"]) {
            expect(redactSensitiveQueryParams(`/invite/${token}`), token).toBe(`/invite/${FILTERED}`)
        }
        // Idempotent: a second pass leaves the marker alone.
        expect(redactSensitiveQueryParams(`/invite/${FILTERED}`)).toBe(`/invite/${FILTERED}`)
    })

    it("leaves look-alike paths alone", () => {
        for (const path of ["/api/v1/invites/inv_123", "/invite", "/invite/", "/agent/invite-history"]) {
            expect(redactSensitiveQueryParams(path)).toBe(path)
        }
    })

    it("knows every route whose segment is a token — enumerated from the app tree", () => {
        // A dynamic segment named like a credential, e.g. app/(public)/invite/[token].
        const routes = (readdirSync("app", { recursive: true, withFileTypes: true }) as Array<{ name: string; parentPath?: string; path?: string; isDirectory(): boolean }>)
            .filter((d) => d.isDirectory() && /^\[(token|code|secret|key|shareToken|linkToken)\]$/.test(d.name))
            .map((d) => `${(d.parentPath ?? d.path ?? "").replace(/\\/g, "/")}/${d.name}`)
        expect(routes.length, "the glob sees the invite route at all").toBeGreaterThan(0)
        for (const route of routes) {
            const parent = route.split("/").slice(-2, -1)[0]
            expect(SENSITIVE_PATH_SEGMENTS as readonly string[], `${route}: add "${parent}" to SENSITIVE_PATH_SEGMENTS`).toContain(parent)
        }
    })
})

describe("every live Sentry runtime is wired to the scrubber", () => {
    // Three runtimes, three inits. One of them silently not scrubbing is
    // exactly the shape of the bug this file was written for.
    const CONFIGS = ["sentry.server.config.ts", "sentry.edge.config.ts", "instrumentation-client.ts"]

    for (const file of CONFIGS) {
        it(`${file} sets beforeSend, beforeSendTransaction, beforeBreadcrumb and sendDefaultPii:false`, () => {
            const source = readFileSync(file, "utf-8")
            expect(source, `${file} does not scrub outbound events`).toContain("beforeSend: scrubEvent")
            expect(source, `${file} does not scrub outbound transactions`).toContain("beforeSendTransaction: scrubEvent")
            expect(source, `${file} records breadcrumbs unscrubbed`).toContain("beforeBreadcrumb: scrubBreadcrumb")
            expect(source).toMatch(/sendDefaultPii:\s*false/)
        })
    }

    it("no dead Sentry config pretends to be configuration", () => {
        // `sentry.client.config.ts` was read by nothing under Next 16, so its
        // ignore-list and its development drop were inert while the docs told
        // engineers to edit it. A file that looks like config but is loaded by
        // nobody is worse than no file.
        expect(existsSync("sentry.client.config.ts")).toBe(false)
    })

    it("the client never reports a developer's own branch to production", () => {
        const source = readFileSync("instrumentation-client.ts", "utf-8")
        expect(source).toMatch(/enabled:\s*process\.env\.NODE_ENV === "production"/)
    })
})

describe("no call site hands a raw address to Sentry", () => {
    it("no Sentry tag is assigned a bare email field", () => {
        const files = globSync("{app,lib,components}/**/*.{ts,tsx}", { ignore: "**/node_modules/**" })
        const offenders: string[] = []

        for (const file of files) {
            const source = readFileSync(file, "utf-8")
            if (!source.includes("Sentry.capture")) continue

            // Look only inside the options object of a capture call.
            for (const match of source.matchAll(/Sentry\.capture\w+\([\s\S]{0,600}?\n\s*\}\)/g)) {
                const block = match[0]
                if (!/\btags\s*:/.test(block)) continue
                // `email_domain` / `emailFingerprint(...)` are the sanctioned
                // forms; a bare `email:`/`email_to:` value is the leak.
                if (/\b(?:email|email_to|to|recipient)\s*:\s*(?!.*(?:Fingerprint|Domain|redact))[\w.[\]]*\b(?:email|to)\b/i.test(block)) {
                    offenders.push(`${file}: ${block.slice(0, 120).replace(/\s+/g, " ")}`)
                }
            }
        }

        expect(offenders, `raw address passed to Sentry:\n${offenders.join("\n")}`).toEqual([])
    })
})

it("filters the injected listener failure while still scrubbing ordinary tagName errors", () => {
    const frames = [{ function: "top.addEventListener" }, { function: "addEL_hook" }]
    const exception = {
        type: "TypeError",
        value: "Cannot read properties of null (reading 'tagName')",
        stacktrace: { frames },
    }
    const event = { type: undefined, exception: { values: [exception] }, request: { url: "https://example.org/?token=secret" } }
    expect(scrubEventForBrowser(event)).toBeNull()
    frames[1].function = "signup"
    expect(scrubEventForBrowser(event)?.request?.url).not.toContain("secret")
    expect(scrubEventForBrowser(event)).not.toBeNull()
})
