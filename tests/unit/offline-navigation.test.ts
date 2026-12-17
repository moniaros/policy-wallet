// @vitest-environment node
import { readFileSync } from "node:fs"
import { runInNewContext } from "node:vm"
import { expect, it, vi } from "vitest"
import { assistancePhoneHref } from "@/lib/wallet/assistance-phone"
import { formatDate, formatDateTime } from "@/lib/i18n/format"
import { getTranslations } from "@/lib/i18n"

function worker(options: { windows?: unknown[]; put?: () => Promise<void>; network?: () => Promise<Response> } = {}) {
    const remove = vi.fn()
    const handlers: Record<string, (event: unknown) => void> = {}
    const render = runInNewContext(readFileSync("public/sw.js", "utf8") + "\nofflineResponse", {
        Response, URL, fetch: options.network ?? (async () => { throw new Error("offline") }),
        self: { clients: { matchAll: async () => options.windows ?? [] }, location: { origin: "https://local.test" }, addEventListener(name: string, handler: (event: unknown) => void) { handlers[name] = handler } },
        caches: { match: async () => Response.json({ data: { language: "en", copy: getTranslations("en").offline, generatedAt: "2026-03-01T22:30:00Z", rows: [{ insurer: "Private Insurer", branch: { en: "Motor" }, phones: [] }] } }), open: async () => ({ delete: remove, put: options.put }) },
    })
    return { render, handlers, remove }
}

it("renders offline without framework assets and treats policy labels as text", async () => {
    const { render } = worker()
    const response: Response = render({
        language: "en", copy: getTranslations("en").offline, generatedAt: "2026-12-17T12:00:00Z",
        rows: [{ insurer: "A & B <test>", branch: { en: "Motor" }, phones: [{ kind: "roadside", number: "+1 202 555 0136" }] }],
    })
    const html = await response.text()
    expect(html).toContain("A &amp; B &lt;test&gt;")
    expect(html).toContain('href="tel:+12025550136"')
    expect(html).toContain("Roadside assistance")
    expect(html).not.toContain("<script")
    expect(await render(null).text()).toContain("Reconnect")
})

it("clears the personal card on logout without discarding the generic offline page", async () => {
    const { handlers, remove } = worker()
    let done: Promise<void> | undefined
    handlers.message({ data: { type: "CLEAR_OFFLINE_CARD" }, waitUntil(task: Promise<void>) { done = task } })
    await done
    expect(remove).toHaveBeenCalledExactlyOnceWith("/api/v1/me/offline-card")
})

it("keeps a personal roadside card off public pages and clears it on a new login", async () => {
    const { handlers, remove } = worker()
    for (const path of ["/", "/pricing", "/auth/signin"]) {
        let response!: Promise<Response>
        let done: Promise<void> | undefined
        handlers.fetch({
            request: { url: "https://local.test" + path, mode: "navigate" },
            respondWith(value: Promise<Response>) { response = value },
            waitUntil(value: Promise<void>) { done = value },
        })
        await done
        expect(await (await response).text()).not.toContain("Private Insurer")
    }
    expect(remove).toHaveBeenCalledExactlyOnceWith("/api/v1/me/offline-card")
})

it("launches the installed app on the private offline path while preserving its original identity", async () => {
    const manifest = JSON.parse(readFileSync("public/manifest.json", "utf8"))
    expect(manifest).toMatchObject({ id: "/", start_url: "/wallet", display: "standalone", scope: "/" })
    const { handlers } = worker()
    let response!: Promise<Response>
    handlers.fetch({
        request: { url: "https://local.test" + manifest.start_url, mode: "navigate" },
        respondWith(value: Promise<Response>) { response = value },
    })
    const target = (await response).headers.get("location")
    expect(target).toBe("https://local.test/offline?view=saved")
    handlers.fetch({
        request: { url: target, mode: "navigate" },
        respondWith(value: Promise<Response>) { response = value },
    })
    expect(await (await response).text()).toContain("Private Insurer")
})

it.each(["el", "en"] as const)("keeps %s expiry and save time aligned with the wallet when travelling", async language => {
    const { render } = worker()
    const generatedAt = "2026-03-01T22:30:00Z"
    const endDate = "2027-07-14"
    const html = await render({
        language, copy: getTranslations(language).offline, generatedAt,
        rows: [{ insurer: "Sample", branch: { en: "Motor", el: "Motor" }, endDate, phones: [] }],
    }).text()
    expect(html).toContain(formatDate(endDate, language))
    expect(html).toContain(formatDateTime(generatedAt, language))
})

