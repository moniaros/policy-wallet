/**
 * The last line of defence before an event leaves for Sentry.
 *
 * The call sites are where PII is supposed to be handled — `lib/observability/pii.ts`
 * gives them a fingerprint and a domain to log instead of an address. This is
 * the net under that, because "remember not to log the customer's email" is a
 * rule that holds until the next person adds a `captureException` in a hurry,
 * and the failure is silent: nothing breaks, an address is simply in a
 * third-party index for ever.
 *
 * Deliberately dependency-free. This runs in the edge runtime as well as Node,
 * where `node:crypto` does not exist, so it redacts to a constant marker rather
 * than a hash. Call sites that want a correlatable fingerprint compute it
 * themselves, where crypto is available and the value is actually useful.
 *
 * Scope is deliberately narrow — messages, tag values, and exception messages
 * get the full `scrubText` pass. Stack traces are left alone: rewriting them
 * would corrupt the one thing an error report exists to preserve, and
 * `sendDefaultPii: false` already keeps cookies and IPs out.
 *
 * URLs get ONE narrower pass, because `sendDefaultPii: false` does not touch
 * them (security review 2026-11-25, L1). The claim, verify and reset links
 * carry `token=` and `email=` in the query string, and a browser event's
 * `request.url`, its Referer, and every navigation/fetch breadcrumb quote the
 * URL whole. Only the VALUES of the parameters in `SENSITIVE_QUERY_PARAMS` are
 * replaced; the path, the other parameters and the breadcrumb trail survive,
 * because they are the diagnosis. Session Replay goes through none of the
 * `before*` hooks an event does — see `scrubReplayRecordingEvent`.
 */

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi

/** Greek AFM/VAT: nine digits, optionally EL-prefixed. */
const GREEK_TAX_ID_PATTERN = /\b(?:EL)?\d{9}\b/gi

/** IBAN, Greek and otherwise. */
const IBAN_PATTERN = /\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/g

/**
 * A document file name.
 *
 * The user's own file name is meant to be kept nowhere, and no code path puts
 * one in an event today — but this is the sink where the *next* one would
 * land, and unlike a database row a Sentry event cannot be migrated after the
 * fact. A file name is disclosive on its own: `LIFE_POLICY.pdf` names a life
 * component and `NIKOS_ETHNIKI_2026.pdf` names a person and an insurer.
 *
 * The storage UUID keys (`<uuid>.pdf`) match too. Redacting those costs
 * nothing — the key is in the message for correlation, and the event still
 * carries policyId/documentId, which are what anyone debugging actually uses.
 */
const FILE_NAME_PATTERN = /\b[\p{L}\p{N}_ .()[\]-]{1,120}\.(?:pdf|jpe?g|png|webp|heic|docx?)\b/giu

/**
 * Credentials. SEC-01.
 *
 * A Supabase session object reached the Vercel runtime logs eight times because
 * `_recoverAndRefresh` throws with the whole session interpolated into the
 * message, and nothing between that throw and the platform's log sink removed
 * it. `scrubText` redacted email, IBAN, tax id and file names — and would have
 * passed an access token and a refresh token straight through.
 *
 * Two shapes are needed, not one. The access token is a JWT and is recognisable
 * on sight; the refresh token is a SHORT OPAQUE STRING (`t3lrjaccdywa`) with no
 * distinguishing shape whatsoever. Only its JSON key identifies it, so pattern
 * matching on the value alone can never find it — the key/value form below is
 * the arm that catches the credential that actually matters, since a refresh
 * token outlives the 1-hour access token it mints.
 */
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g
const TOKEN_FIELD_PATTERN =
    /("(?:access_token|refresh_token|provider_token|provider_refresh_token|id_token|api_key|apikey|client_secret|service_role_key)"\s*:\s*)"[^"]*"/gi
const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi
const SUPABASE_SECRET_PATTERN = /\b(?:sb_secret_|sbp_|eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9)[A-Za-z0-9._-]{8,}/g

