import { test, expect } from "@playwright/test"
import { randomUUID } from "node:crypto"
import { dismissCookieBanner } from "./helpers/ui"
import { notificationActionPath } from "../lib/notifications/links"
import { athensDate } from "../lib/wellness/nudges"

test.use({ storageState: { cookies: [], origins: [] }, trace: "off", video: "off" })
test("current terms, personal scheduling and family access on Free, Plus and Family", async ({ page, browser, baseURL }, info) => {
    const local = (url?: string) => !!url && ["localhost", "127.0.0.1"].includes(new URL(url).hostname)
    test.skip(process.env.REVIEW_LOCAL_FIXTURES !== "1" || !local(baseURL) ||
        !["DATABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "DIRECT_URL"].every(k => local(process.env[k])) ||
        !!(process.env.POOLED_DATABASE_URL && !local(process.env.POOLED_DATABASE_URL)), "Loopback fixtures only")
    test.setTimeout(110000)
    page.setDefaultTimeout(7500)
    const { db }: typeof import("../lib/db") = require("../lib/db")
    const email = "assistant-" + randomUUID() + "@example.test"
    const today = Date.parse(athensDate(new Date()))
    const day = (offset: number) => new Date(today + offset * 86400000).toISOString().slice(0, 10)
    await page.goto("/auth/signup/policyholder?lang=en")
    await dismissCookieBanner(page)
    await page.fill("#signup-email", email)
    const password = randomUUID() + "Ab4!"
    await page.fill("#signup-password", password)
    await page.check("#signup-terms")
    await page.click("form button[type=submit]")
    await page.waitForURL(/\/auth\/signup\/confirmation/)
    const { id } = await db.user.update({ where: { email }, data: { emailVerified: new Date(), preferredLanguage: "en" } })
    const homeDoc = randomUUID(), healthDoc = randomUUID()
    const clause = "Keep the inspection certificate by " + day(10)
    const source = (snippet: string) => ({ page: 1, verified: true, snippet })
    const fixtureDoc = (key: string) => ({
        id: key, fileUrl: "fixture", fileName: "schedule.pdf", fileSize: 1, source: "upload",
        documentKind: "policy_schedule", documentHash: "fixture", uploadedByUserId: id,
    })
    const basic = { createdByUserId: id, ownerUserId: id, insurerName: "Example Insurance",
        startDate: new Date(day(-90)), endDate: new Date(day(120)), status: "active" }
    const plan = page.locator('[aria-labelledby="next-step-heading"]')
    const screenshot = async (label: string) => {
        await page.waitForTimeout(300)
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
        await page.screenshot({ path: info.outputPath(label + ".png") })
    }
    try {
        const home = await db.policy.create({ data: { ...basic, policyNumber: "HOME-07", nickname: "City apartment",
            lineOfBusiness: "home", documents: { create: fixtureDoc(homeDoc) }, acordData: {
                conditions: [1,2].map(() => ({ kind: "maintenance", text: clause, dueBy: day(10) })),
                extraction: { documentId: homeDoc, sources: { "acordData.conditions.0": source(clause) } },
            } } })
        const motor = await db.policy.create({ data: { ...basic, policyNumber: "AUTO-28", nickname: "Family car", lineOfBusiness: "motor" } })
        const health = await db.policy.create({ data: { ...basic, policyNumber: "CARE-61", nickname: "Family health",
            lineOfBusiness: "health", documents: { create: fixtureDoc(healthDoc) }, acordData: {
                health: { annualCheckupIncluded: true },
                perksAndBenefits: ["Dental cleaning", "Optical discount", "Preventive examinations"].map((en,i) => ({
                    name: { en, el: ["Καθαρισμός δοντιών", "Έκπτωση οπτικών", "Προληπτικές εξετάσεις"][i] },
                    terms: { beneficiaries: "Named dependants", procedure: "Call before booking",
                        network: "Example clinic", limit: "EUR 80", conditions: "ID required" },
                })),
                extraction: { documentId: healthDoc, sources: {
                    "acordData.perksAndBenefits.0": source("Dental cleaning"),
                    "acordData.perksAndBenefits.0.terms.beneficiaries": source("Named dependants"),
                    "acordData.perksAndBenefits.0.terms.procedure": source("Call before booking"),
                } },
            } } })
        await page.goto("/wellness")
        await expect(page.locator("#household-plan")).toHaveCount(0)
        await expect(plan).toContainText(clause)
        await expect(page.locator("#policy-conditions article")).toHaveCount(1)
        const duty = page.locator("#policy-conditions article")
        const controls = duty.locator("summary").first()
        await plan.locator("a").first().click()
        await expect(duty).toBeInViewport()
        await controls.click()
        await duty.getByRole("button", { name: "Remind me tomorrow" }).click()
        const saved = () => db.preventionProgress.findFirst({ where: { userId: id, policyId: home.id } })
        await expect.poll(async () => (await saved())?.remindAt?.toISOString().slice(0,10)).toBe(day(1))
        await page.reload()
        await controls.click()
        const dates = duty.locator('input[type="date"]')
        await expect(dates.first()).toHaveAttribute("max", day(10))
        await duty.getByRole("button", { name: "Snooze one day" }).click()
        await expect.poll(async () => (await saved())?.remindAt?.toISOString().slice(0,10)).toBe(day(2))
        await expect(dates.first()).toHaveValue(day(2))
        await dates.last().fill(day(4))
        await dates.first().fill(day(5))
        await expect(duty.getByRole("alert")).toBeVisible()
        const save = duty.getByRole("button", { name: "Save reminder" })
        await expect(save).toBeDisabled()
        await dates.first().fill(day(3))
        await save.click()
        await expect.poll(async () => (await saved())?.plannedFor?.toISOString().slice(0,10)).toBe(day(4))
        await page.reload()
        await expect(duty).toContainText("Planned for")
        await controls.click()
        await duty.evaluate(el => el.scrollIntoView({ block: "start" }))
        await screenshot("condition")

        // Open the email destination in a new browser session. Its fragment is
        // absent from the request intercepted by the authentication proxy.
        const taskId = (await page.locator('article[id$=":vehicle-inspection"]').getAttribute("id"))!
        const guest = await browser.newPage({ baseURL, storageState: { cookies: [], origins: [] } })
        try {
            await guest.goto(notificationActionPath("prevention", taskId)!)
            await guest.waitForURL(/\/auth\/signin/)
            await dismissCookieBanner(guest)
            await guest.fill("#signin-email", email)
            await guest.fill("#signin-password", password)
            await guest.click("form button[type=submit]")
            await guest.waitForURL(url => url.pathname === "/wellness" && decodeURIComponent(url.hash) === "#" + taskId, { timeout: 15000 })
            await expect(guest.locator(`[id="${taskId}"]`)).toBeInViewport()
        } finally {
            await guest.close()
        }
        for (const [label, status] of [["Not relevant", "dismissed"], ["I completed it", "done"]]) {
            await duty.getByRole("button", { name: label, exact: true }).click()
            await expect.poll(async () => (await saved())?.status).toBe(status)
            expect((await saved())?.remindAt).toBeNull()
            await page.reload()
            await expect(plan).not.toContainText(clause)
            await controls.click()
            await duty.getByRole("button", { name: "Reopen", exact: true }).click()
            await expect.poll(saved).toBeNull()
            await expect(plan).toContainText(clause)
        }
        await page.locator('nav a[href="#optional-actions"]').click()
        for (const key of ["season", "home-water", "heating", "alarms", "home-value",
            "vehicle-service", "vehicle-inspection", "road-tax", "replacement", "roadside", "renewal"]) {
            const step = page.locator('article[id$=":' + key + '"]')
            await expect(step).toBeVisible()
            await expect(step).toContainText("Optional")
            await expect(step).toContainText(["season","home-water","heating","alarms","home-value"].includes(key) ? home.nickname! : motor.nickname!)
        }
        await page.locator("#optional-actions").evaluate(el => el.scrollIntoView({ block: "start" }))
        await screenshot("suggestions")
        const grant = await db.subscription.create({ data: { userId: id, planId: "ph-plus",
            currentPeriodStart: new Date(), currentPeriodEnd: new Date(day(2)) } })
        const member = await db.reviewEntry.create({ data: { userId: id, policyId: health.id, key: "child", kind: "member",
            details: { kind: "member", name: "Alex", dependant: true, note: "" } } })
        await db.reviewEntry.create({ data: { userId: id, policyId: health.id, key: "appointment", kind: "calendar",
            details: { kind: "calendar", memberId: member.id, date: day(8), title: "Dental visit", done: false } } })
        await page.goto("/wellness")
        await expect(page.locator("#household-plan")).toHaveCount(0)
        expect(await page.content()).not.toContain("Dental visit")
        await expect(page.locator('article[id$=":renewal"] a[href^="/review?view=cost"]')).toHaveCount(1)
        await db.subscription.update({ where: { id: grant.id }, data: { planId: "ph-pro" } })
        for (const lang of ["en", "el"]) {
            await page.request.post("/api/user/language", { data: { language: lang } })
            await page.goto("/wellness")
            for (const width of [320,390,1280]) {
                await page.setViewportSize({ width, height: 860 })
                expect(await page.locator("main nav a").evaluateAll(links => links.every(el => el.scrollWidth <= el.clientWidth + 1))).toBe(true)
                await screenshot(lang + width)
            }
            const family = page.locator("#household-plan")
            await expect(family).toContainText("Alex · Dental visit")
            await family.locator("summary").click()
            await expect(family).toContainText("Named dependants")
            await page.setViewportSize({ width: 320, height: 860 })
            await screenshot(lang + "-expanded")
            await page.setViewportSize({ width: 1280, height: 860 })
            await family.evaluate(el => el.scrollIntoView({ block: "start" }))
            await screenshot(lang + "-family")
            await page.setViewportSize({ width: 390, height: 860 })
            await family.locator('a[href^="#benefit"]').first().click()
            const dental = page.getByTestId("prevention-item").filter({ hasText: "Call before booking" }).first()
            await expect(dental).toBeInViewport()
            await expect(dental).toContainText("Example clinic")
            await expect(dental).toContainText("ID required")
            await expect(dental).toContainText("EUR 80")
            await screenshot(lang + "-benefit")
            await dental.locator("summary").first().click()
            await screenshot(lang + "-benefit-controls")
        }
        await db.reviewEntry.create({ data: { userId: id, policyId: motor.id, kind: "renewal", key: "decision",
            details: { kind: "renewal", currency: "EUR", date: day(0), end: day(120), outcome: "renewed", note: "" } } })
        await page.goto("/wellness")
        await expect(page.locator('article[id$=":renewal"]')).toHaveCount(0)
        await db.policyDocument.delete({ where: { id: homeDoc } })
        await page.reload()
        await expect(page.locator("#policy-conditions")).toHaveCount(0)
        await db.subscription.delete({ where: { id: grant.id } })
        await page.reload()
        expect(await page.content()).not.toContain("Dental visit")
    } finally {
        await db.policyDocument.deleteMany({ where: { uploadedByUserId: id } })
        await db.policy.deleteMany({ where: { ownerUserId: id } })
        await db.subscription.deleteMany({ where: { userId: id } })
        await db.user.delete({ where: { id } })
    }
})
