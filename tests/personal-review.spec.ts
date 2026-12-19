import { test, expect } from "@playwright/test"
import { randomUUID } from "node:crypto"
import { dismissCookieBanner } from "./helpers/ui"

test.use({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 390, height: 844 },
    trace: "off",
    video: "off",
})
test("owner review survives sign-out, term replacement and a local plan change", async ({
    page,
    baseURL,
    browser,
}) => {
    test.setTimeout(120000)
    page.setDefaultTimeout(15500)
    const local = (url?: string) => !!url && ["localhost", "127.0.0.1"].includes(new URL(url).hostname)
    test.skip(
        process.env.REVIEW_LOCAL_FIXTURES !== "1" ||
            !local(baseURL) ||
            !["DATABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"].every((k) => local(process.env[k])) ||
            ["DIRECT_URL", "POOLED_DATABASE_URL"].some((k) => process.env[k] && !local(process.env[k])),
        "Requires isolated loopback auth, database, mail sink and enabled prevention hub",
    )
    const { db }: typeof import("../lib/db") = require("../lib/db")
    const email = "local-review-" + randomUUID() + "@example.test",
        password = randomUUID() + "Ab4!"
    await page.goto("/auth/signup/policyholder?lang=en")
    await dismissCookieBanner(page)
    await page.fill("#signup-email", email)
    await page.fill("#signup-password", password)
    await page.check("#signup-terms")
    await page.click("form button[type=submit]")
    await page.waitForURL(/\/auth\/signup\/confirmation/)
    const { id } = await db.user.update({
        where: { email },
        data: { emailVerified: new Date(), preferredLanguage: "en" },
        select: { id: true },
    })
    const review = async (view: string) => {
        await page.goto("/review?view=" + view)
        await expect(page.locator("h1").first()).toBeVisible()
    }
    await review("settings")
    const cadence = page.locator("select[name=cadence]")
    await expect(page.locator("summary").filter({ hasText: "Choose how often to check" })).toBeVisible()
    await expect(cadence).toHaveCount(0)
    const now = new Date(),
        year = now.getUTCFullYear()
    const grant = await db.subscription.create({
        data: {
            userId: id,
            planId: "ph-pro",
            currentPeriodStart: now,
            currentPeriodEnd: new Date(+now + 86400000),
        },
    })
    try {
        const types = ["motor", "home", "health", "health", "life", "travel", "travel", "home"]
        const policies = await Promise.all(
            types.map((lineOfBusiness, i) =>
                db.policy.create({
                    data: {
                        ownerUserId: id,
                        createdByUserId: id,
                        policyNumber: "TEST-REV-" + i,
                        insurerName: "Example insurer " + (i % 2),
                        lineOfBusiness,
                        nickname: [
                            "Motor",
                            "Home",
                            "Individual health",
                            "Group health",
                            "Life",
                            "Travel",
                            "Expired travel",
                            "Uncertain home",
                        ][i],
                        status: i === 6 ? "expired" : "active",
                        startDate: new Date(year - (i === 6 ? 1 : 0) + "-01-01"),
                        endDate: new Date(year - (i === 6 ? 1 : 0) + "-12-31"),
                        acordData:
                            i === 7
                                ? { extraction: { confidence: 0.1 } }
                                : i === 2 || i === 3
                                  ? {
                                        coverages: [{ name: "Private hospital", status: "included" }],
                                        perksAndBenefits:
                                            i === 2 ? [{ name: { en: "Dental discount" } }] : [],
                                    }
                                  : {},
                    },
                }),
            ),
        )
        const {
            resolvePreventionPolicy,
        }: typeof import("../lib/prevention/benefits") = require("../lib/prevention/benefits")
        const health = policies[2]
        const dental = resolvePreventionPolicy({ ...health, documents: [] }, now).items[0]
        await db.preventionBenefitUse.create({
            data: {
                userId: id,
                policyId: health.id,
                itemKey: dental.id,
                periodKey: dental.logPeriod!.key,
                sourceVersion: dental.sourceVersion,
                status: "used",
                usedOn: new Date(year + "-01-01"),
            },
        })
        await review("benefits")
        const visits = page.locator("form").filter({ has: page.locator("[name=kind][value=receipt]") })
        const addUse = async (provider: string, extra = false, date?: string) => {
            const form = visits.last()
            const details = form.locator("..")
            if (!(await details.evaluate((el) => el.hasAttribute("open"))))
                await details.locator("summary").click()
            await form.locator("[name=cents]").fill("35.50")
            await form.locator("[name=provider]").fill(provider)
            await form.locator("[name=member]").fill("Alex")
            if (extra) {
                if (date) await form.locator("[name=date]").fill(date)
                await form.locator("[name=separate]").check()
            }
            await form.locator("[name=consent]").check()
            await form.locator("button[type=submit]").click()
        }
        await expect(visits).toHaveCount(1)
        await addUse("Provider One")
        await expect(visits).toHaveCount(2)
        await addUse("provider   one", true, year + "-01-01")
        await expect(page.getByText(/These details match a saved use/)).toBeVisible()
        await addUse("Provider Two", true)
        await expect(visits).toHaveCount(3)
        await review("value")
        const period = page.locator('main nav a[aria-current="page"][href*="view=value"]')
        await expect(period).toHaveText("This year")
        await page.getByRole("link", { name: "This month", exact: true }).click()
        await expect(period).toHaveText("This month")
        await expect(page).toHaveURL(/period=month/)
        await page.getByRole("link", { name: "This year", exact: true }).click()
        await expect(period).toHaveText("This year")
        await expect(page.locator("body")).toContainText(/71[.,]00/)
        await db.subscription.update({ where: { id: grant.id }, data: { planId: "ph-plus" } })
        await review("benefits")
        const edit = visits.first()
        await edit.locator("..").locator("summary").click()
        await expect(edit.locator("[name=member]")).toBeHidden()
        await edit.locator("[name=cents]").fill("40")
        await edit.locator("[name=consent]").check()
        await edit.locator("button[type=submit]").click()
        await expect(page.getByText(/Alex.*40[.,]00/)).toBeVisible()
        await db.subscription.update({ where: { id: grant.id }, data: { planId: "ph-pro" } })
        await review("value")
        await expect(page.locator("body")).toContainText(/75[.,]50/)
        // A receipt can outlive its policy. The original use must still back the statement.
        const expired = policies[6].id
        const past = {
            kind: "receipt",
            item: "benefit:" + expired + ":travel",
            period: "previous-term",
            source: "prior-reading",
            date: year - 1 + "-06-01",
            units: 1,
            cents: 8137,
            currency: "EUR",
            provider: "Travel service",
            member: "",
            note: "",
        }
        const previousUse = await db.preventionBenefitUse.create({
            data: {
                userId: id,
                policyId: expired,
                itemKey: past.item,
                periodKey: past.period,
                sourceVersion: past.source,
                status: "used",
                usedOn: new Date(past.date),
            },
        })
        await db.reviewEntry.create({
            data: {
                userId: id,
                policyId: expired,
                kind: past.kind,
                key: JSON.stringify([past.item, past.period, past.source]),
                details: past,
            },
        })
        await review("value&period=last")
        await expect(page.locator("main")).toContainText(/81[.,]37/)
        await db.preventionBenefitUse.delete({ where: { id: previousUse.id, userId: id } })
        await page.reload()
        await expect(page.locator("main")).not.toContainText(/81[.,]37/)
        const policyId = policies[0].id
        const schedule = (y: number, amount: number) =>
            db.policyDocument.create({
                data: {
                    policyId,
                    uploadedByUserId: id,
                    source: "user",
                    fileName: "Synthetic " + y,
                    fileUrl: "local-fixture-" + y,
                    fileSize: 123,
                    documentKind: "policy_schedule",
                    effectiveFrom: new Date(y + "-01-01"),
                    extractedAt: now,
                    processingStatus: "completed",
                    extractionCache: {
                        extraction: {
                            policyNumber: policies[0].policyNumber,
                            acordData: {
                                policy: {
                                    effectiveDate: y + "-01-01",
                                    expirationDate: y + "-12-31",
                                    premium: { amount, currency: "EUR" },
                                    premiumFrequency: "annual",
                                },
                            },
                        },
                    },
                },
            })
        await schedule(year - 1, 575)
        const current = await schedule(year, 632.5)
        await review("cost")
        await expect(page.locator("body")).toContainText(/57[.,]50/)
        const priceForm = page
            .locator("#policy-" + policyId + " form")
            .filter({ has: page.locator("[name=prepared]") })
        const checkPrice = priceForm.locator("[name=prepared]").first()
        await priceForm.locator("..").locator("summary").first().click()
        await checkPrice.check()
        await priceForm.locator("[name=consent]").check()
        await priceForm.locator("button[type=submit]").click()
        await expect.poll(() => db.reviewEntry.count({ where: { userId: id, kind: "renewal" } })).toBe(1)
        await page.reload()
        await expect(checkPrice).toBeChecked()
        const replacement = await schedule(year, 600)
        await db.policyDocument.update({
            where: { id: current.id },
            data: { supersededById: replacement.id },
        })
        await page.reload()
        await expect(page.locator("body")).not.toContainText(/57[.,]50/)
        await expect(page.locator("body")).toContainText(/25[.,]00/)
        await expect(checkPrice).not.toBeChecked()
        await db.policyDocument.deleteMany({ where: { policyId, uploadedByUserId: id } })
        await page.reload()
        await expect(page.locator("body")).not.toContainText(/25[.,]00/)
        await page.setViewportSize({ width: 320, height: 780 })
        const language = async (value: string) => {
            const response = await page.request.post("/api/user/language", { data: { language: value } })
            expect(response.ok()).toBe(true)
        }
        await language("el")
        await review("scenario")
        const choices = page.locator('main nav a[href*="view=scenario&topic="]')
        await expect(choices).toHaveCount(6)
        const abroad = choices.filter({ hasText: "εξωτερικό" })
        await expect(abroad).toBeVisible()
        const fits = await choices.evaluateAll(links => links.every(link => {
            const range = document.createRange()
            range.selectNodeContents(link)
            const text = range.getBoundingClientRect()
            const box = link.getBoundingClientRect()
            return text.left >= box.left && text.right <= box.right
        }))
        expect(fits).toBe(true)
        await abroad.click()
        await expect(abroad).toHaveAttribute("aria-current", "page")
        await expect(page.locator('main nav a[aria-current="page"][href*="topic="]')).toHaveCount(1)
        await language("en")
        await page.setViewportSize({ width: 390, height: 844 })
        await review("claim")
        for (const [index, note] of ["First call", "Second call"].entries()) {
            const form = page
                .locator("form")
                .filter({ has: page.locator("[name=kind][value=claim]") })
                .filter({ has: page.locator('[name=policyId][value="' + policyId + '"]') })
                .first()
            await form.locator("..").locator("summary").first().click()
            await form.locator("[name=location]").fill("Private street")
            await form.locator("details summary").first().click()
            await form.locator("[name=contactSummary]").fill(note)
            await form.locator("[name=consent]").check()
            await form.locator("button[type=submit]").click()
            await expect
                .poll(async () => {
                    const entry = await db.reviewEntry.findFirst({ where: { userId: id, kind: "claim" } })
                    return (entry?.details as { contacts?: unknown[] })?.contacts?.length
                })
                .toBe(index + 1)
            await page.reload()
        }
        const claim = await db.reviewEntry.findFirstOrThrow({ where: { userId: id, kind: "claim" } })
        await review("review")
        await review("claim#record-" + claim.id)
        await expect(page.locator("#record-" + claim.id)).toHaveJSProperty("open", true)
        await expect(page.locator("main")).toContainText("First call")
        await expect(page.locator("main")).toContainText("Second call")
        await review("family")
        await expect(page.locator("body")).not.toContainText("Expired travel")
        const save = async (kind: string, field: string, value: string) => {
            const f = page
                .locator("form")
                .filter({ has: page.locator("[name=kind][value=" + kind + "]") })
                .filter({ has: page.locator('[name=policyId][value="' + policyId + '"]') })
            await f.locator("..").locator("summary").first().click()
            await f.locator("[name=" + field + "]").fill(value)
            if (kind === "calendar")
                await f.locator("select[name=memberId]").selectOption({ label: "Test dependant" })
            if (kind === "calendar") await f.locator("[name=grant]").selectOption({ index: 1 })
            if (kind === "member") await f.locator("[name=dependant]").check()
            await f.locator("[name=consent]").check()
            await f.locator("button[type=submit]").click()
            await expect.poll(() => db.reviewEntry.count({ where: { userId: id, kind } })).toBe(1)
            await page.reload()
        }
        await save("member", "name", "Test dependant")
        const recipient = await browser.newContext({
            baseURL,
            storageState: { cookies: [], origins: [] },
            viewport: { width: 360, height: 800 },
        })
        try {
            const guest = await recipient.newPage()
            const other = "local-guest-" + randomUUID() + "@example.test"
            await guest.goto("/auth/signup/policyholder?lang=en")
            await dismissCookieBanner(guest)
            await guest.fill("#signup-email", other)
            await guest.fill("#signup-password", randomUUID() + "Ab4!")
            await guest.check("#signup-terms")
            await guest.click("form button[type=submit]")
            await guest.waitForURL(/\/auth\/signup\/confirmation/)
            const member = await db.user.update({
                where: { email: other },
                data: { emailVerified: new Date(), preferredLanguage: "en" },
                select: { id: true },
            })
            const invite = page
                .locator("form")
                .filter({ has: page.locator("[name=action][value=requestCalendar]") })
            await invite.locator("..").locator("summary").first().click()
            await invite.locator("[name=email]").fill(other)
            await invite.locator("[name=consent]").check()
            await invite.locator("button[type=submit]").click()
            await expect
                .poll(() => db.invite.count({ where: { inviterUserId: id, inviteType: "calendar" } }))
                .toBe(1)
            await guest.goto("/review?view=family")
            const decision = async (action: string) => {
                const f = guest
                    .locator("form")
                    .filter({ has: guest.locator("[name=action][value=" + action + "]") })
                await f.locator("[name=consent]").check()
                await f.locator("button[type=submit]").click()
                await expect
                    .poll(() =>
                        db.reviewEntry.count({
                            where: { kind: "calendarAccess", userId: id, recipientId: member.id },
                        }),
                    )
                    .toBe(action === "acceptCalendar" ? 1 : 0)
            }
            await decision("acceptCalendar")
            await page.reload()
            await save("calendar", "title", "Service appointment")
            await guest.reload()
            await expect(guest.locator("main")).toContainText("Service appointment")
            await expect(guest.locator("main")).not.toContainText(/Private street|Test dependant|First call/)
            expect((await guest.request.get("/api/v1/policies/" + policyId)).status()).toBe(403)
            await guest.goto("/wellness")
            await expect(guest.locator("#household-plan")).toContainText("Service appointment")
            expect(await guest.content()).not.toContain("Test dependant")
            await page.goto("/wellness")
            await expect(page.locator("#household-plan")).toContainText("Test dependant")
            await expect(page.locator("#household-plan")).toContainText("Service appointment")
            await review("family")
            await guest.goto("/review?view=family")
            await decision("leaveCalendar")
            await guest.reload()
            await expect(guest.locator("main")).not.toContainText("Service appointment")
            await guest.goto("/wellness")
            expect(await guest.content()).not.toContain("Service appointment")
        } finally {
            await recipient.close()
        }
        await expect(page.locator("article").filter({ hasText: "Service appointment" })).toContainText(
            "Test dependant",
        )
        await review("settings")
        await cadence.selectOption("weekly")
        const lead = page.locator("select[name=lead]")
        await lead.selectOption("7")
        await page.locator("form").filter({ has: cadence }).locator("button[type=submit]").click()
        await expect.poll(() => db.reviewEntry.count({ where: { userId: id, kind: "settings" } })).toBe(1)
        const check = page.getByRole("button", { name: "Check now" })
        await expect(check).toBeVisible()
        await expect(cadence).toHaveValue("weekly")
        await expect(lead).toHaveValue("7")
        await check.click()
        await expect(page.getByText("Check complete.", { exact: false })).toBeVisible()
        await expect(page.getByText(/In the app.*Sent/)).toBeVisible()
        await check.click()
        await expect(page.getByText(/No new alert/)).toBeVisible()
        const alerts = await db.notificationEvent.findMany({
            where: { userId: id, eventType: "review_ready" },
            select: { channel: true, status: true },
        })
        expect(alerts).toEqual([{ channel: "in_app", status: "sent" }])
        await page.goto("/notifications")
        const reviewLink = page.locator('a[href="/review?digest=1"]')
        await expect(reviewLink).toHaveText("My review", { timeout: 5000 })
        await reviewLink.click()
        await expect(page.getByRole("heading", { name: "Items needing attention" })).toBeVisible()
        await expect(page.locator("main")).toContainText("Service appointment")
        await review("settings")
        await expect(cadence).toHaveValue("weekly")
        await page.locator("button[aria-controls=app-sidebar]:visible").first().click()
        await page
            .getByRole("button", { name: /Log ?out|Sign out|Αποσύνδεση/i })
            .first()
            .click()
        await page.waitForURL((url) => !url.pathname.startsWith("/review"))
        await page.goto("/review?view=settings")
        await expect(page).toHaveURL(/signin|login/)
        await page.goto("/auth/signin")
        await page.fill("input[type=email]", email)
        await page.fill("#signin-password", password)
        await page.click("form button[type=submit]")
        await page.waitForURL(/dashboard/)
        await review("settings")
        await expect(cadence).toHaveValue("weekly")
        await review("family")
        await expect(page.locator("article").filter({ hasText: "Service appointment" })).toContainText(
            "Test dependant",
        )
    } finally {
        await db.subscription.updateMany({
            where: { id: grant.id, userId: id, stripeSubscriptionId: null },
            data: { status: "cancelled" },
        })
    }
    // Let the Free preview finish recording the visit before closing the browser.
    const preview = page.waitForResponse(
        (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/review",
    )
    await review("settings")
    const recorded = await preview
    expect(recorded.ok()).toBe(true)
    expect(await recorded.finished()).toBeNull()
    await expect(page.locator("summary").filter({ hasText: "Choose how often to check" })).toBeVisible()
    await expect(cadence).toHaveCount(0)
    await expect(db.reviewEntry.count({ where: { userId: id, kind: "calendar" } })).resolves.toBe(1)
})
