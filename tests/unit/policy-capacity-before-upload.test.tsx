/**
 * The plan's room is stated BEFORE a file is chosen, and a full plan is
 * refused before the file is read — journeys audit 2026-11-25, B4.
 *
 * On /wallet/add a free user at 3 of 3 picked a file, perhaps consented to AI
 * processing, submitted, and only then met POLICY_LIMIT_REACHED. In onboarding
 * `uploadOnboardingPolicy` returned the limit message with no code and
 * UploadScreen replaced it with the generic «upload failed». Now:
 *   - both uploaders take the room from the server (`canUserAddPolicy`, the
 *     call the actions refuse on) and say it before the dropzone; at the limit
 *     the dropzone is withheld;
 *   - the onboarding action asks the limit before it touches the file and
 *     answers with a code the screen renders.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { getTranslations } from "@/lib/i18n"

const uploadOnboardingPolicy = vi.hoisted(() => vi.fn(async (..._a: unknown[]): Promise<any> => ({ success: true, policyId: "pol_1" })))
vi.mock("@/app/onboarding/actions", () => ({
    uploadOnboardingPolicy: (...a: unknown[]) => uploadOnboardingPolicy(...a),
    triggerOnboardingAnalysis: vi.fn(async () => ({ success: true, status: "queued" as const })),
}))
vi.mock("@/components/ui/AiConsentModal", () => ({ AiConsentModal: () => null }))
vi.mock("@/contexts/LanguageContext", async () => {
    const { el } = await import("@/lib/i18n/translations/el")
    return { useLanguage: () => ({ t: el, language: "el", setLanguage: () => undefined }) }
})

import { PolicyCapacityNotice } from "@/components/wallet/PolicyCapacityNotice"
import { UploadScreen } from "@/components/onboarding/protection-profile/UploadScreen"
import { capacityState, toPolicyCapacity } from "@/lib/wallet/policy-capacity"

const labels = getTranslations("el").onboarding.protectionProfile.upload
const screenWith = (policyCapacity: any) =>
    render(
        <UploadScreen
            labels={labels}
            startingFrom={[]}
            hasAiConsent={true}
            deepAnalysisAvailable={true}
            policyCapacity={policyCapacity}
            onUploaded={vi.fn()}
            onLater={vi.fn()}
            busy={false}
        />
    )

describe("the room, from the server's own count", () => {
    it("reads canUserAddPolicy's answer: unlimited, room and full", () => {
        expect(capacityState(toPolicyCapacity({ allowed: true }))).toEqual({ kind: "unlimited" })
        expect(capacityState(toPolicyCapacity({ allowed: true, current: 1, limit: 3 }))).toEqual({ kind: "room", used: 1, limit: 3, remaining: 2 })
        expect(capacityState(toPolicyCapacity({ allowed: false, current: 3, limit: 3 }))).toEqual({ kind: "full", used: 3, limit: 3 })
        // Over the limit (a downgrade) is full, not negative room.
        expect(capacityState({ used: 12, limit: 10 })?.kind).toBe("full")
        expect(capacityState(null)).toBeNull()
    })
})

describe("onboarding says it before the file (B4)", () => {
    beforeEach(() => uploadOnboardingPolicy.mockClear())

    it("at 3 of 3 the dropzone is withheld and the screen says the plan is full", () => {
        const { container } = screenWith({ used: 3, limit: 3 })
        expect(container.querySelector("#protection-upload-file")).toBeNull()
        expect(container.querySelector('[data-policy-capacity="full"]')).not.toBeNull()
        expect(container.textContent).toMatch(/Το πλάνο σας είναι γεμάτο: 3 από 3 ασφαλιστήρια/)
    })

    it("keeps existing policies accessible without suggesting one deletion resolves an overage", () => {
        const { container } = screenWith({ used: 3, limit: 1 })
        const copy = getTranslations("el").wallet.addPolicyForm.capacity
        expect(container.textContent).toContain(copy.overTitle.replace("{used}", "3").replace("{limit}", "1"))
        expect(container.textContent).toContain(copy.overBody)
        expect(container.textContent).not.toContain(copy.fullBody)
        expect(container.querySelector("#protection-upload-file")).toBeNull()
        expect(container.querySelector('a[href="/wallet"]')).not.toBeNull()
    })

    it("with room it states the remainder and keeps the dropzone", () => {
        const { container } = screenWith({ used: 1, limit: 3 })
        expect(container.querySelector("#protection-upload-file")).not.toBeNull()
        expect(container.textContent).toMatch(/Χωρούν ακόμη 2 ασφαλιστήρια στο πλάνο σας \(1 από 3\)/)
    })

    it("a refusal from the action reads as «full», never as the generic upload failure", async () => {
        uploadOnboardingPolicy.mockResolvedValueOnce({ success: false, code: "POLICY_LIMIT_REACHED", capacity: { used: 3, limit: 3 }, error: "…" })
        const { container } = screenWith({ used: 2, limit: 3 })
        const input = container.querySelector("#protection-upload-file") as HTMLInputElement
        fireEvent.change(input, { target: { files: [new File(["%PDF"], "policy.pdf", { type: "application/pdf" })] } })
        fireEvent.click(screen.getByRole("button", { name: labels.cta }))
        await waitFor(() => expect(container.querySelector('[data-policy-capacity="full"]')).not.toBeNull())
        expect(container.textContent).not.toContain(labels.uploadFailed)
        expect(container.querySelector("#protection-upload-file")).toBeNull()
    })
})

describe("the onboarding action refuses before it reads the file (B4)", () => {
    it("asks the limit first and answers with a code", async () => {
        vi.resetModules()
        vi.doUnmock("@/app/onboarding/actions")
        vi.doMock("@/lib/auth-helpers", () => ({
            getAuthenticatedUser: vi.fn(async () => ({ dbUser: { id: "u1", preferredLanguage: "el" } })),
            // B11: the upload action answers an ended session instead of redirecting.
            getAuthenticatedUserOrNull: vi.fn(async () => ({ dbUser: { id: "u1", preferredLanguage: "el" } })),
        }))
        vi.doMock("@/lib/db", () => ({ db: {} }))
        vi.doMock("@/lib/services/policy.service", () => ({ PolicyService: vi.fn() }))
        vi.doMock("@/lib/ingestion/ingest-policy-document", () => ({ DocumentGateError: class extends Error {} }))
        vi.doMock("next/cache", () => ({ revalidatePath: vi.fn() }))
        vi.doMock("@/lib/subscription-limits", () => ({
            canUserAddPolicy: vi.fn(async () => ({ allowed: false, reason: "policy_limit_reached", current: 3, limit: 3 })),
            getUpgradeMessage: vi.fn(() => "Φτάσατε το όριο."),
        }))
        const actions = await import("@/app/onboarding/actions")
        const formData = new FormData()
        formData.append("file", new File(["%PDF"], "p.pdf", { type: "application/pdf" }))
        const get = vi.spyOn(formData, "get")
        const result = await actions.uploadOnboardingPolicy(formData)
        expect(result).toMatchObject({ success: false, code: "POLICY_LIMIT_REACHED", capacity: { used: 3, limit: 3 } })
        expect(get).not.toHaveBeenCalled()
    })

    it("/wallet/add's action asks the limit before it reads the file too", async () => {
        const { readFileSync } = await import("node:fs")
        const src = readFileSync("app/(protected)/wallet/actions.ts", "utf-8")
        const body = src.slice(src.indexOf("export async function createPolicy"), src.indexOf("export async function getPolicyAnalysisStatus"))
        expect(body.indexOf("canUserAddPolicy(")).toBeGreaterThan(-1)
        expect(body.indexOf("canUserAddPolicy(")).toBeLessThan(body.indexOf('formData.get("file")'))
    })

    it("/wallet/add hands the server's room to the uploader", async () => {
        const { readFileSync } = await import("node:fs")
        const page = readFileSync("app/(protected)/wallet/add/page.tsx", "utf-8")
        expect(page).toMatch(/canUserAddPolicy\(dbUser\.id\)/)
        expect(page).toMatch(/policyCapacity=\{toPolicyCapacity\(capacity\)\}/)
        const client = readFileSync("components/wallet/AddPolicyClient.tsx", "utf-8")
        expect(client).toMatch(/<PolicyCapacityNotice/)
        expect(client).toMatch(/!planFull && \(/)
    })
})

it("takes a full wallet to the plan comparison without asking for a file or deletion", () => {
    const { container } = render(<PolicyCapacityNotice compact capacity={{ used: 1, limit: 1 }} />)
    const copy = getTranslations("el").wallet.addPolicyForm.capacity
    expect(container).toHaveTextContent(copy.fullSingle)
    expect(container).not.toHaveTextContent(copy.fullBody)
    expect(container.querySelector("a")).toHaveAttribute("href", "/upgrade?reason=policy_limit&return=%2Fwallet%2Fadd")
})
