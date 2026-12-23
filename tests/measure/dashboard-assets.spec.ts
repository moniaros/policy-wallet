/**
 * PW-ASSET-01 Stage 1 — the asset arrangement, on the live pages.
 *
 * The unit guards prove the grouping and the wording; this proves the PRODUCT:
 * the wallet and the home page, rendered for a signed-in policyholder holding
 * the asset household, at the three phone widths the series targets.
 *
 * It asserts ASSET-REFRAME-SPEC §4 on the real DOM —
 *   one asset, three policies → three `/wallet/[id]` links, three identities,
 *     and the row's own heading is not one of them;
 *   two policies with the same unreadable plate → two rows, never one;
 *   one expired among live ones → no "expired" car, and the denominator shown;
 *   count conservation → every policy held is reachable exactly once —
 * and the four cases the adversarial review reproduced (REVIEW.md):
 *   a car whose analysis failed is amber «Λείπουν στοιχεία», never green (C1),
 *     and never states «0 €/έτος» for a premium nobody read (REVIEW-2 M-A);
 *   a status door (`/wallet?status=…`) lands on the POLICIES it counted (M1);
 *   «Λήγει σε 25 ημέρες» says one ends sooner (M2);
 *   two flats at one address are two rows, told apart by their size (M4);
 *   the home page still shows the policies that belong to no asset (M6) —
 * and records the before/after the series asks for (rows and scroll height of
 * the flat list vs the grouped one, same page, same data).
 *
 * Filename starts with `dashboard` DELIBERATELY: the fixture rebuilds the
 * DASHBOARD account, so this must land on `measure-dash` (session `dash.json`).
 *
 * Run:  npx playwright test tests/measure/dashboard-assets.spec.ts \
 *         --project=measure-dash --workers=1
 */
import { test, expect, type Page } from "@playwright/test"
import { mkdirSync, writeFileSync } from "node:fs"
import path from "node:path"
import { ASSET_HOUSEHOLD, applyAssetHouseholdFixture } from "./asset-fixtures"
import { HEIGHT, openSurface, withDb } from "./surface-harness"

const WIDTHS = [320, 390, 430] as const
const DASH_EMAIL = "e2e-ph-dash@policywallet.test"
const EVIDENCE = path.join(process.cwd(), "docs", "series", "PW-ASSET-01", "evidence")

let idByKey: Record<string, string> = {}

test.describe.configure({ mode: "serial" })

test.beforeAll(async () => {
    test.setTimeout(120_000)
    mkdirSync(EVIDENCE, { recursive: true })
    idByKey = await withDb((db) => applyAssetHouseholdFixture(db, DASH_EMAIL))
})

/** Policy ids of the VISIBLE flat-list cards (a card is a button, not a link; its status fact names the policy). */
async function visibleCardPolicyIds(page: Page): Promise<string[]> {
    return page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('[data-testid="policy-card"]')]
            .filter((card) => card.offsetParent !== null)
            .map((card) => card.querySelector('[data-fact="policy.rowStatus"]')?.getAttribute("data-fact-subject") ?? "")
    )
}

async function horizontalOverflow(page: Page): Promise<number> {
    return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
}

async function listMetrics(page: Page) {
    // VISIBLE rows only: the flat list also mounts the desktop table (hidden
    // below xl), whose rows carry the same test id.
    return page.evaluate(() => {
        const shown = (selector: string) =>
            [...document.querySelectorAll<HTMLElement>(selector)].filter((el) => el.offsetParent !== null).length
        return {
            scrollHeight: document.documentElement.scrollHeight,
            assetRows: shown('[data-testid="asset-row"]'),
            policyCards: shown('[data-testid="policy-card"]'),
        }
    })
}

/** The asset row whose label or identifier line contains `text`. */
function assetRow(page: Page, text: string) {
    return page.locator('[data-testid="asset-row"]').filter({ hasText: text })
}

