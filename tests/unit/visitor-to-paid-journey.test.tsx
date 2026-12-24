/**
 * Visitor → user → paid, 2026-12-23. Each case is a defect found by walking
 * the journey (docs/audits/visitor-to-paid-2026-12-23.md).
 */
import { beforeEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"

const sendClientInvite = vi.fn()
const completeOnboarding = vi.fn()
const uploadAgentAsset = vi.fn()
const updateAgentProfile = vi.fn()
const checkpoint = vi.fn()

vi.mock("@/app/onboarding/agent/actions", () => ({
    sendClientInvite: (...a: unknown[]) => sendClientInvite(...a),
    completeOnboarding: (...a: unknown[]) => completeOnboarding(...a),
    uploadAgentAsset: (...a: unknown[]) => uploadAgentAsset(...a),
    updateAgentProfile: (...a: unknown[]) => updateAgentProfile(...a),
}))
vi.mock("@/hooks/useSupabaseUser", () => ({ useSupabaseUser: () => ({ user: { id: "agent-1" } }) }))
vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ language: "en", setLanguage: () => {} }) }))
vi.mock("@/lib/journey/funnel", () => ({ trackJourneyEvent: vi.fn() }))
vi.mock("@/lib/landing/analytics", () => ({ trackLandingEvent: vi.fn() }))
vi.mock("@/app/onboarding/actions", () => ({ completeOnboardingStep: vi.fn() }))
vi.mock("@/app/auth/actions", () => ({ resendVerificationEmail: vi.fn() }))
vi.mock("@/app/auth/signup/confirmation/actions", () => ({ getSignupCheckpointState: () => checkpoint() }))
vi.mock("@/components/auth/AuthShell", () => ({ AuthShell: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }))
vi.mock("next/navigation", () => ({
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
    useSearchParams: () => new URLSearchParams("role=policyholder&plan=ph-plus&billing=monthly"),
    usePathname: () => "/",
}))

import { FirstClientInviteStep } from "@/components/onboarding/agent/FirstClientInviteStep"
import { AgencyBrandingStep } from "@/components/onboarding/agent/AgencyBrandingStep"
import { PricingComparison } from "@/components/account/PricingComparison"
import SignUpConfirmationPage from "@/app/auth/signup/confirmation/page"
import { formatFileSize } from "@/lib/i18n/format"
import { firstNameLabel } from "@/lib/wallet/policy-identity"
import { authLinkEmail } from "@/lib/email/auth-link-email"

beforeEach(() => vi.clearAllMocks())

describe("agent's first client invite reports what happened", () => {
    const send = () => {
        render(<FirstClientInviteStep onNext={() => {}} onBack={() => {}} />)
        fireEvent.change(screen.getByLabelText(/client email/i), { target: { value: "c@example.com" } })
        fireEvent.click(screen.getByRole("button", { name: /send invite/i }))
    }

    it("a refused invite is an error, never «sent»", async () => {
        sendClientInvite.mockResolvedValue({ success: false, error: "x" })
        send()
        await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/was not sent/i))
        expect(screen.queryByText(/^invite sent$/i)).toBeNull()
    })

    it("an invite whose email did not leave hands over the link", async () => {
        sendClientInvite.mockResolvedValue({ success: true, token: "tok123", emailQueued: false })
        send()
        await waitFor(() => expect(screen.getByLabelText(/invite link/i)).toHaveValue(`${window.location.origin}/invite/tok123`))
        expect(screen.queryByText(/^invite sent$/i)).toBeNull()
    })

    it("a sent invite says so", async () => {
        sendClientInvite.mockResolvedValue({ success: true, token: "tok123", emailQueued: true })
        send()
        await waitFor(() => expect(screen.getByText(/^invite sent$/i)).toBeInTheDocument())
    })

    it("does not leave setup when finishing failed", async () => {
        completeOnboarding.mockResolvedValue({ success: false })
        const onNext = vi.fn()
        render(<FirstClientInviteStep onNext={onNext} onBack={() => {}} />)
        fireEvent.click(screen.getByRole("button", { name: /finish setup/i }))
        await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument())
        expect(onNext).not.toHaveBeenCalled()
    })
})

