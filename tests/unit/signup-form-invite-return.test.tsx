import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { el } from "@/lib/i18n/translations/el"

/**
 * The signup form keeps an invite's way back, and says what the server decided
 * (journeys audit 2026-11-25, A1 + A18).
 *
 * A18: an existing account that opened an invite link was sent to signup; the
 * «Έχετε ήδη λογαριασμό; Σύνδεση» link carried no callbackUrl, so signing in
 * never redeemed the invite and the relationship stayed pending forever.
 * A1: over an advisor-created row the action now creates nothing and sends a
 * link — the form must say «check your email», never push into the app.
 */

const push = vi.fn()
let query = "token=abc123&email=maria%40example.gr"
vi.mock("next/navigation", () => ({
    useRouter: () => ({ push }),
    useSearchParams: () => new URLSearchParams(query),
}))
vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ language: "el", t: el }) }))
const registerUser = vi.fn()
vi.mock("@/app/auth/actions", () => ({ registerUser: (...a: unknown[]) => registerUser(...a) }))
vi.mock("@/lib/landing/analytics", () => ({ trackLandingEvent: vi.fn() }))
vi.mock("@/components/auth/AuthShell", () => ({ AuthShell: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }))
vi.mock("@/components/auth/TrustPanel", () => ({ TrustPanel: () => null, MobileTrustFacts: () => null }))
vi.mock("@/components/auth/SocialAuthRow", () => ({ SocialAuthRow: ({ next }: { next: string }) => <i data-testid="social" data-next={next} /> }))
let providers: string[] = []
vi.mock("@/lib/auth/social-providers", () => ({ liveProvidersFor: () => providers }))

import { SignUpFormPage } from "@/app/auth/signup/SignupForm"

async function submit() {
    const user = userEvent.setup()
    await user.type(screen.getByLabelText(/Κωδικός πρόσβασης/), "correct-horse-1")
    await user.click(screen.getByRole("checkbox"))
    await user.click(screen.getByRole("button", { name: /Δημιουργία λογαριασμού/ }))
}

beforeEach(() => {
    vi.clearAllMocks()
    query = "token=abc123&email=maria%40example.gr"
    providers = []
})

describe("the sign-in link keeps the invite (A18)", () => {
    it("with a token, «Σύνδεση» returns to /invite/{token} after sign-in", () => {
        render(<SignUpFormPage fixedRole="policyholder" registrationsOpen />)
        const footer = screen.getByText("Έχετε ήδη λογαριασμό;").closest("p")!
        const link = within(footer).getByRole("link", { name: "Σύνδεση" })
        expect(link.getAttribute("href")).toBe(`/auth/signin?callbackUrl=${encodeURIComponent("/invite/abc123")}`)
    })

    it("without one, the link is the plain sign-in page", () => {
        query = ""
        render(<SignUpFormPage fixedRole="policyholder" registrationsOpen />)
        const footer = screen.getByText("Έχετε ήδη λογαριασμό;").closest("p")!
        expect(within(footer).getByRole("link", { name: "Σύνδεση" }).getAttribute("href")).toBe("/auth/signin")
    })

    it.each([
        ["policyholder", "plan=ph-plus&billing=annual", "/auth/signin?callbackUrl=", "/upgrade?billing=annual#plan-ph-plus"],
        ["policyholder", "plan=ph-pro", "/auth/signin?callbackUrl=", "/upgrade#plan-ph-pro"],
        ["agent", "plan=agent-pro&billing=annual", "/auth/signin?as=agent&callbackUrl=", "/agent/pricing?billing=annual#plan-agent-pro"],
        ["policyholder", "plan=//evil.example", "/auth/signin", ""],
    ] as const)("for %s with %s, the link leads to the plan they picked", (role, search, base, back) => {
        query = search
        render(<SignUpFormPage fixedRole={role} registrationsOpen />)
        const footer = screen.getByText("Έχετε ήδη λογαριασμό;").closest("p")!
        expect(within(footer).getByRole("link", { name: "Σύνδεση" }).getAttribute("href")).toBe(base + encodeURIComponent(back))
    })

    it("«account exists» is said in Greek with a sign-in link that keeps the invite", async () => {
        registerUser.mockResolvedValue({ success: false, error: el.auth.signupErrors.accountExists, code: "ACCOUNT_EXISTS" })
        render(<SignUpFormPage fixedRole="policyholder" registrationsOpen />)
        await submit()
        expect(await screen.findByText(el.auth.signupErrors.accountExists)).toBeTruthy()
        const links = screen.getAllByRole("link", { name: el.auth.signupErrors.signInInstead })
        expect(links.every((a) => a.getAttribute("href")?.includes(encodeURIComponent("/invite/abc123")))).toBe(true)
        expect(push).not.toHaveBeenCalled()
    })
})

