import { test, expect } from '@playwright/test'
import { config } from 'dotenv'
import { dismissCookieBanner } from './helpers/ui'
config({ path: '.env.local', quiet: true })
let policyId = ''
let ownerId = ''
test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => {
    test.setTimeout(120000)
    const isLocal = ["DIRECT_URL", "DATABASE_URL", "BASE_URL"].every(key =>
        ["127.0.0.1", "localhost"].includes(new URL(process.env[key] || "about:blank").hostname))
    if (!isLocal && !new URL(process.env.DIRECT_URL || '').username.includes('lzqvtvjggylcujenlelh')) throw new Error('Development fixtures only')
    const { db } = require('../lib/db')
    const owner = await db.user.findUniqueOrThrow({ where: { email: 'e2e-ph@policywallet.test' }, select: { id: true } }); ownerId = owner.id
    const documentId = crypto.randomUUID()
    const data = { ownerUserId: ownerId, createdByUserId: ownerId, insurerName: 'Test insurer', policyNumber: 'E2E-CROSS-LINE-BENEFIT', nickname: 'Δοκιμή παροχής αυτοκινήτου', lineOfBusiness: 'motor', status: 'active', startDate: new Date('2026-01-01'), endDate: new Date('2027-12-31'),
        acordData: { perksAndBenefits: [{ perkType: 'discount', name: { el: 'Έκπτωση αιματολογικών εξετάσεων', en: 'Blood test discount' }, description: { el: 'Έκπτωση για τον οδηγό σε συγκεκριμένο δίκτυο.', en: 'A discount for the driver within a specified network.' }, terms: { beneficiaries: 'Οδηγός', cost: '20% έκπτωση', network: 'Δίκτυο δοκιμής' } }], extraction: { documentId, analysisRunId: 'fixture-run', extractedAt: '2026-10-01', sources: { 'acordData.perksAndBenefits.0': { page: 2, snippet: 'Έκπτωση 20% για τον οδηγό.', verified: true } } } } }
    const existing = await db.policy.findFirst({ where: { ownerUserId: ownerId, policyNumber: data.policyNumber }, select: { id: true } })
    policyId = existing ? (await db.policy.update({ where: { id: existing.id }, data })).id : (await db.policy.create({ data })).id
    await db.policyDocument.create({ data: {
        id: documentId, policyId, fileUrl: 'fixture', fileName: 'schedule.pdf', fileSize: 1,
        source: 'upload', uploadedByUserId: ownerId, documentKind: 'policy_schedule',
    } })
    await db.preventionBenefitUse.deleteMany({ where: { userId: ownerId, policyId } })
    await db.preventionProgress.deleteMany({ where: { userId: ownerId, policyId } })
})
test.beforeEach(async ({ page }) => {
    // The test account retains its language even if an earlier run was interrupted.
    await page.request.post('/api/user/language', { data: { language: 'el' } })
})
test.afterAll(async () => {
    const { db } = require('../lib/db')
    if (policyId) await db.policyDocument.deleteMany({ where: { policyId, uploadedByUserId: ownerId, fileUrl: 'fixture' } })
    if (policyId) await db.policy.deleteMany({ where: { id: policyId, ownerUserId: ownerId, policyNumber: 'E2E-CROSS-LINE-BENEFIT' } })
    await db.$disconnect()
})
for (const width of [320, 390, 430, 1280]) {
    test(`cross-line benefit and optional disclosure fit ${width}px`, async ({ page }, info) => {
        await page.setViewportSize({ width, height: 900 }); await page.goto('/wellness'); await dismissCookieBanner(page)
        await expect(page.getByRole('heading', { name: 'Πρόληψη & παροχές', exact: true })).toBeVisible()
        const card = page.getByTestId('prevention-item').filter({ has: page.getByRole('heading', { name: 'Έκπτωση αιματολογικών εξετάσεων', exact: true }) })
        await expect(card).toContainText('Έκπτωση · όχι δωρεάν υπηρεσία')
        await card.locator('summary').filter({ hasText: 'Όροι και προέλευση' }).click()
        await expect(card).toContainText('Σελίδα 2'); await expect(card).toContainText('Δεν επιβεβαιώνει δικαίωμα χρήσης')
        await expect(card.locator('details').getByText('Οδηγός', { exact: true })).toBeVisible()
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
        await page.getByRole('button', { name: 'Ανά ασφαλιστήριο', exact: true }).click()
        await expect(page.getByRole('button', { name: 'Ανά ασφαλιστήριο', exact: true })).toHaveAttribute('aria-pressed', 'true')
        await expect(page.getByRole('button', { name: 'Ανά τομέα ζωής', exact: true })).toHaveAttribute('aria-pressed', 'false')
        await expect(card).toBeVisible(); await expect(page.locator('[data-fact="prevention.item"]')).not.toHaveCount(0)
        await page.screenshot({ path: info.outputPath(`prevention-${width}.png`), fullPage: false, animations: 'disabled' })
    })
}
test('explicit health consent, persisted progress in both views, and clearing', async ({ page }) => {
    await page.goto('/wellness'); await dismissCookieBanner(page)
    const card = page.getByTestId('prevention-item').filter({ has: page.getByRole('heading', { name: 'Έκπτωση αιματολογικών εξετάσεων', exact: true }) })
    await card.locator('summary').filter({ hasText: 'Υπενθύμιση ή δήλωση ολοκλήρωσης' }).click()
    const done = card.getByRole('button', { name: 'Ολοκλήρωσα το βήμα', exact: true })
    await expect(done).toBeDisabled()
    await card.getByRole('checkbox', { name: /Συμφωνώ να αποθηκευτεί ιδιωτικά/ }).check()
    await done.click(); await expect(page.getByText('Η επιλογή αποθηκεύτηκε', { exact: true })).toBeVisible()
    await page.reload(); await page.getByRole('button', { name: 'Ανά ασφαλιστήριο', exact: true }).click()
    await expect(card).toContainText('Ολοκλήρωσα το βήμα')
    await card.locator('summary').filter({ hasText: 'Υπενθύμιση ή δήλωση ολοκλήρωσης' }).click()
    await card.getByRole('button', { name: 'Επαναφορά', exact: true }).click()
    await expect(page.getByText('Η επιλογή αποθηκεύτηκε', { exact: true })).toBeVisible()
})
test('English copy, keyboard disclosure, and no active score', async ({ page }) => {
    await page.request.post('/api/user/language', { data: { language: 'en' } })
    try {
        await page.goto('/wellness'); await dismissCookieBanner(page)
        await expect(page.getByRole('heading', { name: 'Prevention & benefits', exact: true })).toBeVisible()
        const habit = page.locator('summary').filter({ hasText: 'Your everyday life' })
        await habit.focus(); await page.keyboard.press('Enter')
        await expect(page.getByLabel('Over the past week, on how many days were you active?')).toBeVisible()
        await expect(page.getByRole('button', { name: 'Save answers', exact: true })).toBeDisabled()
        await expect(page.locator('[data-fact="wellness.score"]')).toHaveCount(0)
    } finally {
        await page.request.post('/api/user/language', { data: { language: 'el' } })
    }
})