/**
 * Remove anything that could be replayed as a credential.
 *
 * Exported on its own because the sink that leaked was NOT Sentry — it was an
 * unhandled throw in middleware going straight to the platform's log. Anything
 * that logs an error outside Sentry has to be able to reach this directly.
 */
export function redactCredentials(value: string): string {
    return value
        .replace(TOKEN_FIELD_PATTERN, '$1"<redacted:credential>"')
        .replace(JWT_PATTERN, "<redacted:jwt>")
        .replace(SUPABASE_SECRET_PATTERN, "<redacted:key>")
        .replace(BEARER_PATTERN, "Bearer <redacted:credential>")
}

export function scrubText(value: string): string {
    return redactCredentials(value)
        .replace(EMAIL_PATTERN, "<redacted:email>")
        .replace(IBAN_PATTERN, "<redacted:iban>")
        .replace(GREEK_TAX_ID_PATTERN, "<redacted:taxid>")
        .replace(FILE_NAME_PATTERN, "<redacted:filename>")
}

/**
 * Query parameters whose VALUE is a credential or an address. `token` and
 * `email` are what the claim / verify / reset links carry; `code` is the
 * OAuth/PKCE exchange code on `/auth/callback`; the two Supabase tokens arrive
 * in the URL FRAGMENT on an implicit-flow redirect, which is why `#` counts as
 * a parameter boundary below.
 */
export const SENSITIVE_QUERY_PARAMS = ["token", "email", "code", "access_token", "refresh_token"] as const

/** Sentry's own marker for a value it removed. */
export const FILTERED = "[Filtered]"

/**
 * `name=value` for a sensitive name, at a parameter boundary: the start of the
 * string (a bare query string), `?`, `&`, `#` — or their percent-encoded forms,
 * so a link quoted inside another URL (`?callbackUrl=%2Fauth%2Freset-password
 * %3Ftoken%3D…`) is caught as well. The boundary is what keeps `mytoken=` and
 * `postcode=` intact. The value runs to the next separator, whitespace or quote.
 *
 * `%(?:25)*` is "encoded any number of times": each further encoding of `%3F`
 * only turns its `%` into `%25` (`%253F`, `%25253F`), so one pattern covers
 * every depth a chain of redirects can produce, without decoding the string.
 */
const SENSITIVE_QUERY_PARAM_PATTERN = new RegExp(
    `((?:^|[?&#]|%(?:25)*(?:3F|26|23))(?:${SENSITIVE_QUERY_PARAMS.join("|")})(?:=|%(?:25)*3D))(?:(?!%(?:25)*(?:26|23))[^&#\\s"'<>])+`,
    "gi",
)

/**
 * Replace the values of the sensitive query parameters in any URL-ish string —
 * an absolute URL, a path with a query, a bare query string, a fragment.
 * Everything else in the string is left exactly as it was.
 */
export function redactSensitiveQueryParams(value: string): string {
    return value.replace(SENSITIVE_QUERY_PARAM_PATTERN, `$1${FILTERED}`).replace(SENSITIVE_PATH_SEGMENT_PATTERN, `$1${FILTERED}`)
}

/**
 * Route segments that ARE a credential: the invite link `/invite/<token>`
 * (app/(public)/invite/[token]). Whoever holds that URL holds the invite, so
 * it leaves the browser only with the token replaced (security review
 * 2026-11-25, L1). Enumerated from the app tree by
 * tests/unit/sentry-pii-scrub.test.ts, which fails on a new `[token]` route.
 */
export const SENSITIVE_PATH_SEGMENTS = ["invite"] as const
const SENSITIVE_PATH_SEGMENT_PATTERN = new RegExp(
    `((?:^|/|%(?:25)*2F)(?:${SENSITIVE_PATH_SEGMENTS.join("|")})(?:/|%(?:25)*2F))(?!\\[Filtered\\])[^/?#&\\s"'<>%]+`,
    "gi",
)

