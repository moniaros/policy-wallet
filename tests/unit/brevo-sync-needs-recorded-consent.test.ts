import { describe, expect, it } from "vitest"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative, sep } from "node:path"

/**
 * A person reaches a Brevo contact list only from something they recorded
 * (journeys audit 2026-11-25, A16).
 *
 * `app/auth/callback/route.ts` called `createBrevoContact` with
 * `BREVO_LIST_ID_USERS` / `BREVO_LIST_ID_AGENTS` on EVERY OAuth sign-in — a
 * list membership for each Google/LinkedIn login, although that path collects
 * no marketing consent and the email signup never did the same
 * (`marketingConsent` is hard-coded "false" there). Brevo is the marketing
 * processor; a list nobody opted into is a lawful-basis problem, not a CRM
 * detail.
 *
 * Universe: every file under app/, lib/ and components/ that CALLS
 * `createBrevoContact(` (comments stripped), enumerated from the filesystem.
 * Each must be named below with the record it syncs FROM, and that record must
 * be written before the call in the same file. A sign-in/up path (app/auth,
 * lib/auth) may never call it, whatever the allowlist says.
 *
 * Probe: tests/fixtures/guard-probes/brevo-sync-on-login.ts.txt is the removed
 * callback block; fed through the same check as app/auth/callback/route.ts it
 * must fail.
 */

const ROOT = process.cwd()
const ROOTS = ["app", "lib", "components"]
/** A call, not the definition in lib/brevo.ts. */
const CALL = /(?<!function\s+)\bcreateBrevoContact\s*\(/

/** The record a caller syncs from, as a pattern that must occur BEFORE the call. */
const RECORDED_BASIS: Record<string, { record: RegExp; why: string }> = {
    "app/api/v1/newsletter/subscribe/route.ts": {
        record: /formSubmission\.create\s*\(/,
        why: "The visitor's own newsletter subscription, persisted as a form_submissions row before the sync; the only caller that joins a list.",
    },
    "app/api/contact/route.ts": {
        record: /formSubmission\.create\s*\(/,
        why: "The visitor's enquiry, persisted first; stored as a contact so the owner can reply, with NO list membership (no listIds).",
    },
}
/** Callers allowed to put someone on a LIST (listIds). Everything else syncs a bare contact at most. */
const MAY_JOIN_LIST = new Set(["app/api/v1/newsletter/subscribe/route.ts"])

function code(source: string): string {
    return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1")
}

function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((entry) => {
        if (entry === "node_modules" || entry === ".next") return []
        const full = join(dir, entry)
        if (statSync(full).isDirectory()) return sourceFiles(full)
        return /\.tsx?$/.test(entry) ? [full] : []
    })
}

/** Why `source`, living at `file`, may not call createBrevoContact — or [] when it may. */
export function brevoViolations(file: string, source: string): string[] {
    const text = code(source)
    const at = text.search(CALL)
    if (at < 0) return []
    if (/^(app\/auth|lib\/auth)\//.test(file)) {
        return [`${file}: a sign-in/sign-up path adds people to Brevo — no consent is recorded there`]
    }
    const basis = RECORDED_BASIS[file]
    if (!basis) return [`${file}: calls createBrevoContact with no recorded basis declared in RECORDED_BASIS`]
    const violations: string[] = []
    const recordedAt = text.search(basis.record)
    if (recordedAt < 0 || recordedAt > at) violations.push(`${file}: syncs to Brevo before (or without) writing the record it syncs from`)
    if (!MAY_JOIN_LIST.has(file) && /\blistIds\s*:/.test(text.slice(at, at + 600))) {
        violations.push(`${file}: puts the contact on a Brevo LIST without an opt-in`)
    }
    return violations
}

const callers = ROOTS.flatMap((dir) => sourceFiles(join(ROOT, dir)))
    .map((file) => relative(ROOT, file).split(sep).join("/"))
    .filter((file) => CALL.test(code(readFileSync(join(ROOT, file), "utf8"))))

describe("Brevo contacts come from a recorded consent (A16)", () => {
    it("finds the callers at all — an empty universe is a broken guard", () => {
        expect(callers).toContain("app/api/v1/newsletter/subscribe/route.ts")
        expect(callers).toContain("app/api/contact/route.ts")
    })

    it("the OAuth callback no longer syncs anyone", () => {
        expect(callers).not.toContain("app/auth/callback/route.ts")
    })

    it("every caller syncs from a record it wrote first, and only an opt-in joins a list", () => {
        const violations = callers.flatMap((file) => brevoViolations(file, readFileSync(join(ROOT, file), "utf8")))
        expect(violations).toEqual([])
        for (const file of Object.keys(RECORDED_BASIS)) expect(RECORDED_BASIS[file].why.length, file).toBeGreaterThan(40)
    })
})

describe("probe: the check rejects the removed login sync", () => {
    const probe = readFileSync(join(ROOT, "tests/fixtures/guard-probes/brevo-sync-on-login.ts.txt"), "utf8")

    it("flags it at the callback's path", () => {
        expect(brevoViolations("app/auth/callback/route.ts", probe)).toHaveLength(1)
    })

    it("flags it anywhere else that declares no basis", () => {
        expect(brevoViolations("lib/services/some-new-sync.ts", probe)[0]).toMatch(/no recorded basis/)
    })

    it("flags an allowlisted caller that joins a list it may not", () => {
        const contactWithList = `await db.formSubmission.create({ data })\nawait createBrevoContact({ email, listIds: [3] })`
        expect(brevoViolations("app/api/contact/route.ts", contactWithList)[0]).toMatch(/LIST/)
    })
})