for (const width of WIDTHS) {
    test(`wallet arranged by what is insured — ${width}px`, async ({ page }) => {
        test.setTimeout(3 * 60_000)
        await openSurface(page, "/wallet", width)
        const section = page.getByTestId("wallet-assets")
        await expect(section).toBeVisible()

        // ── the counts the page prints ─────────────────────────────────────
        // The heading states no number of things: two policies on one dog are two rows.
        await expect(section.locator("#wallet-assets-heading")).toHaveText("Τι έχετε ασφαλίσει")
        await expect(section.locator('[data-count="asset.count"]')).toHaveCount(0)
        await expect(section.locator('[data-count="portfolio.ungroupedPolicyCount"]')).toHaveText(`(${ASSET_HOUSEHOLD.ungroupedCount})`)
        await expect(page.locator('[data-testid="asset-row"]')).toHaveCount(ASSET_HOUSEHOLD.assetCount)

        // ── one car, three policies: one row, three reachable policies ─────
        const yaris = assetRow(page, "Toyota Yaris")
        await expect(yaris).toHaveCount(1)
        await expect(yaris).toContainText(ASSET_HOUSEHOLD.yarisPlate)
        await expect(yaris.locator('[data-count="asset.policyCount"]')).toHaveText("3")
        // «Σε ισχύ έως …» and the denominator; the expired policy made it neither expired nor 3 of 3.
        await expect(yaris.locator('[data-fact="asset.status"]')).toContainText("Σε ισχύ έως")
        await expect(yaris).toContainText("2 από 3 ασφαλιστήρια")
        await expect(yaris).toContainText("1 λήγει σύντομα")
        await expect(yaris.locator('[data-fact="asset.status"]')).not.toContainText("Έληξε")
        const yarisMembers = yaris.locator('[data-testid="asset-member"]')
        await expect(yarisMembers).toHaveCount(3)
        const yarisHrefs = await yarisMembers.evaluateAll((links) => links.map((a) => a.getAttribute("href")))
        expect(new Set(yarisHrefs)).toEqual(new Set([idByKey["YARIS-1"], idByKey["YARIS-2"], idByKey["YARIS-3"]].map((id) => `/wallet/${id}`)))
        // The row's own heading is a <summary>, never a link to a policy.
        await expect(yaris.locator("summary a")).toHaveCount(0)
        // Each policy inside keeps its own identity and its own status.
        await yaris.locator("summary").click()
        await expect(yarisMembers.filter({ hasText: "Interamerican" })).toBeVisible()
        await expect(yarisMembers.filter({ hasText: "Ergo" })).toContainText("Λήγει σύντομα", { ignoreCase: true })
        await expect(yarisMembers.filter({ hasText: "Generali" })).toContainText("Ληγμένο", { ignoreCase: true })

        // ── the only cover ends inside the window; a six-month premium is not «/έτος» ──
        const panda = assetRow(page, "Fiat Panda")
        await expect(panda.locator('[data-fact="asset.status"]')).toHaveText(/^Λήγει σε \d+ ημέρες$/)
        await expect(panda.locator('[data-fact="asset.cost"]')).toContainText("για την περίοδο ασφάλισης")
        await expect(panda.locator('[data-fact="asset.cost"]')).not.toContainText("/έτος")

        // ── one home: unread premium said, unread end date said, neither absorbed ──
        const home = assetRow(page, ASSET_HOUSEHOLD.homeStreet)
        await expect(home).toHaveCount(1)
        await expect(home).toContainText("2 από 3 ασφαλιστήρια")
        await expect(home).toContainText("1 με λήξη που δεν διαβάστηκε")
        await expect(home).toContainText("χωρίς καταγεγραμμένο ασφάλιστρο")

        // ── REVIEW C1: an analysis that failed never makes the car green ────
        const civic = assetRow(page, "Honda Civic")
        await expect(civic).toHaveCount(1)
        const civicPill = civic.locator('[data-fact="asset.status"]')
        await expect(civicPill).toHaveText("Λείπουν στοιχεία")
        await expect(civic).not.toContainText("Σε ισχύ")
        // REVIEW-2 M-A: the upload path stored a premium of 0 for it. That is
        // «not read», and no row on the page prints a cost of zero.
        await expect(civic.locator('[data-fact="asset.cost"]')).toHaveText("Δεν διαβάστηκε το ασφάλιστρο")
        const costs = await section.locator('[data-fact="asset.cost"]').allTextContents()
        expect(costs.filter((cost) => /^0\s?€/.test(cost))).toEqual([])
        // Amber, as rendered: not the green pill's colours.
        const paint = (pill: typeof civicPill) => pill.evaluate((el) => { const c = getComputedStyle(el); return `${c.backgroundColor}|${c.color}` })
        expect(await paint(civicPill)).not.toBe(await paint(yaris.locator('[data-fact="asset.status"]')))
        await civic.locator("summary").click()
        await expect(civic.locator('[data-testid="asset-member"]')).toContainText("Απαιτείται ενέργεια", { ignoreCase: true })
        await civic.locator("summary").click()

        // ── REVIEW M2: the day count does not hide the policy that ends sooner ──
        const golf = assetRow(page, "Volkswagen Golf")
        await expect(golf.locator('[data-fact="asset.status"]')).toHaveText(/^Λήγει σε \d+ ημέρες$/)
        await expect(golf).toContainText("2 από 2 ασφαλιστήρια")
        await expect(golf).toContainText("1 λήγει νωρίτερα")

        // ── REVIEW M6: a policy nobody analysed says so on its row ──────────
        const vespa = assetRow(page, "Piaggio Vespa")
        await expect(vespa.locator('[data-fact="asset.status"]')).toContainText("Σε ισχύ έως")
        await expect(vespa).toContainText("1 δεν έχει αναλυθεί")

        // ── REVIEW M4: two flats at one address are two homes, told apart ───
        const flats = assetRow(page, ASSET_HOUSEHOLD.flatsStreet)
        await expect(flats).toHaveCount(2)
        // \s: the figure and its unit are joined by a no-break space.
        await expect(flats.filter({ hasText: /(^|\D)85\sτ\.μ\./ })).toHaveCount(1)
        await expect(flats.filter({ hasText: /120\sτ\.μ\./ })).toHaveCount(1)
        await expect(flats.filter({ hasText: /(^|\D)85\sτ\.μ\./ }).locator('[data-count="asset.policyCount"]')).toHaveText("1")
        // Typing the line that tells them apart finds the one flat.
        await page.getByRole("textbox", { name: "Αναζήτηση" }).first().fill("120 τ")
        await expect(page.locator('[data-testid="asset-row"]')).toHaveCount(1)
        await page.getByRole("textbox", { name: "Αναζήτηση" }).first().fill("")

        // ── a pet known only by name is a prompt case: two rows ─────────────
        await expect(assetRow(page, ASSET_HOUSEHOLD.petName)).toHaveCount(2)

        // ── a homoglyph pair is two vehicles ────────────────────────────────
        await expect(assetRow(page, ASSET_HOUSEHOLD.greekPlate)).toHaveCount(1)
        await expect(assetRow(page, ASSET_HOUSEHOLD.latinPlate)).toHaveCount(1)

        // ── every policy ended: amber fact, never green ─────────────────────
        const boat = assetRow(page, ASSET_HOUSEHOLD.vesselName)
        await expect(boat.locator('[data-fact="asset.status"]')).toContainText("Έληξε στις")

        // ── two unread plates are not one car, and the mask is never shown ──
        await expect(page.locator('[data-testid="asset-row"]').filter({ hasText: "XXXX" })).toHaveCount(0)
        await expect(section.locator('[data-testid="policy-card"]')).toHaveCount(ASSET_HOUSEHOLD.ungroupedCount)

        // ── conservation: every policy held is reachable, exactly once ──────
        const memberIds = await page.locator('[data-testid="asset-member"]').evaluateAll((links) => links.map((a) => a.getAttribute("href")!.split("/").pop()!))
        expect(memberIds.length, "a policy listed under two assets").toBe(new Set(memberIds).size)
        expect(memberIds.length + ASSET_HOUSEHOLD.ungroupedCount).toBe(ASSET_HOUSEHOLD.policyCount)
        const perAsset = await page.locator('[data-count="asset.policyCount"]').evaluateAll((els) => els.map((el) => Number(el.textContent)))
        expect(perAsset.reduce((a, b) => a + b, 0) + ASSET_HOUSEHOLD.ungroupedCount).toBe(ASSET_HOUSEHOLD.policyCount)
        expect(new Set(memberIds)).toEqual(new Set(Object.entries(idByKey).filter(([key]) => !/^(MASK|HLT|LIFE)/.test(key)).map(([, id]) => id)))

        // ── typing what a row shows finds the row, whole ────────────────────
        await page.getByRole("textbox", { name: "Αναζήτηση" }).first().fill("yaris")
        await expect(page.locator('[data-testid="asset-row"]')).toHaveCount(1)
        await expect(assetRow(page, "Toyota Yaris")).toContainText("2 από 3 ασφαλιστήρια")
        await page.getByRole("textbox", { name: "Αναζήτηση" }).first().fill("")
        await expect(page.locator('[data-testid="asset-row"]')).toHaveCount(ASSET_HOUSEHOLD.assetCount)

        // ── layout: Greek at this width never pushes the page sideways ──────
        expect(await horizontalOverflow(page), "horizontal overflow, grouped view").toBeLessThanOrEqual(0)
        // …nor with every row OPEN, where the widest pill («ΑΠΑΙΤΕΙΤΑΙ ΕΝΕΡΓΕΙΑ») sits beside a policy's label.
        await page.locator('[data-testid="asset-row"]').evaluateAll((rows) => rows.forEach((row) => { (row as HTMLDetailsElement).open = true }))
        expect(await horizontalOverflow(page), "horizontal overflow, every asset row open").toBeLessThanOrEqual(0)
        await page.locator('[data-testid="asset-row"]').evaluateAll((rows) => rows.forEach((row) => { (row as HTMLDetailsElement).open = false }))
        // Both switch buttons are full-height touch targets.
        for (const name of ["Ομαδοποιημένα", "Χωριστά"]) {
            const box = await page.getByRole("button", { name, exact: true }).boundingBox()
            expect(box!.height, `«${name}» is a 44px target`).toBeGreaterThanOrEqual(44)
        }
        const grouped = await listMetrics(page)
        await page.screenshot({ path: path.join(EVIDENCE, `wallet-grouped-${width}.png`), fullPage: true })

        // ── before/after on the same page: the flat list is the baseline ────
        await page.getByRole("button", { name: "Χωριστά", exact: true }).click()
        await expect(page.getByTestId("wallet-assets")).toHaveCount(0)
        expect(await horizontalOverflow(page), "horizontal overflow, flat list").toBeLessThanOrEqual(0)
        const flat = await listMetrics(page)
        expect(flat.policyCards, "the flat list shows every policy held").toBe(ASSET_HOUSEHOLD.policyCount)
        await page.screenshot({ path: path.join(EVIDENCE, `wallet-flat-${width}.png`), fullPage: true })

        const rowsBefore = flat.policyCards
        const rowsAfter = grouped.assetRows + grouped.policyCards
        expect(rowsAfter, "the grouped view must list fewer top-level rows").toBeLessThan(rowsBefore)
        expect(grouped.scrollHeight, "the grouped view must be shorter").toBeLessThan(flat.scrollHeight)
        writeFileSync(
            path.join(EVIDENCE, `wallet-${width}.json`),
            JSON.stringify({ width, viewportHeight: HEIGHT[width], fixture: "asset-household", policies: ASSET_HOUSEHOLD.policyCount, flat: { rows: rowsBefore, scrollHeight: flat.scrollHeight }, grouped: { rows: rowsAfter, assetRows: grouped.assetRows, policyCards: grouped.policyCards, scrollHeight: grouped.scrollHeight } }, null, 2) + "\n"
        )
        console.log(`[PW-ASSET-01] wallet@${width}: rows ${rowsBefore} → ${rowsAfter}, scrollHeight ${flat.scrollHeight} → ${grouped.scrollHeight}`)
    })

    test(`home page answers per thing — ${width}px`, async ({ page }) => {
        test.setTimeout(3 * 60_000)
        await openSurface(page, "/dashboard", width)
        const section = page.getByTestId("home-assets")
        await expect(section).toBeVisible()
        // The three-policy preview is replaced, not stacked on top of.
        await expect(page.locator("#home-policies-heading")).toHaveCount(0)

        // Calendar order: cover about to end, then a record that needs action,
        // then cover that ended, then cover in force. Five rows, no more.
        const shown = await section.locator('[data-testid="home-asset-row"] [data-fact="asset.status"]').allTextContents()
        expect(shown).toHaveLength(5)
        expect(shown[0]).toMatch(/^Λήγει σε \d+ ημέρες$/)
        expect(shown[1]).toMatch(/^Λήγει σε \d+ ημέρες$/)
        expect(shown[2]).toBe("Λείπουν στοιχεία")
        expect(shown[3]).toMatch(/^Έληξε στις /)
        expect(shown[4]).toMatch(/^Σε ισχύ έως /)
        // The failed analysis is amber here too — the home page's first screen never calls that car covered.
        const civic = section.locator("li").filter({ hasText: "Honda Civic" })
        await expect(civic).not.toContainText("Σε ισχύ")
        await expect(section.locator("li").filter({ hasText: "Volkswagen Golf" })).toContainText("1 λήγει νωρίτερα")

        // REVIEW M6: policies that belong to no asset keep their own rows here —
        // own status, own analysis line, own link.
        const ungrouped = section.getByTestId("home-ungrouped-policies").locator("li")
        await expect(ungrouped).toHaveCount(3)
        const ungroupedHrefs = await ungrouped.locator("a").evaluateAll((links) => links.map((a) => a.getAttribute("href")))
        // The three that end first among the five that stand alone: a health
        // policy, and the two cars whose plates were not read.
        expect(ungroupedHrefs).toEqual(["HLT-1", "MASK-1", "MASK-2"].map((key) => `/wallet/${idByKey[key]}`))
        await expect(section.getByRole("heading", { name: "Υπόλοιπα ασφαλιστήρια" })).toBeVisible()
        // More assets and more policies exist than the rows shown, and the page says where they are.
        await expect(section.getByTestId("home-assets-more")).toBeVisible()

        // The same asset says the same thing here as in the wallet.
        const yaris = section.locator("li").filter({ hasText: "Toyota Yaris" })
        await expect(yaris).toContainText("2 από 3 ασφαλιστήρια")
        await expect(yaris.locator('[data-count="asset.policyCount"]')).toHaveText("3")
        await expect(yaris.locator("a")).toHaveAttribute("href", /^\/wallet#asset-a[a-z0-9]+$/)

        // No total is printed here (the wallet also lists a family wallet's policies).
        await expect(section.locator('[data-count="asset.count"]')).toHaveCount(0)
        await expect(section).not.toContainText("XXXX")
        expect(await horizontalOverflow(page), "horizontal overflow, home").toBeLessThanOrEqual(0)
        // Evidence: the section is taller than a phone, so the fixed header and
        // the bottom bar would sit on top of it in a capture (the first set of
        // screenshots had the heading clipped and a row hidden). A tall viewport
        // at the SAME width keeps the phone layout and moves both bars clear.
        await page.setViewportSize({ width, height: 2600 })
        await page.evaluate(() => window.scrollTo(0, 0))
        await section.screenshot({ path: path.join(EVIDENCE, `home-assets-${width}.png`) })
        await page.setViewportSize({ width, height: HEIGHT[width] })

        // The row is a door: it lands on that asset in the wallet, opened.
        await yaris.locator("a").click()
        await page.waitForURL(/\/wallet#asset-/)
        const target = page.locator('[data-testid="asset-row"][open]').filter({ hasText: "Toyota Yaris" })
        await expect(target).toBeVisible()
        await expect(target.locator('[data-testid="asset-member"]')).toHaveCount(3)
    })
}

// ── REVIEW M1: a count is a door to the set it counted ───────────────────────
for (const width of WIDTHS) {
    test(`the expired door lands on the expired policies, not on grouped rows — ${width}px`, async ({ page }) => {
        test.setTimeout(3 * 60_000)
        // The home page counts expired POLICIES and links the count here.
        await openSurface(page, "/dashboard", width)
        const door = page.locator('a[href="/wallet?status=expired"]').first()
        await expect(door).toHaveCount(1)
        const counted = Number((await door.textContent())!.match(/\d+/)![0])
        expect(counted).toBe(ASSET_HOUSEHOLD.expiredPolicyKeys.length)

        await openSurface(page, "/wallet?status=expired", width)
        // Policies, not asset rows — and no way to fold them back into rows from here.
        await expect(page.locator('[data-testid="asset-row"]')).toHaveCount(0)
        await expect(page.getByTestId("wallet-assets")).toHaveCount(0)
        await expect(page.getByRole("button", { name: "Ομαδοποιημένα", exact: true })).toHaveCount(0)
        const list = page.locator('section[aria-labelledby="wallet-policy-list-heading"]')
        const landed = await visibleCardPolicyIds(page)
        expect(landed.length, "the door lists exactly as many policies as the home page counted").toBe(counted)
        expect(new Set(landed)).toEqual(new Set(ASSET_HOUSEHOLD.expiredPolicyKeys.map((key) => idByKey[key])))
        for (const card of await page.locator('[data-testid="policy-card"]:visible').all()) {
            await expect(card).toContainText("Ληγμένο", { ignoreCase: true })
        }
        // Nothing on the landing page calls an expired policy's car «Σε ισχύ».
        await expect(list).not.toContainText("Σε ισχύ έως")
        expect(await horizontalOverflow(page), "horizontal overflow, expired door").toBeLessThanOrEqual(0)
        await page.screenshot({ path: path.join(EVIDENCE, `wallet-status-expired-${width}.png`), fullPage: true })

        // «not analysed» is a door too: the scooter is listed as a policy.
        await openSurface(page, "/wallet?status=unanalysed", width)
        await expect(page.locator('[data-testid="asset-row"]')).toHaveCount(0)
        expect(await visibleCardPolicyIds(page)).toEqual([idByKey["VESPA-1"]])
    })
}

test.afterAll(async () => {
    // Leave the shared dashboard account as the matrix expects to find it.
    await withDb(async (db) => {
        const user = await db.user.findUnique({ where: { email: DASH_EMAIL }, select: { id: true } })
        if (user) await db.policy.deleteMany({ where: { ownerUserId: user.id } })
    })
})
