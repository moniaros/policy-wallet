import { beforeEach, describe, expect, it, vi } from "vitest"
import { readFileSync } from "node:fs"
import { render, screen, within } from "@testing-library/react"
import { LanguageProvider } from "@/contexts/LanguageContext"
import { TranslationsProvider } from "@/contexts/TranslationsProvider"
import { AppShell, BOTTOM_NAV_ADD_HREF, showsBottomNavAdd } from "@/components/shell/AppShell"
import { getTranslations } from "@/lib/i18n"

/**
 * Journeys audit 2026-11-25, B15: the policyholder's phone bar had no way to
 * add a policy. It now carries a «+» to /wallet/add that floats above the
 * pill, inside the bottom-navigation landmark, with all five tabs kept.
 */

const nav = vi.hoisted(() => ({ pathname: "/dashboard" }))
vi.mock("next/navigation", () => ({
    usePathname: () => nav.pathname,
    useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))
vi.mock("@vercel/analytics", () => ({ track: vi.fn() }))
vi.mock("@/components/pwa/InstallPrompt", () => ({ InstallPrompt: () => null }))
vi.mock("@/app/(protected)/role-actions", () => ({ setActiveRole: vi.fn() }))

const el = getTranslations("el")

function renderShell(role: "policyholder" | "agent" | "admin" = "policyholder") {
    return render(
        <LanguageProvider>
            <TranslationsProvider>
                <AppShell
                    navigation={[{ title: "Main", items: [{ label: "Home", href: "/dashboard" }] }]}
                    currentRole={{ role, label: role }}
                    user={{ name: "Test Person", email: "p@example.com" }}
                >
                    <p>page content</p>
                </AppShell>
            </TranslationsProvider>
        </LanguageProvider>
    )
}

function bottomNav() {
    return screen.getAllByRole("navigation").find((n) => n.className.includes("fixed bottom-0"))
}

beforeEach(() => {
    nav.pathname = "/dashboard"
})

describe("B15: the phone bar can add a policy", () => {
    it("a policyholder's bar carries the add action, inside the nav landmark, to the one add page", () => {
        const { container } = renderShell()
        const bar = bottomNav()!
        const add = within(bar).getByRole("link", { name: el.nav.addPolicy })
        expect(el.nav.addPolicy).toBe("Προσθήκη ασφαλιστηρίου")
        expect(add.getAttribute("href")).toBe(BOTTOM_NAV_ADD_HREF)
        expect(BOTTOM_NAV_ADD_HREF).toBe("/wallet/add")
        // A 56px touch target that floats above the pill (absolute — the tabs keep their width).
        expect(add.className).toMatch(/\bh-14\b/)
        expect(add.className).toMatch(/\bw-14\b/)
        expect(add.className).toMatch(/\babsolute\b/)
        expect(add.className).toMatch(/\bbottom-full\b/)
        // The page under it reserves the button's height as well as the bar's.
        expect(container.querySelector("main")!.className).toMatch(/\bpw-bottom-add-reserve\b/)
    })

    it("keeps all five tabs — no tab was traded for it", () => {
        renderShell()
        const bar = bottomNav()!
        const hrefs = within(bar)
            .getAllByRole("link")
            .map((a) => a.getAttribute("href"))
        expect(hrefs).toEqual(["/dashboard", "/wallet", "/protection", "/recommendations", "/wellness", "/wallet/add"])
    })

    it("is not rendered where the page owns that corner (/wallet) or the action (/wallet/add)", () => {
        for (const pathname of ["/wallet", "/wallet/add", "/wallet/add/review"]) {
            nav.pathname = pathname
            const { container, unmount } = renderShell()
            expect(within(bottomNav()!).queryByRole("link", { name: el.nav.addPolicy }), pathname).toBeNull()
            expect(container.querySelector("main")!.className, pathname).not.toMatch(/pw-bottom-add-reserve/)
            unmount()
        }
    })

    it("is rendered on a policy's own page and every other policyholder surface", () => {
        for (const pathname of ["/wallet/abc123", "/protection", "/wellness", "/notifications", "/account"]) {
            expect(showsBottomNavAdd("policyholder", pathname), pathname).toBe(true)
        }
        nav.pathname = "/wallet/abc123"
        renderShell()
        expect(within(bottomNav()!).getByRole("link", { name: el.nav.addPolicy })).toBeTruthy()
    })

    it("is a policyholder action: the agent's bar and the admin's (no bar) do not carry it", () => {
        expect(showsBottomNavAdd("agent", "/dashboard/agent")).toBe(false)
        expect(showsBottomNavAdd("admin", "/admin/dashboard")).toBe(false)
        nav.pathname = "/dashboard/agent"
        const { container } = renderShell("agent")
        expect(screen.queryByRole("link", { name: el.nav.addPolicy })).toBeNull()
        expect(container.querySelector("main")!.className).not.toMatch(/pw-bottom-add-reserve/)
    })

    it("lifts above an open install card instead of being painted over (the card publishes its clearance)", () => {
        renderShell()
        const add = screen.getByRole("link", { name: el.nav.addPolicy })
        expect(add.className).toContain("var(--pw-install-prompt-clearance,0px)")
        const prompt = readFileSync("components/pwa/InstallPrompt.tsx", "utf8")
        expect(prompt).toMatch(/setProperty\("--pw-install-prompt-clearance"/)
        expect(prompt).toMatch(/removeProperty\("--pw-install-prompt-clearance"\)/)
        const css = readFileSync("app/globals.css", "utf8")
        expect(css).toMatch(/\.pw-bottom-nav-reserve\.pw-bottom-add-reserve\s*\{[^}]*--pw-bottom-add-h/)
    })

    it("both languages name it", () => {
        expect(getTranslations("en").nav.addPolicy).toBe("Add a policy")
    })
})
