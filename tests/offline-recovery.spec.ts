import { expect, test } from "@playwright/test"
import { once } from "node:events"
import { readFileSync } from "node:fs"
import { createServer } from "node:http"
import { getTranslations } from "../lib/i18n"
import { formatDate } from "../lib/i18n/format"

// A worker may still reach localhost when only the page is emulated offline.
// Disconnect a disposable origin instead. It serves the real worker and one
// synthetic contact, with no access to the application or the user's session.
test.use({ storageState: { cookies: [], origins: [] }, timezoneId: "America/Los_Angeles", viewport: { width: 320, height: 740 } })

test("saved assistance survives disconnection, language change and reconnection, and clears across tabs", async ({ context, page }) => {
    const script = readFileSync("public/sw.js", "utf8")
    const manifest = JSON.parse(readFileSync("public/manifest.json", "utf8"))
    const endDate = "2027-07-14"
    const card = {
        language: "el", copy: getTranslations("el").offline, alternateCopy: getTranslations("en").offline,
        generatedAt: "2026-12-17T22:30:00Z",
        rows: [{ insurer: "Sample", branch: { en: "Motor", el: "Motor" }, endDate,
            phones: [{ kind: "roadside", number: "+1 202 555 0136" }] }],
    }
    let disconnected = false
    const server = createServer((request, response) => {
        if (disconnected) {
            request.socket.destroy()
            return
        }
        response.setHeader("Cache-Control", "no-store")
        if (request.url === "/sw.js") {
            response.setHeader("Content-Type", "application/javascript")
            response.end(script)
        } else if (request.url === "/api/v1/me/offline-card") {
            response.setHeader("Content-Type", "application/json")
            response.end(JSON.stringify({ data: card }))
        } else {
            response.setHeader("Content-Type", "text/html")
            response.end("<main>Online</main>")
        }
    })
    server.listen(0, "127.0.0.1")
    try {
        await once(server, "listening")
        const address = server.address()
        if (!address || typeof address === "string") throw new Error("Missing test port")
        const origin = "http://127.0.0.1:" + address.port
        await page.goto(origin)
        await page.evaluate(async () => {
            await navigator.serviceWorker.register("/sw.js")
            await navigator.serviceWorker.ready
        })
        await page.waitForFunction(() => !!navigator.serviceWorker.controller)
        await page.evaluate(async () => { await fetch("/api/v1/me/offline-card") })
        const hasCard = () => page.evaluate(async () => !!await caches.match("/api/v1/me/offline-card"))
        await expect.poll(hasCard).toBe(true)
        const opened = await context.newPage()
        disconnected = true
        server.closeAllConnections()
        await opened.goto(origin + manifest.start_url)
        const number = opened.locator('a[href="tel:+12025550136"]')
        await expect(number).toBeVisible()
        await expect(opened.locator("section")).toContainText(formatDate(endDate, "el"))
        await opened.getByRole("link", { name: "English" }).click()
        await expect(opened.locator("html")).toHaveAttribute("lang", "en")
        await expect(number).toContainText(card.alternateCopy.kinds.roadside)
        await expect(opened.locator("script")).toHaveCount(0)
        expect(await opened.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)

        const visitor = await context.newPage()
        await visitor.goto(origin + "/pricing")
        await expect(visitor.locator("body")).not.toContainText("Sample")
        await expect(visitor.locator('a[href^="tel:"]')).toHaveCount(0)
        await page.evaluate(() => navigator.serviceWorker.controller!.postMessage({ type: "CLEAR_OFFLINE_CARD" }))
        await expect.poll(hasCard).toBe(false)
        await expect(number).toHaveCount(0)
        await expect(opened.locator("body")).not.toContainText("Sample")
        disconnected = false
        await opened.locator('a[href="/wallet"]').click()
        await expect(opened.locator("main")).toHaveText("Online")
    } finally {
        server.close()
        server.closeAllConnections()
    }
})
