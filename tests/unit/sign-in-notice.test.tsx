import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { Toaster } from "sonner"

vi.mock("@/contexts/LanguageContext", async () => {
    const { getTranslations } = await import("@/lib/i18n")
    const t = getTranslations("el")
    return { useLanguage: () => ({ t, language: "el" }) }
})

import { SignInNotice } from "@/components/auth/SignInNotice"
import { parseSignInNotice, SIGN_IN_NOTICE_COOKIE } from "@/lib/auth/sign-in-notice"
import { getTranslations } from "@/lib/i18n"

const text = getTranslations("el").auth.notices

afterEach(() => {
    cleanup()
    document.cookie = `${SIGN_IN_NOTICE_COOKIE}=; path=/; max-age=0`
})

describe("the notice a sign-in leaves", () => {
    // The root layout mounts <Toaster> AFTER the page, as here.
    it("is shown on a full page load, and dismissing it ends it", async () => {
        document.cookie = `${SIGN_IN_NOTICE_COOKIE}=access_reset; path=/`
        render(<><SignInNotice notice="access_reset" /><Toaster /></>)
        await screen.findByText(text.accessReset)

        fireEvent.click(document.querySelector("[data-close-button]")!)
        await waitFor(() => expect(document.cookie).not.toContain(SIGN_IN_NOTICE_COOKIE))
    })

    it("shows nothing for a missing or unknown value", () => {
        expect(parseSignInNotice(undefined)).toBeNull()
        expect(parseSignInNotice("<b>hello</b>")).toBeNull()
        expect(parseSignInNotice("role_mismatch")).toBe("role_mismatch")
    })
})
