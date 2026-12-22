// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://www.policywallet.gr/auth/reset-password?token=TOKENLOAD&email=maria%40example.gr" }
/**
 * No live link token leaves the browser inside a session replay.
 *
 * Every session that hits an error is replayed, and a recording passes none of
 * the `before*` hooks an event does. This runs the REAL client config
 * (instrumentation-client.ts) through the REAL SDK and reads the envelope the
 * transport was handed: part of the scrub hangs on an SDK internal, so an
 * upgrade that moves it has to fail here and not in production.
 */
import { beforeAll, describe, expect, it, vi } from "vitest"

const sent = vi.hoisted(() => {
    // Replay starts only in a browser, and the SDK takes a Node process for a
    // server unless it says it is a renderer.
    ;(process as any).type = "renderer"
    return [] as unknown[]
})

vi.mock("@sentry/nextjs", async () => {
    // Under vitest `@sentry/nextjs` resolves to its server build; its browser
    // build is this package plus the router instrumentation.
    const browser = await import("@sentry/browser")
    return {
        ...browser,
        captureRouterTransitionStart: () => {},
        init: (options: any) =>
            browser.init({
                ...options,
                enabled: true,
                tracesSampleRate: 0,
                transport: () => ({
                    send: async (envelope: unknown) => { sent.push(envelope); return { statusCode: 200 } },
                    flush: async () => true,
                }),
            }),
    }
})

function text(value: unknown): string {
    if (value instanceof Uint8Array) return new TextDecoder().decode(value)
    if (Array.isArray(value)) return value.map(text).join("\n")
    if (value && typeof value === "object") return Object.values(value).map(text).join("\n")
    return String(value)
}

describe("a session replay carries no live link token", () => {
    let replayed = ""

    beforeAll(async () => {
        document.body.innerHTML = `<a href="/invite/TOKENLINK">x</a><form action="/auth/verify-email?token=TOKENFORM"></form>`
        const Sentry = await import("@sentry/nextjs")
        await import("@/instrumentation-client")
        history.pushState({}, "", "/auth/verify-email?token=TOKENNAV&email=nikos%40example.gr")
        history.pushState({}, "", "/invite/TOKENPATH")
        document.body.insertAdjacentHTML("beforeend", `<a href="/auth/signin?callbackUrl=%252Finvite%252FTOKENLATE">y</a>`)
        await new Promise((resolve) => setTimeout(resolve, 50))
        // The SDK sends nothing shorter than five seconds; move the clock, not the test.
        vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 10_000 })
        await (Sentry as any).getReplay().flush()
        vi.useRealTimers()
        replayed = sent.filter((e) => text(e).includes("replay_event")).map(text).join("\n")
    })

    it("the recording was really taken and sent — page, snapshot, navigation and URL list", () => {
        expect(replayed).toContain("replay_event")
        expect(replayed).toContain('"href":"https://www.policywallet.gr/auth/reset-password?token=[Filtered]')
        expect(replayed).toContain("/invite/[Filtered]")
        expect(replayed).toContain("navigation.push")
        expect(replayed).toContain("callbackUrl=")
    })

    it("with no token and no address anywhere in it", () => {
        expect(replayed.match(/TOKEN[A-Z]+/g)).toBeNull()
        expect(replayed).not.toMatch(/maria|nikos/)
    })
})