const SENSITIVE_PARAM_NAMES = new Set<string>(SENSITIVE_QUERY_PARAMS)

function isSensitiveParamName(name: unknown): boolean {
    return typeof name === "string" && SENSITIVE_PARAM_NAMES.has(name.toLowerCase())
}

/**
 * `request.query_string` comes in all three of Sentry's shapes: a string, an
 * object, or an array of `[key, value]` pairs.
 */
function scrubQueryString(query: unknown): unknown {
    if (typeof query === "string") return redactSensitiveQueryParams(query)
    if (Array.isArray(query)) {
        return query.map((pair) =>
            Array.isArray(pair) && pair.length >= 2 && isSensitiveParamName(pair[0]) ? [pair[0], FILTERED] : pair,
        )
    }
    if (query && typeof query === "object") {
        const out: Record<string, unknown> = {}
        for (const [key, value] of Object.entries(query)) {
            out[key] = isSensitiveParamName(key) ? FILTERED : value
        }
        return out
    }
    return query
}

/**
 * Every top-level string in a breadcrumb's or span's `data`. The URL lives
 * under different keys per source — `url` (fetch/xhr), `from`/`to`
 * (navigation), `http.query`/`http.fragment` (Node http) — and the pattern
 * only ever rewrites a sensitive `name=value`, so a non-URL string passes
 * through untouched.
 */
function scrubUrlishData(data: unknown): void {
    if (!data || typeof data !== "object" || Array.isArray(data)) return
    const record = data as Record<string, unknown>
    for (const [key, value] of Object.entries(record)) {
        if (typeof value === "string") record[key] = redactSensitiveQueryParams(value)
    }
}

/**
 * Scrub a breadcrumb before the SDK records it. Shaped as a `beforeBreadcrumb`.
 * Never returns null: a dropped breadcrumb is a hole in the diagnosis, and the
 * values are what leak, not the crumb.
 */
export function scrubBreadcrumb<T extends Record<string, any>>(breadcrumb: T): T {
    const b = breadcrumb as Record<string, any>
    try {
        if (typeof b.message === "string") b.message = redactSensitiveQueryParams(b.message)
        scrubUrlishData(b.data)
    } catch {
        // Never lose a breadcrumb to the scrubber.
    }
    return breadcrumb
}

function scrubRequestUrls(request: unknown): void {
    if (!request || typeof request !== "object") return
    const r = request as Record<string, any>
    if (typeof r.url === "string") r.url = redactSensitiveQueryParams(r.url)
    if (r.query_string !== undefined) r.query_string = scrubQueryString(r.query_string)
    if (r.headers && typeof r.headers === "object") {
        for (const [key, value] of Object.entries(r.headers)) {
            // The browser SDK reports `document.referrer` here, and a same-origin
            // referrer is the full previous URL — the verify link included.
            if (typeof value === "string" && key.toLowerCase() === "referer") {
                ;(r.headers as Record<string, unknown>)[key] = redactSensitiveQueryParams(value)
            }
        }
    }
}

/**
 * Scrub an outbound Sentry event in place-ish and return it.
 *
 * Shaped as a `beforeSend` so both runtimes can pass it straight through, and
 * defensive throughout: an exception raised while scrubbing would lose the
 * error we were trying to report, which is worse than the leak we are closing.
 */