test('the next-step link stays visible after domain filtering', async ({ page }) => {
    await page.goto('/wellness'); await dismissCookieBanner(page)
    await page.getByRole('combobox', { name: 'Εμφάνιση', exact: true }).selectOption('mobility')
    const step = page.getByRole('link', { name: 'Δείτε το βήμα', exact: true })
    const target = (await step.getAttribute('href'))!.slice(1)
    await step.click()
    await expect(page.locator(`[id="${target}"]`)).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Έκπτωση αιματολογικών εξετάσεων', exact: true })).toHaveCount(0)
})

test('usage is distinct from completing a step and persists in the owner tracker', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 })
    await page.goto('/wellness')
    await dismissCookieBanner(page)
    const tracker = page.locator('#benefit-tracker')
    const card = page.getByTestId('prevention-item').filter({ has: page.getByRole('heading', { name: 'Έκπτωση αιματολογικών εξετάσεων', exact: true }) })
    const summary = card.locator('summary').filter({ hasText: 'Χρήση παροχής στην περίοδο' })
    const form = summary.locator('..')
    const link = tracker.locator('a').filter({ hasText: 'Έκπτωση αιματολογικών εξετάσεων' })
    await expect(link).toContainText('Χωρίς καταγραφή χρήσης')
    for (const [status, filter] of [['not_used', 'Δεν χρησιμοποιήθηκαν'], ['used', 'Χρησιμοποιήθηκαν']]) {
        await link.click()
        await summary.click()
        await form.getByRole('combobox').selectOption(status)
        const save = form.getByRole('button', { name: 'Αποθήκευση χρήσης', exact: true })
        await expect(save).toBeDisabled()
        await form.getByRole('checkbox').check()
        await save.click()
        await expect(form.getByRole('status')).toContainText('Η επιλογή αποθηκεύτηκε')
        await page.reload()
        await tracker.getByRole('button', { name: new RegExp('^\\d+\\s+' + filter + '$') }).click()
        await expect(link).toBeVisible()
    }
    await expect(page.locator('[aria-labelledby="next-step-heading"]')).not.toContainText('Έκπτωση αιματολογικών εξετάσεων')
    await link.click()
    await summary.click()
    await form.getByRole('button').last().click()
    await expect(form.getByRole('status')).toContainText('Η επιλογή αποθηκεύτηκε')
    await page.reload()
    await expect(link).toContainText('Χωρίς καταγραφή χρήσης')
})

test('a vehicle reminder opens its exact task, persists and can be removed', async ({ page }) => {
    await page.goto('/wellness')
    await dismissCookieBanner(page)
    const plan = page.locator('[aria-labelledby="next-step-heading"]')
    const href = '#action:' + policyId + ':vehicle-inspection'
    const target = plan.locator(`a[href="${href}"]`)
    if (await target.count() === 0) await plan.getByRole('button').click()
    await target.click()
    const card = page.locator(`[id="${href.slice(1)}"]`)
    await expect(card).toBeInViewport()
    const summary = card.locator('summary').filter({ hasText: 'Υπενθύμιση ή δήλωση ολοκλήρωσης' })
    await summary.click()
    await card.getByLabel('Θέλω υπενθύμιση').check()
    const date = await card.locator('input[type=date]').first().inputValue()
    await card.getByRole('button', { name: 'Αποθήκευση υπενθύμισης', exact: true }).click()
    await expect(card.getByRole('status')).toContainText('Η υπενθύμιση αποθηκεύτηκε')
    await page.goto('/wellness')
    await expect(target).toContainText(date.split('-').reverse().join('/'))
    await target.click()
    await summary.click()
    await card.getByRole('button', { name: 'Καθαρισμός επιλογής' }).click()
    await expect(card.getByRole('status')).toContainText('Η επιλογή αποθηκεύτηκε')
})
