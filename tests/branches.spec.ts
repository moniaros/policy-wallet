import { test, expect } from "@playwright/test"

import { dismissCookieBanner } from "./helpers/ui"

/**
 * Branch overview pages (/protection, /protection/[branch]) — Wave 3 of the
 * insurance-branch product system. Desktop policyholder flow.
 */
test.describe("Branch pages", () => {
    test.beforeEach(async ({ page }, testInfo) => {
        test.skip(/Mobile|agent|sentry/i.test(testInfo.project.name), "Desktop policyholder flow only")
    })

    test("branches index renders the coverage grid with all rich branches", async ({ page }) => {
        await page.goto("/protection")
        await dismissCookieBanner(page)

        await expect(page.getByRole("heading", { name: /Καλύψεις & κενά|Coverage & gaps/ })).toBeVisible()

        for (const summary of await page.locator('#categories details:not([open]) > summary').all()) {
            if (await summary.isVisible()) await summary.click()
        }
        const tiles = page.locator('a[href^="/protection/"]')
        expect(await tiles.count()).toBeGreaterThanOrEqual(8)

        // The 8 personal branches are always present
        for (const branchId of ["motor", "home", "health", "life", "pension", "travel", "cyber", "pet"]) {
            await expect(page.locator(`a[href="/protection/${branchId}"]`)).toBeVisible()
        }
    })

    test("motor branch page renders the content sections", async ({ page }) => {
        await page.goto("/protection/motor")
        await dismissCookieBanner(page)

        await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
        // Editorial sections from the content bundle chrome
        await expect(page.getByText(/Γιατί έχει σημασία|Why it matters/i)).toBeVisible()
        await expect(page.getByText(/Τι αναλύει το PolicyWallet|What PolicyWallet analyzes/i)).toBeVisible()
        await expect(page.getByText(/Συχνά κενά κάλυψης|Common coverage gaps/i)).toBeVisible()
        await expect(page.getByRole("heading", { name: /Επόμενα βήματα|Next steps/i })).toBeVisible()
        // Agent CTA always renders; without an advisor it says what the tap does: connect one
        await expect(page.getByRole("link", { name: /^(Ρωτήστε τον σύμβουλό σας|Σύνδεση με σύμβουλο|Ask your advisor|Connect an advisor)$/ })).toBeVisible()
    })

    test("branch page suggested questions deep-link into policy Q&A", async ({ page }) => {
        await page.goto("/protection/motor")
        await dismissCookieBanner(page)

        // The fixture policyholder owns a motor policy, so question links must
        // target /wallet/<id>?q=…#policy-qa (they hide when no policy exists).
        const questionLinks = page.locator('a[href*="?q="][href*="#policy-qa"]')
        const count = await questionLinks.count()
        if (count > 0) {
            const href = await questionLinks.first().getAttribute("href")
            expect(href).toMatch(/^\/wallet\/.+\?q=.+#policy-qa$/)
        } else {
            // No policy in this branch for the fixture user — the empty state
            // with an upload CTA must render instead.
            await expect(page.getByRole("link", { name: /Ανεβάστε ασφαλιστήριο|Upload policy/i })).toBeVisible()
        }
    })

    test("generic-tier branch renders the fallback content", async ({ page }) => {
        await page.goto("/protection/boat")
        await dismissCookieBanner(page)

        await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
        await expect(page.getByText(/Γιατί έχει σημασία|Why it matters/i)).toBeVisible()
    })

    test("unknown branch id renders the not-found page", async ({ page }) => {
        // Streaming can emit a 200 before notFound() resolves, so assert the
        // rendered not-found UI rather than the response status.
        await page.goto("/protection/bogus-branch")
        await expect(page.getByText(/404|could not be found|δεν βρέθηκε/i).first()).toBeVisible()
    })

    test("sidebar navigation includes the branches entry", async ({ page }) => {
        await page.goto("/dashboard")
        await dismissCookieBanner(page)

        const navLink = page.locator('nav a[href="/protection"], nav button:has-text("Καλύψεις"), nav button:has-text("Coverage")').filter({ visible: true }).first()
        await expect(navLink).toBeVisible()
    })
})
