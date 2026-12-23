import { expect, test, type BrowserContext, type Page } from "@playwright/test"
import { once } from "node:events"
import { readFileSync } from "node:fs"
import { createServer } from "node:http"
import { getTranslations } from "../lib/i18n"
import { formatDate } from "../lib/i18n/format"
import { EMERGENCY_SERVICES } from "../lib/incidents/catalogue"
import { offlineCopy } from "../lib/wallet/offline-copy"

// A worker may still reach localhost when only the page is emulated offline.
// Disconnect a disposable origin instead. It serves the real worker and one
// synthetic contact, with no access to the application or the user's session.
test.use({ storageState: { cookies: [], origins: [] }, timezoneId: "America/Los_Angeles", viewport: { width: 320, height: 740 } })

/** A disposable origin that has served the card once and then gone away. */
async function savedThenOffline(context: BrowserContext, page: Page, card: unknown) {
    const script = readFileSync("public/sw.js", "utf8")
    const manifest = JSON.parse(readFileSync("public/manifest.json", "utf8"))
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
    const close = () => {
        server.close()
        server.closeAllConnections()
    }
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
        return { origin, opened, hasCard, close, reconnect: () => { disconnected = false } }
    } catch (error) {
        close()
        throw error
    }
}

test("saved assistance survives disconnection, language change and reconnection, and clears across tabs", async ({ context, page }) => {
    const endDate = "2027-07-14"
    const card = {
        language: "el", copy: getTranslations("el").offline, alternateCopy: getTranslations("en").offline,
        generatedAt: "2026-12-17T22:30:00Z",
        rows: [{ insurer: "Sample", branch: { en: "Motor", el: "Motor" }, endDate,
            phones: [{ kind: "roadside", number: "+1 202 555 0136" }] }],
    }
    const { origin, opened, hasCard, close, reconnect } = await savedThenOffline(context, page, card)
    try {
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
        reconnect()
        await opened.locator('a[href="/wallet"]').click()
        await expect(opened.locator("main")).toHaveText("Online")
    } finally {
        close()
    }
})

test("with no signal: emergency numbers, the policy number, the deadline and the first steps, ended cover last", async ({ context, page }) => {
    const title = { el: "Toyota Yaris · ΙΚΖ-4821", en: "Toyota Yaris · ΙΚΖ-4821" }
    const row = { insurer: "Sample", branch: { en: "Motor", el: "Αυτοκίνητο" }, phones: [{ kind: "accident", number: "210 000 0000" }] }
    const { opened, close } = await savedThenOffline(context, page, {
        language: "el", copy: offlineCopy("el"), alternateCopy: offlineCopy("en"), generatedAt: "2026-12-17T22:30:00Z",
        rows: [
            { ...row, id: "old", title: { el: "Παλιό <b>", en: "Old <b>" }, policyNumber: "OLD-1", endDate: "2020-01-01", deadlines: { el: [], en: [] } },
            { ...row, id: "new", title, policyNumber: "MOT-1", endDate: "2099-01-01", deadlines: { el: ["Δήλωση εντός 8 ημερών"], en: ["Report within 8 days"] } },
        ],
    })
    try {
        await expect(opened.locator(`a[href="tel:${EMERGENCY_SERVICES.any.number}"]`)).toBeVisible()
        await expect(opened.locator(`a[href="tel:${EMERGENCY_SERVICES.ambulance.number}"]`)).toBeVisible()
        await expect(opened.locator("section:not(.sos) h2")).toHaveText([title.el, "Παλιό <b>"])
        const [current, ended] = [opened.locator("section:not(.sos)").first(), opened.locator("section:not(.sos)").last()]
        await expect(current).toContainText("MOT-1")
        await expect(current).toContainText("Δήλωση εντός 8 ημερών")
        await expect(ended).toContainText(offlineCopy("el").endedOn.replace("{date}", formatDate("2020-01-01", "el")))
        await opened.locator("summary").click()
        await expect(opened.locator("li")).toHaveCount(offlineCopy("el").steps.items.length)
        expect(await opened.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
        await opened.getByRole("link", { name: "English" }).click()
        await expect(opened.locator("section:not(.sos)").first()).toContainText("Report within 8 days")
    } finally {
        close()
    }
})
