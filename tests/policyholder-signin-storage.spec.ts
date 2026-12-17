import { test, expect } from '@playwright/test'
import { E2E_POLICYHOLDER_FREE } from './e2e-users'
import { dismissCookieBanner } from './helpers/ui'

test.use({ storageState: { cookies: [], origins: [] } })

test('password sign-in still works when the browser refuses to remember the email', async ({ page, baseURL }) => {
    test.skip(!baseURL || !['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname), 'Local account only')
    await page.addInitScript(() => {
        for (const method of ['getItem', 'setItem'] as const) {
            const original = Storage.prototype[method]
            Object.defineProperty(Storage.prototype, method, {
                configurable: true,
                value(this: Storage, key: string, ...args: string[]) {
                    if (key === 'pw_quick_identifier') throw new DOMException('Storage disabled', 'SecurityError')
                    return Reflect.apply(original, this, [key, ...args])
                },
            })
        }
    })
    await page.goto('/auth/signin?lang=en')
    await dismissCookieBanner(page)
    await page.locator('#signin-email').fill(E2E_POLICYHOLDER_FREE.email)
    await page.locator('#signin-password').fill(E2E_POLICYHOLDER_FREE.password)
    await page.locator('form button[type=submit]').first().click()
    await expect(page).toHaveURL(/\/(onboarding|dashboard|wallet)(?:[/?#]|$)/, { timeout: 30000 })
    await page.goto('/account/security')
    await expect(page).toHaveURL(/\/account\/security\/?$/)
    await expect(page.getByRole('main')).toHaveCount(1)
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible()
})
