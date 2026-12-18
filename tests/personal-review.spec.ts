import { test, expect } from "@playwright/test"
import { randomUUID } from "node:crypto"
import { dismissCookieBanner } from "./helpers/ui"

test.use({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 390, height: 844 },
    trace: "off",
    video: "off",
})
test("owner review survives sign-out, term replacement and a local plan change", async ({ page, baseURL }) => {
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
                                  ? { coverages: [{ name: "Private hospital", status: "included" }] }
                                  : {},
                    },
                }),
            ),
        )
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
        const replacement = await schedule(year, 600)
        await db.policyDocument.update({ where: { id: current.id }, data: { supersededById: replacement.id } })
        await page.reload()
        await expect(page.locator("body")).not.toContainText(/57[.,]50/)
        await expect(page.locator("body")).toContainText(/25[.,]00/)
        await db.policyDocument.deleteMany({ where: { policyId, uploadedByUserId: id } })
        await page.reload()
        await expect(page.locator("body")).not.toContainText(/25[.,]00/)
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
            if (kind === "member") await f.locator("[name=dependant]").check()
            await f.locator("[name=consent]").check()
            await f.locator("button[type=submit]").click()
            await expect.poll(() => db.reviewEntry.count({ where: { userId: id, kind } })).toBe(1)
            await page.reload()
        }
        await save("member", "name", "Test dependant")
        await save("calendar", "title", "Service appointment")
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
    await review("settings")
    await expect(cadence).toHaveCount(0)
    await expect(db.reviewEntry.count({ where: { userId: id, kind: "calendar" } })).resolves.toBe(1)
})