export function scrubEvent<T extends Record<string, any>>(event: T): T {
    // The Sentry `Event` type is a large union; this function only ever reaches
    // for a handful of optional fields and tolerates their absence, so a local
    // `any` view is honest rather than a bypass.
    const e = event as Record<string, any>
    try {
        if (typeof e.message === "string") {
            e.message = scrubText(e.message)
        }

        if (e.tags && typeof e.tags === "object") {
            for (const [key, value] of Object.entries(e.tags)) {
                if (typeof value === "string") {
                    ;(e.tags as Record<string, unknown>)[key] = scrubText(value)
                }
            }
        }

        const values = e.exception?.values
        if (Array.isArray(values)) {
            for (const entry of values) {
                if (entry && typeof entry.value === "string") {
                    entry.value = scrubText(entry.value)
                }
            }
        }

        // `logentry` is what the SDK builds for a parameterised message; the
        // formatted string lands here rather than in `message`.
        if (e.logentry && typeof e.logentry.message === "string") {
            e.logentry.message = scrubText(e.logentry.message)
        }
    } catch {
        // Never lose an error report to the scrubber.
    }

    // URLs (L1). A separate guard, so a malformed field above cannot leave a
    // token in the request or the trail below, and vice versa.
    try {
        scrubRequestUrls(e.request)
        if (typeof e.transaction === "string") e.transaction = redactSensitiveQueryParams(e.transaction)

        // Breadcrumbs already passed `beforeBreadcrumb`; scrubbed again here so
        // an init that forgot to wire it, or a crumb attached to the scope by
        // hand, still cannot carry a token out.
        const crumbs = Array.isArray(e.breadcrumbs) ? e.breadcrumbs : e.breadcrumbs?.values
        if (Array.isArray(crumbs)) {
            for (const crumb of crumbs) {
                if (crumb && typeof crumb === "object") scrubBreadcrumb(crumb)
            }
        }

        // A transaction event (`beforeSendTransaction`) quotes URLs in its
        // spans' and its root span's data, and a fetch span is NAMED after its
        // URL's path — `GET /invite/<token>` for a prefetch of that page.
        if (Array.isArray(e.spans)) {
            for (const span of e.spans) {
                scrubUrlishData(span?.data)
                if (typeof span?.description === "string") span.description = redactSensitiveQueryParams(span.description)
            }
        }
        scrubUrlishData(e.contexts?.trace?.data)

        // A `replay_event` lists every URL and route the recording visited.
        redactUrlsDeep(e.urls)
        redactUrlsDeep(e.segment_names)
    } catch {
        // Never lose an error report to the scrubber.
    }
    return event
}

/**
 * Session Replay. A recording is not an event: `beforeSend`, `beforeSendTransaction`
 * and `beforeBreadcrumb` never see it, and it quotes the page URL in three places
 * of its own — the recorder's page events (`Meta.href` and every link in a DOM
 * snapshot), the replay's own breadcrumb/navigation events, and the `urls` list
 * of the `replay_event` that announces it. Masking covers text and inputs, not
 * addresses. Each place needs its own hook:
 *
 *   - `scrubReplayRecorder(integration)` — the recorder's events. The SDK's
 *     `beforeAddRecordingEvent` is called for custom events ONLY (10.78,
 *     `maybeApplyCallback`), so this goes in as a recorder plugin through the
 *     integration's private options. tests/unit/sentry-replay-scrub.test.ts runs
 *     the real SDK, so an upgrade that moves them fails there.
 *   - `beforeAddRecordingEvent: scrubReplayRecordingEvent` — the custom events.
 *   - `replayEventScrub` — the `replay_event`.
 */
export function scrubReplayRecordingEvent<T>(event: T): T {
    redactUrlsDeep(event)
    return event
}

/** Every string below `node`, in place. Stylesheet text is large and carries no link of ours. */
function redactUrlsDeep(node: unknown): void {
    if (!node || typeof node !== "object") return
    const record = node as Record<string, unknown>
    for (const key of Object.keys(record)) {
        const value = record[key]
        if (typeof value === "string") {
            if (key === "_cssText") continue
            const redacted = redactSensitiveQueryParams(value)
            if (redacted !== value) record[key] = redacted
        } else {
            redactUrlsDeep(value)
        }
    }
}

export function scrubReplayRecorder<T extends object>(integration: T): T {
    const { _recordingOptions: options } = integration as { _recordingOptions?: { plugins?: unknown[] } }
    if (options) {
        options.plugins = [
            ...(options.plugins ?? []),
            { name: "policywallet/scrub-urls", options: {}, eventProcessor: scrubReplayRecordingEvent },
        ]
    }
    return integration
}

