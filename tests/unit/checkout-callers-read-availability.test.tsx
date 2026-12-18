/**
 * Every door that starts a checkout reads whether this deployment can take
 * money — journeys audit 2026-11-25, A2.
 *
 * `publicCheckoutAvailability()` (lib/pricing/stripe-mode.ts) is the ONE answer
 * to «can this deployment take money». Until Nov 2026 only the public pricing
 * card read it. UpgradeModal, CarriedPlanCard, /upgrade, /account/plan and the
 * sign-up confirmation card offered a live buy button on a production
 * deployment with a sandbox key, and every one of them ended in «Δοκιμάστε
 * ξανά» — a retry that cannot succeed. The €3 report unlock and the token
 * top-up opened a sandbox checkout that charges nothing.
 *
 * THE UNIVERSE is enumerated from the filesystem, never listed: every .ts/.tsx
 * under app/, components/, lib/, hooks/ and contexts/ whose CODE (comments
 * stripped — a mention is not a call) starts a checkout:
 *   - posts to `/api/v1/billing/checkout` or a `/report-unlock` /
 *     `/tokens/purchase` route,
 *   - calls `upgradeSubscription(`,
 *   - calls a `create…CheckoutSession(`, or
 *   - calls `checkout.sessions.create(` itself.
 * Such a file must (a) READ availability — `publicCheckoutAvailability(`, the
 * client's `checkout.available` from `usePlanFacts()`, or the pricing card's
 * `checkoutUnavailableReason` — and (b) MAP the refusal code
 * (`isCheckoutUnavailable(` / `CHECKOUT_UNAVAILABLE`), so a door that refuses
 * anyway is never answered with «try again». A file that delegates is exempt
 * only with a reason, and the delegate is asserted below.
 *
 * A second arm works at FUNCTION granularity: every function that calls
 * `checkout.sessions.create(` must ask `publicCheckoutAvailability()` first,
 * because a file-level match let lib/billing.ts's one-off payment sessions hide
 * behind createCheckoutSession's check.
 *
 * Probe: tests/fixtures/guard-probes/checkout-caller-ignores-availability.tsx.txt.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

const ROOTS = ["app", "components", "lib", "hooks", "contexts"]

const STARTS_CHECKOUT =
    /\/api\/v1\/billing\/checkout|\/report-unlock[`'"]|\/tokens\/purchase[`'"]|(?<!function\s)\bupgradeSubscription\(|(?<!function\s)\bcreate\w*CheckoutSession\(|\bcheckout\.sessions\.create\(/
const READS_AVAILABILITY = /\bpublicCheckoutAvailability\(|\bcheckout\.available\b|\bcheckoutUnavailableReason\b/
const MAPS_REFUSAL = /\bisCheckoutUnavailable\(|\bCHECKOUT_UNAVAILABLE(?:_CODE)?\b/

// path -> why this file does not itself read availability.
const EXEMPT: Record<string, string> = {
    "app/api-docs/page.tsx": "developer documentation of the endpoint path; sells nothing",
    "app/api/v1/billing/checkout/route.ts":
        "delegates to createCheckoutSession (lib/billing.ts), the door, and maps its CHECKOUT_UNAVAILABLE to a 503 with that code (asserted below)",
    "app/api/v1/policies/[id]/report-unlock/route.ts":
        "delegates to createReportUnlockCheckoutSession (lib/billing.ts), which asks first (function arm), and maps CHECKOUT_UNAVAILABLE to a 503 (asserted below)",
    "app/api/v1/tokens/purchase/route.ts":
        "delegates to createTokenCheckoutSession (lib/billing.ts), which asks first (function arm), and maps CHECKOUT_UNAVAILABLE to a 503 (asserted below)",
    "app/(protected)/upgrade/UpgradeClient.tsx":
        "renders PricingComparison, which reads checkout.available before it renders a button (asserted below); maps the refusal itself",
}

function walk(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
        const p = join(dir, name)
        if (statSync(p).isDirectory()) walk(p, out)
        else if (/\.(ts|tsx)$/.test(name)) out.push(p)
    }
    return out
}

/** A mention in a comment is not a call. */
function stripComments(src: string): string {
    return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1")
}

