// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { getTranslations } from "@/lib/i18n"
import { NotificationsClient } from "@/components/notifications/NotificationsClient"

const api = vi.hoisted(() => ({
    markNotificationRead: vi.fn(),
    markAllNotificationsRead: vi.fn(),
}))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock("@/app/(protected)/notifications/actions", () => api)
vi.mock("sonner", () => ({ toast }))
vi.mock("@/contexts/LanguageContext", () => ({
    useLanguage: () => ({ t: getTranslations("en"), language: "en" }),
}))

const t = getTranslations("en").notifications
const history = ["one", "two"].map(event_id => ({
    event_id, unread: true, event_type: "policy_expiring", subject: event_id,
    message: "Renewal", created_at: "2026-01-01T10:00:00Z",
}))
const unread = () => screen.getAllByRole("button", { name: t.markRead })
beforeEach(() => vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
}))
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals() })

it("keeps a refused reminder unread and offers feedback", async () => {
    api.markNotificationRead.mockResolvedValueOnce({ error: "Unauthorized" })
    render(<NotificationsClient initialData={{ history }} />)
    fireEvent.click(unread()[0])
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(t.markReadFailed))
    expect(unread()).toHaveLength(2)
})

it.each(["refused", "offline"])("preserves confirmed reads when bulk update is %s", async mode => {
    api.markNotificationRead.mockResolvedValueOnce({ success: true })
    if (mode === "offline") api.markAllNotificationsRead.mockRejectedValueOnce(new Error())
    else api.markAllNotificationsRead.mockResolvedValueOnce({ error: "Unauthorized" })
    render(<NotificationsClient initialData={{ history }} initialDeliveries />)
    fireEvent.click(unread()[0])
    await waitFor(() => expect(unread()).toHaveLength(1))
    fireEvent.click(screen.getByRole("button", { name: t.markAllRead }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(t.markAllReadFailed))
    expect(toast.success).not.toHaveBeenCalled()
    expect(unread()).toHaveLength(1)
})

it("names a prevention link by its destination and records the inbox read", async () => {
    api.markNotificationRead.mockResolvedValueOnce({ success: true })
    const event = { ...history[0], event_type: "benefit_reminder", action_href: "/wellness#benefit" }
    render(<NotificationsClient initialData={{ history: [event] }} />)
    const link = screen.getByRole("link", { name: getTranslations("en").prevention.title })
    expect(link).toHaveAttribute("href", "/wellness#benefit")
    link.addEventListener("click", e => e.preventDefault())
    fireEvent.click(link)
    await waitFor(() => expect(api.markNotificationRead).toHaveBeenCalledWith("one"))
})