/** An SDK integration, because `prepareEvent` is the one hook a `replay_event` passes. */
export const replayEventScrub = {
    name: "ReplayEventScrub",
    processEvent<T extends { type?: string }>(event: T): T {
        return event.type === "replay_event" ? scrubEvent(event) : event
    },
}

// next start also uses NODE_ENV=production. Skip initialization entirely
// on loopback, even if a developer has a working deployment DSN configured.
export function isLocalTelemetryOrigin(...origins: (string | undefined)[]): boolean {
    return origins.some(origin => {
        if (!origin) return false
        try {
            const host = new URL(origin).hostname.toLowerCase().replace(/\.$/, "")
            return host === "localhost" || host.endsWith(".localhost") || host === "[::1]" ||
                host === "0.0.0.0" || /^127\.\d+\.\d+\.\d+$/.test(host)
        } catch { return false }
    })
}

/**
 * A DSN we should actually initialise with, or undefined.
 *
 * `.env.example` ships `https://your-sentry-dsn@sentry.io/project-id`, so every
 * developer who copies it gets a DSN that Sentry parses, rejects, and complains
 * about — twice per page load, on every page (292 occurrences across 146 routes
 * in the 2026-08-21 sweep). That volume is not harmless: it is what a real
 * console error hides behind.
 *
 * Treated as unset rather than fixed up, because a placeholder DSN means "no
 * Sentry configured here" and Sentry disables itself cleanly on `undefined`.
 */
export function resolveSentryDsn(raw: string | undefined): string | undefined {
    const dsn = raw?.trim()
    if (!dsn) return undefined
    if (/your-sentry-dsn|project-id|<[^>]+>|example\.com/i.test(dsn)) return undefined
    return dsn
}

/**
 * The `environment` tag, derived identically on every runtime.
 *
 * It was not. The server runtimes let the SDK derive it — which yields
 * `vercel-preview` / `vercel-production` from `VERCEL_ENV` — while the client
 * hardcoded `process.env.NODE_ENV`. NODE_ENV is `"production"` for a PREVIEW
 * build too, so every client-side error from a preview deployment arrived
 * tagged `production` and was indistinguishable from a real one.
 *
 * That is not a cosmetic mismatch. It is why Sentry POLICYWALLET-6 read as a
 * production incident on 2026-08-22: the client copy said `production`, the
 * server copy of the SAME request said `vercel-preview`, and only the raw
 * deployment hostname in the URL gave it away. A filter on `environment` — the
 * obvious way to ask "is this affecting customers?" — returned the wrong answer
 * in both directions.
 *
 * Precedence matches the SDK's own: an explicit override, then the Vercel
 * environment, then the build mode.
 */
export function resolveSentryEnvironment(env: {
    sentryEnvironment?: string
    vercelEnv?: string
    nodeEnv?: string
}): string {
    const explicit = (env.sentryEnvironment || "").trim()
    if (explicit) return explicit

    const vercel = (env.vercelEnv || "").trim()
    if (vercel) return `vercel-${vercel}`

    return (env.nodeEnv || "").trim() || "development"
}

// POLICYWALLET-24/25: an injected listener wrapper crashes both React and
// Vercel Analytics. Sentry stores the throwing frame last, caller first.
export function scrubEventForBrowser(event: import("@sentry/nextjs").ErrorEvent) {
    const exceptions = event.exception?.values
    if (exceptions?.length === 1) {
        const [exception] = exceptions
        const frames = exception.stacktrace?.frames
        if (exception.type === "TypeError" &&
            exception.value === "Cannot read properties of null (reading 'tagName')" &&
            frames?.at(-1)?.function === "addEL_hook" &&
            frames.at(-2)?.function === "top.addEventListener") {
            return null
        }
    }
    return scrubEvent(event)
}