export function startsCheckout(src: string): boolean {
    return STARTS_CHECKOUT.test(stripComments(src))
}

export function ignoresAvailability(path: string, src: string): boolean {
    const code = stripComments(src)
    if (!STARTS_CHECKOUT.test(code) || path in EXEMPT) return false
    return !READS_AVAILABILITY.test(code) || !MAPS_REFUSAL.test(code)
}

/** Every function body (top-level `function` / `export async function`) that creates a Stripe session without asking first. */
export function sessionCreatorsWithoutGate(src: string): string[] {
    const code = stripComments(src)
    const starts = [...code.matchAll(/(?:^|\n)(?:export\s+)?(?:async\s+)?function\s+(\w+)/g)]
    const offenders: string[] = []
    starts.forEach((m, i) => {
        const body = code.slice(m.index!, i + 1 < starts.length ? starts[i + 1].index : code.length)
        const create = body.indexOf("checkout.sessions.create(")
        if (create < 0) return
        const ask = body.indexOf("publicCheckoutAvailability(")
        if (ask < 0 || ask > create) offenders.push(m[1])
    })
    // A route handler written as `export async function POST` is caught above;
    // a module-level create outside any function is caught here.
    if (starts.length === 0 && /checkout\.sessions\.create\(/.test(code) && !/publicCheckoutAvailability\(/.test(code)) {
        offenders.push("<module>")
    }
    return offenders
}

const files = ROOTS.flatMap((r) => walk(r))
const read = (f: string) => readFileSync(f, "utf-8")

describe("every checkout door reads publicCheckoutAvailability (A2)", () => {
    it("enumerates a real universe of checkout doors", () => {
        const doors = files.filter((f) => startsCheckout(read(f)))
        // UpgradeModal, CarriedPlanCard, PlanSection, /upgrade, /account actions,
        // the public pricing client, the agent pricing client, the report unlock,
        // three routes and lib/billing.ts at least.
        expect(doors.length).toBeGreaterThanOrEqual(10)
        for (const f of [
            "components/monetization/UpgradeModal.tsx",
            "components/monetization/CarriedPlanCard.tsx",
            "components/settings/sections/PlanSection.tsx",
            "app/(protected)/account/actions.ts",
            "lib/billing.ts",
        ]) {
            expect(doors, `${f} should be in the universe`).toContain(f)
        }
    })

    it("every door reads availability and maps the refusal, or is exempt with a reason", () => {
        const offenders = files.filter((f) => ignoresAvailability(f, read(f)))
        expect(offenders, `checkout doors that ignore publicCheckoutAvailability():\n${offenders.join("\n")}`).toEqual([])
    })

    it("every function that creates a Stripe session asks first", () => {
        const offenders = files.flatMap((f) => sessionCreatorsWithoutGate(read(f)).map((fn) => `${f}: ${fn}`))
        expect(offenders).toEqual([])
    })

    it("the exemptions still exist and their delegates really read availability", () => {
        for (const path of Object.keys(EXEMPT)) expect(files, `${path} is exempt but gone`).toContain(path)
        for (const routePath of [
            "app/api/v1/billing/checkout/route.ts",
            "app/api/v1/policies/[id]/report-unlock/route.ts",
            "app/api/v1/tokens/purchase/route.ts",
        ]) {
            const route = stripComments(read(routePath))
            expect(route, routePath).toMatch(/CHECKOUT_UNAVAILABLE/)
            expect(route, routePath).toMatch(/503/)
        }
        const comparison = stripComments(read("components/account/PricingComparison.tsx"))
        expect(comparison).toMatch(READS_AVAILABILITY)
        expect(comparison).toMatch(/checkoutUnavailableSentence\(/)
        expect(stripComments(read("app/(protected)/upgrade/UpgradeClient.tsx"))).toMatch(MAPS_REFUSAL)
    })

    it("the sign-up confirmation card reads availability and drops «Θα ενεργοποιηθεί» when it is closed", () => {
        const src = stripComments(read("app/auth/signup/confirmation/page.tsx"))
        expect(src).toMatch(/checkout\.available/)
        expect(src).toMatch(/selectedPlanBlocked \?[\s\S]*checkoutUnavailableSentence\([\s\S]*:\s*\([\s\S]*copy\.selectedPlanNote/)
    })

    it("probe: the detector flags a door that never asks", () => {
        const probe = read("tests/fixtures/guard-probes/checkout-caller-ignores-availability.tsx.txt")
        expect(startsCheckout(probe)).toBe(true)
        expect(ignoresAvailability("probe.tsx", probe)).toBe(true)
        // ...and the function arm flags its session creator.
        expect(sessionCreatorsWithoutGate(probe)).toEqual(["createGiftCheckout"])
    })

    it("a mention in a comment is neither a door nor a reading", () => {
        expect(startsCheckout('// fetch("/api/v1/billing/checkout")\nexport const x = 1')).toBe(false)
        expect(
            ignoresAvailability("x.tsx", '// checkout.available is read by the parent\nfetch("/api/v1/billing/checkout")')
        ).toBe(true)
    })

    it("the in-app doors say what the pricing card says — one sentence, never «try again»", async () => {
        const { CHECKOUT_UNAVAILABLE_COPY, checkoutUnavailableSentence } = await import("@/lib/pricing/checkout-unavailable-copy")
        for (const reason of ["sandbox_in_production", "unconfigured"] as const) {
            expect(CHECKOUT_UNAVAILABLE_COPY[reason].el).not.toMatch(/Δοκιμάστε ξανά/)
            expect(CHECKOUT_UNAVAILABLE_COPY[reason].en).not.toMatch(/try again/i)
            expect(CHECKOUT_UNAVAILABLE_COPY[reason].el).not.toMatch(/stripe|sandbox/i)
        }
        // The card imports the same table rather than holding its own copy.
        expect(read("components/pricing/PricingCard.tsx")).toMatch(/from "@\/lib\/pricing\/checkout-unavailable-copy"/)
        expect(checkoutUnavailableSentence(null, "el")).toBe(CHECKOUT_UNAVAILABLE_COPY.unconfigured.el)
    })
})

describe("the one-off payment doors refuse on a deployment that cannot charge", () => {
    const saved = { key: process.env.STRIPE_SECRET_KEY, env: process.env.VERCEL_ENV }
    afterEach(() => {
        process.env.STRIPE_SECRET_KEY = saved.key
        process.env.VERCEL_ENV = saved.env
    })

    it("report unlock and token top-up throw CHECKOUT_UNAVAILABLE before any session exists", async () => {
        vi.resetModules()
        const create = vi.fn()
        vi.doMock("@/lib/stripe", () => ({ stripe: { checkout: { sessions: { create } } } }))
        vi.doMock("@/lib/db", () => ({ db: { user: { findUnique: vi.fn(async () => ({ email: "u@example.com" })) } } }))
        process.env.STRIPE_SECRET_KEY = "sk_test_fixture"
        process.env.VERCEL_ENV = "production"
        const billing = await import("@/lib/billing")
        await expect(billing.createReportUnlockCheckoutSession("u1", "p1")).rejects.toThrow("CHECKOUT_UNAVAILABLE")
        await expect(billing.createTokenCheckoutSession("u1", "small")).rejects.toThrow("CHECKOUT_UNAVAILABLE")
        expect(create).not.toHaveBeenCalled()
        vi.doUnmock("@/lib/stripe")
        vi.doUnmock("@/lib/db")
    })
})

// ── The modal: availability (A2) and which plans it offers (A3) ─────────────

const planFacts = vi.hoisted(() => ({ checkout: { available: true, reason: null as string | null } }))
vi.mock("@/components/monetization/PlanFactsProvider", async () => {
    const { PLAN_PRICING } = await import("@/lib/monetization/feature-gates")
    return {
        usePlanFacts: () => ({
            facts: null,
            tierPricing: (tier: "plus" | "pro") => ({ ...PLAN_PRICING[tier], trialDays: PLAN_PRICING[tier].trialDays ?? 0 }),
            freePolicyLimit: 3,
            plusPolicyLimit: 10,
            checkout: planFacts.checkout,
        }),
    }
})
vi.mock("@/contexts/LanguageContext", async () => {
    const { el } = await import("@/lib/i18n/translations/el")
    return { useLanguage: () => ({ t: el, language: "el", setLanguage: () => undefined }) }
})
vi.mock("next/navigation", () => ({ usePathname: () => "/wallet/p1" }))
vi.mock("@/lib/journey/funnel", () => ({ trackJourneyEvent: vi.fn() }))
const toastMock = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }))
vi.mock("sonner", () => ({ toast: toastMock }))

import { UpgradeModal } from "@/components/monetization/UpgradeModal"
import { CarriedPlanCard, carriedPlanAdditions } from "@/components/monetization/CarriedPlanCard"

describe("UpgradeModal offers only plans that unlock the feature, and no unsupported claim (A3)", () => {
    beforeEach(() => {
        planFacts.checkout = { available: true, reason: null }
        toastMock.error.mockClear()
        // tokens/usage → the free tier; checkout → whatever a case sets.
        globalThis.fetch = vi.fn(async (url: string) => ({
            ok: true,
            json: async () => (String(url).includes("tokens/usage") ? { data: { tier: "free" } } : {}),
        })) as any
    })

    const open = (featureKey: any) =>
        render(<UpgradeModal isOpen onClose={() => {}} featureKey={featureKey} triggerSource="test" />)

    it.each([
        ["insurance_review", "Plus", "ph-plus", "39"],
        ["household_review", "Family", "ph-pro", "79"],
    ])("keeps the annual review recommendation and checkout aligned for %s", async (feature, name, planId, price) => {
        open(feature)
        const button = await screen.findByText(new RegExp("Συνέχεια με " + name))
        expect(button.textContent).toContain(price)
        expect(screen.queryByText(/Ξεκινήστε με Plus/)).toBeNull()
        fireEvent.click(button)
        await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledWith(
            "/api/v1/billing/checkout", expect.objectContaining({ body: expect.any(String) }),
        ))
        const checkout = vi.mocked(globalThis.fetch).mock.calls.find(([url]) => url === "/api/v1/billing/checkout")
        expect(JSON.parse(String(checkout?.[1]?.body))).toMatchObject({ planId, billingPeriod: "annual", feature })
    })

    it("shows only the Plus enquiry for a personal review while payments are paused", async () => {
        planFacts.checkout = { available: false, reason: "sandbox_in_production" }
        open("insurance_review")
        await waitFor(() => expect(document.body.textContent).toMatch(/Plus — /))
        expect(document.body.textContent).not.toContain("Family")
        expect(document.querySelector("[data-checkout-unavailable]")).toBeTruthy()
    })

    it("from the deep-analysis paywall it offers Family only — Plus does not unlock it", async () => {
        open("full_ai_policy_analysis")
        await waitFor(() => expect(screen.getByText(/Συνέχεια με Family/)).toBeTruthy())
        expect(screen.queryByText(/Ξεκινήστε με Plus/)).toBeNull()
    })

    it("from the policy-limit paywall it offers both, because Plus raises the limit", async () => {
        open("policy_upload_limit")
        await waitFor(() => expect(screen.getByText(/Ξεκινήστε με Plus/)).toBeTruthy())
        expect(screen.getByText(/Συνέχεια με Family/)).toBeTruthy()
    })

    it("never claims popularity or best value", () => {
        const { container } = open("policy_upload_limit")
        expect(document.body.textContent).not.toMatch(/δημοφιλ|Καλύτερη αξία|popular|best value/i)
        expect(container).toBeTruthy()
    })

    it("on a deployment that cannot charge: prices stay, buttons go, the pricing card's sentence shows (A2)", async () => {
        planFacts.checkout = { available: false, reason: "sandbox_in_production" }
        open("policy_upload_limit")
        await waitFor(() => expect(document.querySelector('[data-checkout-unavailable="sandbox_in_production"]')).not.toBeNull())
        expect(screen.queryByText(/Συνέχεια με Family/)).toBeNull()
        expect(screen.queryByText(/Ξεκινήστε με Plus/)).toBeNull()
        expect(document.body.textContent).toMatch(/Οι online αγορές είναι προσωρινά κλειστές/)
        expect(document.body.textContent).toMatch(/Family — /)
        expect(document.body.textContent).not.toMatch(/Δοκιμάστε ξανά/)
    })

    it("a refusal from the door reads the same — never «Δοκιμάστε ξανά» (A2)", async () => {
        globalThis.fetch = vi.fn(async (url: string) => ({
            ok: !String(url).includes("billing/checkout"),
            json: async () =>
                String(url).includes("billing/checkout")
                    ? { data: null, error: { code: "CHECKOUT_UNAVAILABLE", message: "Online purchases are paused" } }
                    : { data: { tier: "free" } },
        })) as any
        open("full_ai_policy_analysis")
        const button = await screen.findByText(/Συνέχεια με Family/)
        fireEvent.click(button)
        await waitFor(() => expect(document.querySelector("[data-checkout-unavailable]")).not.toBeNull())
        expect(toastMock.error).not.toHaveBeenCalled()
        expect(document.body.textContent).not.toMatch(/Δοκιμάστε ξανά/)
    })
})

describe("CarriedPlanCard speaks per plan, from the plan's own claims, formally (A3)", () => {
    beforeEach(() => {
        planFacts.checkout = { available: true, reason: null }
        try { window.localStorage.clear() } catch { /* ignore */ }
    })

    it("Plus is never promised the full AI analysis; Family is", () => {
        const plus = carriedPlanAdditions("ph-plus", "el")
        const family = carriedPlanAdditions("ph-pro", "el")
        expect(plus.join(" ")).not.toMatch(/ανάλυση AI/i)
        expect(plus).toContain("Έως 10 ασφαλιστήρια")
        expect(family).toContain("Πλήρης ανάλυση AI")
        expect(family).toContain("Έως 25 ασφαλιστήρια")
    })

    it("renders the plan's additions and no informal «σε περιμένει»", async () => {
        render(<CarriedPlanCard planId="ph-plus" billingPeriod="monthly" />)
        await waitFor(() => expect(document.querySelector('[data-carried-plan-claims="ph-plus"]')).not.toBeNull())
        expect(document.body.textContent).not.toMatch(/σε περιμένει|επέλεξες|πλήρη ανάλυση AI/)
        expect(screen.getByText(/Ενεργοποίηση Plus/)).toBeTruthy()
    })

    it("on a deployment that cannot charge, the activation button gives way to the sentence (A2)", async () => {
        planFacts.checkout = { available: false, reason: "unconfigured" }
        render(<CarriedPlanCard planId="ph-pro" billingPeriod="monthly" />)
        await waitFor(() => expect(document.querySelector('[data-checkout-unavailable="unconfigured"]')).not.toBeNull())
        expect(screen.queryByText(/Ενεργοποίηση Family/)).toBeNull()
    })
})
