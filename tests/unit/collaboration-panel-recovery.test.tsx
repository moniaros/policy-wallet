import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, waitFor } from "@testing-library/react"
import { getTranslations } from "@/lib/i18n"
import { CollaborationPanel } from "@/components/wallet/CollaborationPanel"

const actions = vi.hoisted(() => ({ sharePolicy: vi.fn(), revokeShare: vi.fn() }))
vi.mock("@/app/(protected)/wallet/actions", () => actions)
vi.mock("@/lib/journey/funnel", () => ({ trackJourneyEvent: vi.fn() }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock("@/contexts/LanguageContext", () => ({
    useLanguage: () => ({ language: "en", t: getTranslations("en") }),
}))

const t = getTranslations("en").wallet
const props = { policyId: "p1", policyNumber: "PN-123", isOwner: true, initialShares: [] }
const share = { id: "g1", email: "advisor@example.test", name: null, image: null, grantedAt: null, permissions: "view" as const }

describe("owner access management", () => {
    it("keeps the recipient and choice after a rejected request, then resets to view on cancel", async () => {
        actions.sharePolicy.mockRejectedValueOnce(new Error("offline"))
        const ui = render(<CollaborationPanel {...props} shareRequest={1} />)
        const email = ui.getByLabelText(t.collaboration.collaboratorEmail) as HTMLInputElement
        fireEvent.change(email, { target: { value: share.email } })
        const edit = ui.getByText(t.collaboration.canEdit).closest("button")!
        fireEvent.click(edit)
        fireEvent.submit(email.closest("form")!)
        expect((await ui.findByRole("alert")).textContent).toBe(t.errors.shareFailed)
        expect(email.value).toBe(share.email)
        expect(email.disabled).toBe(false)
        expect(edit.getAttribute("aria-pressed")).toBe("true")
        fireEvent.click(ui.getByText(t.collaboration.cancel))
        fireEvent.click(ui.getByRole("button", { name: t.collaboration.invite }))
        expect(ui.getByText(t.collaboration.viewOnly).closest("button")?.getAttribute("aria-pressed")).toBe("true")
    })

    it("keeps revocation available after a downgrade without permitting a fresh invitation", async () => {
        actions.revokeShare.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ success: true })
        const ui = render(<CollaborationPanel {...props} canInvite={false} shareRequest={1} initialShares={[share]} />)
        expect(ui.queryByLabelText(t.collaboration.collaboratorEmail)).toBeNull()
        const revokeLabel = t.revoke + " · " + share.email
        fireEvent.click(ui.getByLabelText(revokeLabel))
        const confirm = await ui.findByText(t.revoke)
        expect(ui.getByRole("dialog").textContent).toContain(share.email)
        fireEvent.click(confirm)
        await waitFor(() => expect(confirm.hasAttribute("disabled")).toBe(false))
        expect(ui.getByLabelText(revokeLabel)).toBeTruthy()
        fireEvent.click(confirm)
        await waitFor(() => expect(ui.queryByLabelText(revokeLabel)).toBeNull())
        expect(actions.revokeShare).toHaveBeenLastCalledWith(share.id)
    })
})
