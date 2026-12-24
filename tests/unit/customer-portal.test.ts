import { beforeEach, describe, expect, it, vi } from "vitest"
import { openCustomerPortal } from "@/lib/billing/customer-portal"
import { runSyntheticLaunchChecks } from "@/lib/services/ops/synthetic-launch-check.service"

const { create, config } = vi.hoisted(() => ({
    create: vi.fn(),
    config: {
        STRIPE_PORTAL_CONFIGURATION_ID: "",
        STRIPE_SECRET_KEY: "sk_test_fixture",
        STRIPE_WEBHOOK_SECRET: "whsec_fixture",
    },
}))
vi.mock("@/lib/env", () => ({ env: config }))
vi.mock("@/lib/seo/site", () => ({ getSiteOrigin: () => "https://www.policywallet.gr" }))
vi.mock("@/lib/stripe", () => ({ stripe: { billingPortal: { sessions: { create } } } }))
vi.mock("@/lib/db", () => {
    const table = { count: async () => 0 }
    return { db: { $queryRaw: vi.fn(), dataExportRequest: table, deletionRequest: table, processedWebhookEvent: table } }
})

describe("PolicyWallet billing configuration", () => {
    beforeEach(() => {
        vi.clearAllMocks()
        config.STRIPE_PORTAL_CONFIGURATION_ID = ""
    })

    it("uses the dedicated configuration for the current customer and returns to their account", async () => {
        config.STRIPE_PORTAL_CONFIGURATION_ID = "bpc_policywallet"
        await openCustomerPortal("cus_current")
        expect(create).toHaveBeenCalledWith({
            customer: "cus_current", locale: "el", configuration: "bpc_policywallet", return_url: "https://www.policywallet.gr/account/plan",
        })
    })

    it("keeps the existing default portal when no override is set", async () => {
        await openCustomerPortal("cus_current")
        expect(create).toHaveBeenCalledWith({ customer: "cus_current", locale: "el", return_url: "https://www.policywallet.gr/account/plan" })
    })

    it("does not report a production test key as a successful billing check", async () => {
        vi.stubEnv("VERCEL_ENV", "production")
        try {
            const { checks } = await runSyntheticLaunchChecks()
            const billing = checks.find(check => check.id === "billing_configuration")
            expect(billing?.status).toBe("warn")
            expect(billing?.details?.checkoutBlockReason).toBe("sandbox_in_production")
            expect(JSON.stringify(checks)).not.toContain("fixture")
        } finally {
            vi.unstubAllEnvs()
        }
    })
})
