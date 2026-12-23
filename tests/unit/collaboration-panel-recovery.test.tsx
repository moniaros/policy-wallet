import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, waitFor } from "@testing-library/react"
import { getTranslations } from "@/lib/i18n"
import { CollaborationPanel } from "@/components/wallet/CollaborationPanel"

const actions = vi.hoisted(() => ({ sharePolicy: vi.fn(), revokeShare: vi.fn(), cancelShareInvite: vi.fn() }))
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

    // «Not shared yet» stood over a link that still worked, and nothing could take it back.
    it("lists an unanswered invitation instead of saying nothing is shared, and cancels it", async () => {
        actions.cancelShareInvite.mockResolvedValueOnce({ success: true })
        const pending = { id: "inv-1", email: "typo@example.test", permissions: "edit" as const, expiresAt: "2026-12-29T10:00:00.000Z" }
        const ui = render(<CollaborationPanel {...props} pendingShares={[pending]} />)
        expect(ui.queryByText(t.collaboration.notSharedYet)).toBeNull()
        expect(ui.getByText(pending.email).closest("li")!.textContent).toMatch(/No access yet.*29/)
        fireEvent.click(ui.getByLabelText(t.cancelInvitation + " · " + pending.email))
        const dialog = ui.getByRole("dialog")
        expect(dialog.textContent).toContain(pending.email)
        expect(dialog.textContent).toContain(t.cancelInvitationNote)
        fireEvent.click(ui.getByText(t.cancelInvitation, { selector: "button" }))
        await waitFor(() => expect(actions.cancelShareInvite).toHaveBeenCalledWith("inv-1"))
        expect(actions.revokeShare).not.toHaveBeenCalledWith("inv-1")
    })

    it("says who the invitation was sent to, and claims no email when none was delivered", async () => {
        const send = async (emailDelivered: boolean) => {
            actions.sharePolicy.mockResolvedValueOnce({ success: true, emailDelivered, link: "https://x.test/invite/tok" })
            const ui = render(<CollaborationPanel {...props} shareRequest={1} />)
            const email = ui.getByLabelText(t.collaboration.collaboratorEmail)
            fireEvent.change(email, { target: { value: share.email } })
            fireEvent.submit(email.closest("form")!)
            await ui.findByDisplayValue("https://x.test/invite/tok")
            const text = ui.container.textContent
            ui.unmount()
            return text
        }
        const sentTo = t.invitationSentTo.replace("{email}", share.email)
        expect(await send(true)).toContain(sentTo)
        expect(await send(false)).not.toContain(sentTo)
    })
})
