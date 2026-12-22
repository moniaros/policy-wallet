import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const h = vi.hoisted(() => ({
    db: { pushDevice: { upsert: vi.fn(), deleteMany: vi.fn() }, activityLog: { create: vi.fn() } },
}))
vi.mock("@/lib/db", () => ({ db: h.db }))
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ success: true })) }))
vi.mock("@/lib/api-auth", () => ({
    requireApiUser: vi.fn(async () => ({ auth: { dbUser: { id: "u1", email: "u1@example.gr" } } })),
}))

import { DELETE, POST } from "@/app/api/v1/notifications/device-token/route"
import { isPushServiceEndpoint } from "@/lib/push/endpoint"
import { sendWebPush } from "@/lib/push/web-push"
import { withStubbedOutboundTransport } from "@/lib/outbound/dispatch-guard"

/** The server POSTs to this URL later, so a made-up one is a way into our network. */
const REFUSED = [
    "http://fcm.googleapis.com/fcm/send/x",
    "https://169.254.169.254/latest/meta-data/",
    "https://localhost/hook",
    "https://attacker.example/collect",
    "https://fcm.googleapis.com.attacker.example/x",
    "https://evilpush.apple.com/x",
    "https://fcm.googleapis.com@attacker.example/x",
    "https://user:pw@fcm.googleapis.com/x",
    "https://fcm.googleapis.com:8443/x",
    "javascript:alert(1)",
    "not a url",
]
const ACCEPTED = [
    "https://fcm.googleapis.com/fcm/send/abc:APA91",
    "https://updates.push.services.mozilla.com/wpush/v2/gAAAA",
    "https://web.push.apple.com/QGh3",
    "https://wns2-par02p.notify.windows.com/w/?token=BQYA",
]

const register = (endpoint: string) =>
    POST(new Request("http://localhost/api/v1/notifications/device-token", {
        method: "POST",
        body: JSON.stringify({ endpoint, p256dh: "k", auth: "a" }),
    }))

beforeEach(() => vi.clearAllMocks())
afterEach(() => vi.unstubAllGlobals())

describe("push endpoints", () => {
    it.each(REFUSED)("refuses to register %s", async (endpoint) => {
        expect(isPushServiceEndpoint(endpoint)).toBe(false)
        expect((await register(endpoint)).status).toBe(400)
        expect(h.db.pushDevice.upsert).not.toHaveBeenCalled()
    })

    it.each(ACCEPTED)("registers %s", async (endpoint) => {
        expect((await register(endpoint)).status).toBe(200)
        expect(h.db.pushDevice.upsert).toHaveBeenCalledOnce()
    })

    it("still lets somebody remove an endpoint registered before the check", async () => {
        const response = await DELETE(new Request("http://localhost/x", {
            method: "DELETE",
            body: JSON.stringify({ endpoint: "https://attacker.example/collect" }),
        }))
        expect(response.status).toBe(200)
        expect(h.db.pushDevice.deleteMany).toHaveBeenCalledWith({
            where: { endpoint: "https://attacker.example/collect", userId: "u1" },
        })
    })

    it("never POSTs to a stored endpoint that is not a push service, and reports it as dead", async () => {
        const fetchMock = vi.fn(async () => new Response(null, { status: 201 }))
        vi.stubGlobal("fetch", fetchMock)
        const result = await withStubbedOutboundTransport(() =>
            sendWebPush({ endpoint: "https://169.254.169.254/x", p256dh: "k", auth: "a" }, { title: "t", body: "b" }))
        expect(result).toMatchObject({ ok: false, gone: true })
        expect(fetchMock).not.toHaveBeenCalled()
    })
})
