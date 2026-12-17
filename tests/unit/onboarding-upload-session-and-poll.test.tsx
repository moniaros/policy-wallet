import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { getTranslations } from "@/lib/i18n"

/**
 * The onboarding uploader, journeys audit 2026-11-25:
 *
 * B13 — the action ENQUEUES the deep reading and hands back the run; the
 * screen keeps saying «Το διαβάζουμε…» while it polls on the shared schedule,
 * settles on the run's real outcome, and after the spec's five minutes says
 * the reading will finish later (never «ready»).
 *
 * B11 — an ended session is said as that: «Η σύνδεση έληξε — συνδεθείτε
 * ξανά», a sign-in link that comes back to /onboarding, and the chosen file
 * still chosen. Never the generic «failed», never a redirect that drops it.
 */

const probe = vi.hoisted(() => vi.fn())
vi.mock("@/app/(protected)/wallet/actions", () => ({ getPolicyAnalysisStatus: probe }))
const uploadOnboardingPolicy = vi.fn()
const triggerOnboardingAnalysis = vi.fn()
const getOnboardingAnalysisStatus = vi.fn()
vi.mock("@/app/onboarding/actions", () => ({
    uploadOnboardingPolicy: (...a: unknown[]) => uploadOnboardingPolicy(...a),
    triggerOnboardingAnalysis: (...a: unknown[]) => triggerOnboardingAnalysis(...a),
    getOnboardingAnalysisStatus: (...a: unknown[]) => getOnboardingAnalysisStatus(...a),
}))
vi.mock("@/components/ui/AiConsentModal", () => ({ AiConsentModal: () => null }))
vi.mock("@/contexts/LanguageContext", async () => {
    const { el } = await import("@/lib/i18n/translations/el")
    return { useLanguage: () => ({ t: el, language: "el", setLanguage: () => undefined }) }
})

import { ONBOARDING_SIGN_IN_HREF, UploadScreen } from "@/components/onboarding/protection-profile/UploadScreen"

const labels = getTranslations("el").onboarding.protectionProfile.upload

function renderScreen(onPhase = vi.fn(), initialExtraction?: "available" | "used") {
    const onUploaded = vi.fn()
    const utils = render(
        <UploadScreen initialExtraction={initialExtraction} labels={labels} startingFrom={[]} hasAiConsent={true} deepAnalysisAvailable={true} onUploaded={onUploaded} onLater={vi.fn()} onPhase={onPhase} busy={false} />
    )
    const choose = (name = "policy.pdf") =>
        fireEvent.change(utils.container.querySelector("#protection-upload-file") as HTMLInputElement, {
            target: { files: [new File(["%PDF-1.4"], name, { type: "application/pdf" })] },
        })
    return { ...utils, onUploaded, choose }
}

beforeEach(() => {
    vi.clearAllMocks()
    uploadOnboardingPolicy.mockResolvedValue({ success: true, policyId: "pol_1" })
    triggerOnboardingAnalysis.mockResolvedValue({ success: true, status: "running", runId: "run_1" })
    getOnboardingAnalysisStatus.mockResolvedValue({ success: true, status: "running", runId: "run_1" })
})

afterEach(() => {
    vi.useRealTimers()
})

