import { test, expect } from '@playwright/test';

/**
 * Wallet smoke tests — run with the policyholder auth state provisioned by
 * global-setup. Assertions are structural/bilingual (Greek-default UI) and
 * independent of how many policies the account holds.
 */

test.describe('Policy Wallet', () => {
    test('wallet page renders for an authenticated user', async ({ page }) => {
        await page.goto('/wallet');

        // No signin bounce; wallet chrome renders. `ασφαλιστήρια` is the Greek the
        // desktop wallet actually uses for the policy-list heading — the regex only
        // knew `συμβόλαια`, so it was matching nothing and passing on retry luck.
        await expect(page).toHaveURL(/\/wallet/);
        await expect(
            page.getByRole('heading', { name: /πορτοφόλι|wallet|συμβόλαι|ασφαλιστήρι|policies/i }).first()
        ).toBeVisible({ timeout: 15000 });
    });

    test('wallet shows either policies or the premium empty state', async ({ page }) => {
        await page.goto('/wallet');

        const anyContent = page.locator("main")
            .getByText(/E2E-MOT-001|πρώτο ασφαλιστήριο|first policy/i)
            .filter({ visible: true }).first();
        await expect(anyContent).toBeVisible({ timeout: 15000 });
    });

    test('add-policy page is reachable', async ({ page }) => {
        await page.goto('/wallet/add');

        await expect(page).toHaveURL(/\/wallet\/add/);
        // The upload/manual form renders (file dropzone or insurer field)
        await expect(
            page.locator('input[type="file"], input[name="insurerName"], form').first()
        ).toBeVisible({ timeout: 15000 });
    });
});

test.describe('Coverage Insights', () => {
    test('coverage insights page renders for an authenticated user', async ({ page }) => {
        await page.goto('/coverage-insights');

        await expect(page).toHaveURL(/\/protection/);
        await expect(
            page.getByRole('heading', { level: 1, name: /καλύψεις|cover/i })
        ).toBeVisible({ timeout: 20000 });
    });
});