it("a refused logo keeps the agent on the step", async () => {
    uploadAgentAsset.mockResolvedValue({ success: false })
    const onNext = vi.fn()
    const { container } = render(<AgencyBrandingStep phone="" website="" onContact={() => {}} onNext={onNext} onBack={() => {}} />)
    fireEvent.change(container.querySelector("input[type=file]")!, { target: { files: [new File(["x"], "logo.png", { type: "image/png" })] } })
    fireEvent.click(screen.getByRole("button", { name: /continue/i }))
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/logo was not saved/i))
    expect(onNext).not.toHaveBeenCalled()
})

describe("sign-up confirmation", () => {
    const state = (verified: boolean) => ({ authenticated: true, required: false, verified, needsEmailVerification: !verified, email: "a@example.com" })

    it("puts the email step before the chosen plan", async () => {
        checkpoint.mockResolvedValue(state(false))
        render(<SignUpConfirmationPage />)
        const email = await screen.findByText("a@example.com")
        const plan = screen.getByText("Your selected plan")
        expect(email.compareDocumentPosition(plan) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it("notices a verification done in another tab when the person returns", async () => {
        checkpoint.mockResolvedValue(state(false))
        render(<SignUpConfirmationPage />)
        await screen.findByRole("heading", { name: "Verify your email" })
        checkpoint.mockResolvedValue(state(true))
        fireEvent.focus(window)
        await screen.findByRole("heading", { name: "Your wallet account is ready" })
    })

    it("keeps a verification noticed while the first check was still running", async () => {
        let finishFirst = (_: unknown) => {}
        checkpoint.mockReturnValueOnce(new Promise((resolve) => { finishFirst = resolve }))
        render(<SignUpConfirmationPage />)
        checkpoint.mockResolvedValue(state(true))
        fireEvent.focus(window)
        expect(checkpoint).toHaveBeenCalledTimes(2)
        await act(async () => {})
        finishFirst(state(false))
        await screen.findByRole("heading", { name: "Your wallet account is ready" })
    })
})

describe("plan cards for someone who already pays", () => {
    const card = (container: HTMLElement, id: string) => within(container.querySelector<HTMLElement>(`#plan-${id}`)!)

    it("never calls the cheaper plan an upgrade, nor offers a trial of the current one", () => {
        const { container } = render(<PricingComparison currentPlanId="ph-pro" onSelectPlan={() => {}} />)
        expect(card(container, "ph-plus").queryByRole("button", { name: "Upgrade" })).toBeNull()
        expect(card(container, "ph-pro").queryByText(/free trial/i)).toBeNull()
        expect(card(container, "ph-pro").getByRole("button", { name: "Current plan" })).toBeDisabled()
    })
})

it("shows a small file in KB, not as 0.00 MB", () => {
    expect(formatFileSize(1500, "en")).toBe("1 KB")
    expect(formatFileSize(2.5 * 1024 * 1024, "el")).toBe("2,5 MB")
})

it("does not greet a person by the first part of their email address", () => {
    expect(firstNameLabel("maria.walk1", "maria.walk1@example.com")).toBe("")
    expect(firstNameLabel("Maria Papa", "maria.walk1@example.com")).toBe("Maria")
})

it("an account email carries the link as a button and as text, escaped", () => {
    const mail = authLinkEmail("en", "https://x.test/v?a=1&b=2", { subject: "S", title: "T", body: "B", action: "Go", ignore: "<i>" })
    expect(mail.html.match(/https:\/\/x\.test\/v\?a=1&amp;b=2/g)).toHaveLength(2)
    expect(mail.html).not.toContain("<i>")
    expect(mail.text).toContain("https://x.test/v?a=1&b=2")
})