describe("B13: the screen polls the enqueued reading", () => {
    it("keeps «Το διαβάζουμε…» while the run is in flight, then settles on the real outcome", async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true })
        const { choose, onUploaded } = renderScreen()
        choose()
        fireEvent.click(screen.getByRole("button", { name: labels.cta }))
        await waitFor(() => expect(triggerOnboardingAnalysis).toHaveBeenCalledWith("pol_1"))
        expect(screen.getByRole("status")).toHaveTextContent(labels.status.reading)

        // First tick of the shared schedule (2s): still running.
        await act(async () => { await vi.advanceTimersByTimeAsync(2_100) })
        expect(getOnboardingAnalysisStatus).toHaveBeenCalledWith("pol_1", "run_1")
        expect(screen.getByRole("status")).toHaveTextContent(labels.status.reading)

        // The run completes: the screen says so, and only now.
        getOnboardingAnalysisStatus.mockResolvedValue({ success: true, status: "completed", gapCount: 1 })
        await act(async () => { await vi.advanceTimersByTimeAsync(2_100) })
        await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(labels.status.completed))
        fireEvent.click(screen.getByRole("button", { name: labels.seePicture }))
        expect(onUploaded).toHaveBeenCalledWith("pol_1", "completed")
        // One upload, one start: the poll never re-triggers the reading.
        expect(uploadOnboardingPolicy).toHaveBeenCalledTimes(1)
        expect(triggerOnboardingAnalysis).toHaveBeenCalledTimes(1)
    })

    it("a keep-and-inform stop from the poll is worded from its code, not the generic failure", async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true })
        const { choose } = renderScreen()
        choose()
        getOnboardingAnalysisStatus.mockResolvedValue({ success: false, status: "failed", error: "TOKEN_LIMIT_BLOCKED" })
        fireEvent.click(screen.getByRole("button", { name: labels.cta }))
        await waitFor(() => expect(triggerOnboardingAnalysis).toHaveBeenCalled())
        await act(async () => { await vi.advanceTimersByTimeAsync(2_100) })
        await waitFor(() => expect(screen.getByRole("status").textContent).not.toBe(labels.status.reading))
        expect(screen.getByRole("status").textContent).not.toBe(labels.status.failed)
        expect(screen.getByRole("status").textContent).not.toMatch(/έτοιμ|διαβάσαμε/i)
    })

    it("after five minutes it stops asking and says the reading will finish later — never «ready»", async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true })
        const { choose } = renderScreen()
        choose()
        fireEvent.click(screen.getByRole("button", { name: labels.cta }))
        await waitFor(() => expect(triggerOnboardingAnalysis).toHaveBeenCalled())
        await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60 * 1000 + 15_000) })
        await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(labels.status.queued))
        const calls = getOnboardingAnalysisStatus.mock.calls.length
        await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
        expect(getOnboardingAnalysisStatus.mock.calls.length).toBe(calls)
    })
})

