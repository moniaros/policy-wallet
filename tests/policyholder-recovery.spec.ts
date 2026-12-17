import { test, expect } from '@playwright/test'
import { dismissCookieBanner } from './helpers/ui'

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 320, height: 480 } })

test.beforeEach(async ({ baseURL }) => {
    test.skip(!baseURL || !['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname), 'Local recovery UI')
})

test('short screens support keyboard recovery, a replacement code and a clean reopen', async ({ page }) => {
    let calls = 0
    await page.route('**/api/auth/reset-password', route => {
        calls++
        const request = route.request().postDataJSON().action === 'request_otp'
        return route.fulfill({ json: { success: true, code: request ? 'otp_sent' : 'password_updated' } })
    })
    await page.goto('/auth/signin?lang=en')
    await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' })
    await dismissCookieBanner(page)
    const open = page.getByRole('button', { name: /forgot password/i })
    const modal = page.getByRole('dialog')
    await open.click()
    const email = page.locator('#reset-email')
    await email.fill('example@policywallet.test')
    await email.press('Enter')
    const code = page.locator('#reset-otp')
    await expect(code).toBeFocused()
    const bounds = await modal.boundingBox()
    expect(bounds!.y).toBeGreaterThanOrEqual(0)
    expect(bounds!.height + bounds!.y).toBeLessThanOrEqual(480)
    await modal.getByRole('button', { name: 'Request another code' }).click()
    await expect(email).toHaveValue('example@policywallet.test')
    await email.press('Enter')
    await code.fill('123456')
    await page.locator('#reset-new-password').fill('offline-test-value')
    await page.locator('#reset-confirm-password').fill('offline-test-value')
    await page.locator('#reset-confirm-password').press('Enter')
    await expect(modal.getByRole('status')).toHaveCount(1)
    await expect(modal.getByRole('status')).toContainText('Password updated')
    await expect(modal.locator('input')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(open).toBeFocused()
    await open.click()
    await expect(modal.getByRole('status')).toHaveCount(0)
    await expect(email).toBeVisible()
    expect(calls).toBe(3)
})

test('a stale reset link shows a localized way to request a new one', async ({ page }) => {
    await page.goto('/auth/reset-password?email=example%40policywallet.test&token=invalid&lang=el')
    await dismissCookieBanner(page)
    await page.locator('#reset-password').fill('offline-test-value')
    await page.locator('#reset-confirm').fill('offline-test-value')
    await page.getByRole('button', { name: /Αποθήκευση νέου κωδικού/ }).click()
    await expect(page.getByText(/σύνδεσμος έχει λήξει/)).toBeVisible()
    await expect(page.locator('#reset-password')).toHaveCount(0)
    await page.locator('a[href*="forgot-password"]').click()
    await expect(page.locator('#forgot-email')).toBeVisible()
})

test('a connection failure keeps password reset usable', async ({ page }) => {
    await page.goto('/auth/reset-password?email=example%40policywallet.test&token=invalid&lang=en')
    await dismissCookieBanner(page)
    await page.route('**/auth/reset-password*', route => route.request().method() === 'POST' ? route.abort() : route.continue())
    await page.locator('#reset-password').fill('offline-test-value')
    await page.locator('#reset-confirm').fill('offline-test-value')
    const save = page.getByRole('button', { name: 'Save new password' })
    await save.click()
    await expect(page.getByText(/Check your connection/)).toBeVisible()
    await expect(save).toBeEnabled()
})
