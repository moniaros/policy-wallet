// @vitest-environment jsdom
import { StrictMode, type ReactNode } from "react"
import { render, screen } from "@testing-library/react"
import { expect, it, vi } from "vitest"
import VerifyEmailPage from "@/app/auth/verify-email/page"
import { verifyEmailToken } from "@/app/auth/verify-email/actions"

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("token=once&email=qa%40example.com") }))
vi.mock("@/components/auth/AuthShell", () => ({ AuthShell: ({ children }: { children: ReactNode }) => children }))
vi.mock("@/app/auth/verify-email/actions", () => ({ verifyEmailToken: vi.fn().mockResolvedValue({ success: true }) }))
vi.mock("@/app/auth/actions", () => ({ resendVerificationEmail: vi.fn() }))
vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ language: "en" }) }))
vi.mock("@/lib/landing/analytics", () => ({ trackLandingEvent: vi.fn() }))

it("redeems the one-use link just once when React replays the verification effect", async () => {
    render(<StrictMode><VerifyEmailPage /></StrictMode>)
    expect(await screen.findByRole("heading", { name: "Email Verified!" })).toBeTruthy()
    expect(verifyEmailToken).toHaveBeenCalledExactlyOnceWith("once", "qa@example.com", "en")
})