describe("B11: an ended session mid-upload", () => {
    it("on the upload: says «Η σύνδεση έληξε — συνδεθείτε ξανά», links to sign-in and back, keeps the file", async () => {
        uploadOnboardingPolicy.mockResolvedValueOnce({ success: false, error: "UNAUTHORIZED" })
        const onPhase = vi.fn()
        const { choose, container } = renderScreen(onPhase)
        choose("my-motor-policy.pdf")
        fireEvent.click(screen.getByRole("button", { name: labels.cta }))

        const alert = await screen.findByRole("alert")
        expect(labels.sessionExpired).toBe("Η σύνδεση έληξε — συνδεθείτε ξανά")
        expect(alert).toHaveTextContent(labels.sessionExpired)
        expect(alert.textContent).not.toContain(labels.uploadFailed)
        const link = screen.getByRole("link", { name: labels.signIn })
        expect(link.getAttribute("href")).toBe(ONBOARDING_SIGN_IN_HREF)
        expect(ONBOARDING_SIGN_IN_HREF).toBe("/auth/signin?callbackUrl=%2Fonboarding")

        // The chosen file is still chosen, and the CTA still works with it.
        expect(container.textContent).toContain("my-motor-policy.pdf")
        expect(screen.getByRole("button", { name: labels.cta })).not.toBeDisabled()
        expect(onPhase).toHaveBeenCalledWith("signed_out", undefined)
        expect(triggerOnboardingAnalysis).not.toHaveBeenCalled()

        // Signed in again (another tab, a refreshed cookie): the same file goes up.
        fireEvent.click(screen.getByRole("button", { name: labels.cta }))
        await waitFor(() => expect(uploadOnboardingPolicy).toHaveBeenCalledTimes(2))
    })

    it("on the reading: the same message, and a retry re-reads the stored row instead of uploading twice", async () => {
        triggerOnboardingAnalysis.mockResolvedValueOnce({ success: false, status: "failed", error: "UNAUTHORIZED" })
        const { choose } = renderScreen()
        choose()
        fireEvent.click(screen.getByRole("button", { name: labels.cta }))
        expect(await screen.findByRole("alert")).toHaveTextContent(labels.sessionExpired)
        fireEvent.click(screen.getByRole("button", { name: labels.cta }))
        await waitFor(() => expect(triggerOnboardingAnalysis).toHaveBeenCalledTimes(2))
        expect(uploadOnboardingPolicy).toHaveBeenCalledTimes(1)
    })

    it("from the poll: the watch stops and the screen says the session ended", async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true })
        getOnboardingAnalysisStatus.mockResolvedValue({ success: false, status: "failed", error: "UNAUTHORIZED" })
        const { choose } = renderScreen()
        choose()
        fireEvent.click(screen.getByRole("button", { name: labels.cta }))
        await waitFor(() => expect(triggerOnboardingAnalysis).toHaveBeenCalled())
        await act(async () => { await vi.advanceTimersByTimeAsync(2_100) })
        expect(await screen.findByRole("alert")).toHaveTextContent(labels.sessionExpired)
        const calls = getOnboardingAnalysisStatus.mock.calls.length
        await act(async () => { await vi.advanceTimersByTimeAsync(30_000) })
        expect(getOnboardingAnalysisStatus.mock.calls.length).toBe(calls)
    })

    it("both languages carry the line and the link label", () => {
        for (const lang of ["el", "en"] as const) {
            const l = getTranslations(lang).onboarding.protectionProfile.upload
            expect(l.sessionExpired.length).toBeGreaterThan(10)
            expect(l.signIn.length).toBeGreaterThan(2)
        }
        expect(getTranslations("en").onboarding.protectionProfile.upload.sessionExpired).not.toMatch(/[α-ω]/i)
    })
})

describe("first policy recovery", () => {
    it("a replacement selected after a failed reading uploads the new file", async () => {
        triggerOnboardingAnalysis.mockResolvedValueOnce({ status: "failed" })
        const { choose } = renderScreen()
        choose()
        fireEvent.click(screen.getByRole("button", { name: labels.cta }))
        await screen.findByText(labels.status.failed)
        uploadOnboardingPolicy.mockResolvedValueOnce({ success: true, policyId: "replacement" })
        choose("new.pdf")
        fireEvent.click(screen.getByRole("button", { name: labels.cta }))
        await waitFor(() => expect(triggerOnboardingAnalysis).toHaveBeenLastCalledWith("replacement"))
        expect(uploadOnboardingPolicy.mock.calls[1][0].get("file").name).toBe("new.pdf")
    })

    it("a lost response never claims a queued reading", async () => {
        triggerOnboardingAnalysis.mockRejectedValueOnce(new Error())
        const { choose } = renderScreen()
        choose()
        fireEvent.click(screen.getByRole("button", { name: labels.cta }))
        await screen.findByText(getTranslations("el").wallet.review.checkFailed)
        expect(screen.queryByText(labels.status.queued)).toBeNull()
    })

    it.each([true, false])("directs a spent attempt to the correct form (saved %s)", async saved => {
        const { choose, container } = renderScreen(vi.fn(), "available")
        triggerOnboardingAnalysis.mockResolvedValueOnce({ status: "failed" })
        probe.mockResolvedValueOnce(saved ? { status: "action_needed", initialClaimed: true } : { error: "Not found", initialClaimed: true })
        choose()
        fireEvent.click(screen.getByRole("button", { name: labels.cta }))
        const href = saved ? "/wallet/pol_1/edit" : "/wallet/add?method=manual"
        await waitFor(() => expect(container.querySelector(`a[href="${href}"]`)).toBeTruthy())
        expect(container.querySelector("#protection-upload-file")).toBeNull()
    })
})