describe("a claim waits for the inbox (A1)", () => {
    it("verificationPending → «check your email», no navigation into the app", async () => {
        registerUser.mockResolvedValue({ success: true, verificationPending: true })
        render(<SignUpFormPage fixedRole="policyholder" registrationsOpen />)
        await submit()
        expect(await screen.findByText(el.auth.claim.pendingTitle)).toBeTruthy()
        expect(screen.getByText(el.auth.claim.pendingBody.replace("{email}", "maria@example.gr"))).toBeTruthy()
        expect(push).not.toHaveBeenCalled()
    })

    it("control: an ordinary signup still moves on", async () => {
        registerUser.mockResolvedValue({ success: true, redirect: "/auth/signup/confirmation?role=policyholder" })
        render(<SignUpFormPage fixedRole="policyholder" registrationsOpen />)
        await submit()
        await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/auth/signup/confirmation?role=policyholder"))
    })
})

describe("selected plan before registration", () => {
    it("identifies a paused plan and the Free starting tier before either signup method", () => {
        query = "plan=ph-pro&billing=annual"
        render(<SignUpFormPage fixedRole="policyholder" registrationsOpen checkoutBlock="sandbox_in_production" />)
        expect(screen.getByText(/Επιλέξατε το Family/)).toHaveTextContent(/δωρεάν πλάνο.*online αγορές/)
    })
    it("does not display arbitrary plan names or an unavailable message on ordinary signup", () => {
        query = "plan=CustomTest"
        render(<SignUpFormPage fixedRole="policyholder" registrationsOpen checkoutBlock="unconfigured" />)
        expect(screen.queryByText(/CustomTest|online αγορές/)).toBeNull()
    })
})

describe("an invited person is told who invited them, and Google does not lose it", () => {
    it.each(["policy", "family", "client"] as const)("%s: the inviter and what it is for", (kind) => {
        render(<SignUpFormPage fixedRole="policyholder" registrationsOpen invitation={{ kind, inviter: "Μαρία Παππά" }} />)
        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Πρόσκληση από: Μαρία Παππά")
        expect(screen.getByText(el.auth.invitation[kind])).toBeTruthy()
    })

    it("an inviter with no name is not invented", () => {
        render(<SignUpFormPage fixedRole="agent" registrationsOpen invitation={{ kind: "advisor", inviter: null }} />)
        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(el.auth.invitation.title)
    })

    // It went straight to /onboarding: the account was created and the invitation never accepted.
    it("signing up with Google comes back to the invitation", () => {
        providers = ["google"]
        const { unmount } = render(<SignUpFormPage fixedRole="policyholder" registrationsOpen />)
        expect(screen.getByTestId("social").dataset.next).toBe("/invite/abc123")
        unmount()
        query = ""
        render(<SignUpFormPage fixedRole="policyholder" registrationsOpen />)
        expect(screen.getByTestId("social").dataset.next).toBe("/onboarding")
    })
})

describe("a corrected field does not move the controls below it on blur", () => {
    it("clears the message while typing, and the message takes the rule's place", async () => {
        const user = userEvent.setup()
        render(<SignUpFormPage fixedRole="policyholder" registrationsOpen />)
        await user.click(screen.getByRole("button", { name: /Δημιουργία λογαριασμού/ }))
        await screen.findByText("Χρησιμοποιήστε τουλάχιστον 8 χαρακτήρες.")
        expect(screen.queryByText("Τουλάχιστον 8 χαρακτήρες.")).toBeNull()

        await user.type(screen.getByLabelText(/Κωδικός πρόσβασης/), "correct-horse-1")
        // Focus is still in the field: the message must already be gone.
        expect(screen.queryByText("Χρησιμοποιήστε τουλάχιστον 8 χαρακτήρες.")).toBeNull()
        expect(screen.getByText("Τουλάχιστον 8 χαρακτήρες.")).toBeInTheDocument()
    })
})