it.each([
    ["+1 (202) 555-0136", "tel:+12025550136"],
    ["1158", "tel:1158"],
    ["210 123 4567 / 210 123 4568", undefined],
    ["1158 ext 2", undefined],
    ["---", undefined],
])("uses the same dialing rules online and offline for %s", async (number, href) => {
    expect(assistancePhoneHref(number)).toBe(href)
    const html = await worker().render({
        language: "en", copy: getTranslations("en").offline, generatedAt: "2026-12-17T12:00:00Z",
        rows: [{ insurer: "Sample", branch: { en: "Motor" }, phones: [{ kind: "roadside", number }] }],
    }).text()
    expect(html).toContain(number)
    if (href) expect(html).toContain('href="' + href + '"')
    else expect(html).not.toContain('href="tel:')
})

it("switches the saved card language without scripts and keeps older single-language cards usable", async () => {
    const { render } = worker()
    const old = { language: "en", copy: getTranslations("en").offline, rows: [] }
    const legacy = await render(old, "el").text()
    expect(legacy).toContain(old.copy.nothingCached)
    expect(legacy).not.toContain("/offline?lang=")
    const alternateCopy = getTranslations("el").offline
    const translated = await render({ ...old, alternateCopy }, "el").text()
    expect(translated).toContain('<html lang="el">')
    expect(translated).toContain(alternateCopy.nothingCached)
    expect(translated).toContain('href="/offline?lang=en"')
    expect(translated).not.toContain("<script")
})

it("clears open fallback windows after a worker restart without navigating other tabs", async () => {
    const navigate = vi.fn()
    const postMessage = vi.fn()
    const { handlers } = worker({ windows: [
        { url: "https://local.test/offline?view=saved&lang=en", navigate },
        { url: "https://local.test/wallet/add", navigate, postMessage },
    ] })
    let done!: Promise<void>
    handlers.message({ data: { type: "CLEAR_OFFLINE_CARD" }, waitUntil(task: Promise<void>) { done = task } })
    await done
    expect(navigate).toHaveBeenCalledExactlyOnceWith("https://local.test/offline?lang=en")
    expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: "OFFLINE_CARD_CLEARED" })
})

function refreshCard(handlers: ReturnType<typeof worker>["handlers"]) {
    let saved!: Promise<void>
    handlers.fetch({
        request: { url: "https://local.test/api/v1/me/offline-card", method: "GET" },
        respondWith() {},
        waitUntil(task: Promise<void>) { saved = task },
    })
    return saved
}

it("serializes sign-out behind an already running card write", async () => {
    let start!: () => void
    let finish!: () => void
    const started = new Promise<void>(resolve => { start = resolve })
    const pending = new Promise<void>(resolve => { finish = resolve })
    const postMessage = vi.fn()
    const { handlers, remove } = worker({
        windows: [{ url: "https://local.test/offline", postMessage }],
        network: async () => Response.json({ data: {} }),
        put: async () => { start(); await pending },
    })
    const save = refreshCard(handlers)
    await started
    let clear!: Promise<void>
    handlers.message({ data: { type: "CLEAR_OFFLINE_CARD" }, waitUntil(task: Promise<void>) { clear = task } })
    await Promise.resolve()
    expect(remove).not.toHaveBeenCalled()
    finish()
    await Promise.all([save, clear])
    expect(remove).toHaveBeenCalledOnce()
    expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: "OFFLINE_CARD_CLEARED" })
})

it("ignores an older response that arrives after a newer wallet refresh", async () => {
    let finish!: (value: Response) => void
    const slow = new Promise<Response>(resolve => { finish = resolve })
    const put = vi.fn(async () => {})
    const { handlers } = worker({
        network: vi.fn().mockReturnValueOnce(slow).mockResolvedValueOnce(Response.json({ data: {} })),
        put,
    })
    const older = refreshCard(handlers)
    await refreshCard(handlers)
    expect(put).toHaveBeenCalledOnce()
    finish(Response.json({ data: {} }))
    await older
    expect(put).toHaveBeenCalledOnce()
})
