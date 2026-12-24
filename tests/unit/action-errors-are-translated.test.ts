import { execFileSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

/**
 * A server action fails with a CODE and an API route with an object. Rendering
 * either shows «SCAN_FAILED» or breaks the page; the sentence comes from
 * describeActionError / mapWalletErrorToMessage. Found in the browser on
 * 2026-12-22, on the advisor's upload.
 */

/** Screens whose action already answers in the reader's language, and how often each prints it. */
const ANSWERS_IN_SENTENCES: Record<string, [times: number, why: string]> = {
    "app/auth/claim/ClaimAccountClient.tsx": [1, "claimAccountFromSession returns copy"],
    "app/auth/forgot-password/page.tsx": [1, "requestPasswordReset returns copy"],
    "app/auth/reset-password/page.tsx": [1, "the reset action returns copy"],
    "app/auth/signin/page.tsx": [1, "resendVerificationEmail returns copy"],
    "app/auth/signup/SignupForm.tsx": [1, "registerUser returns copy per field"],
    "app/auth/signup/confirmation/page.tsx": [1, "resendVerificationEmail returns copy"],
    "app/auth/verify-email/page.tsx": [2, "verifyEmail, confirmEmailChange and resendVerificationEmail return copy"],
    "app/(protected)/dashboard/DashboardClient.tsx": [1, "resendVerificationEmail returns copy"],
    "components/auth/SocialAuthRow.tsx": [1, "startSocialAuth returns copy"],
    "app/(protected)/agent/pricing/AgentPricingClient.tsx": [1, "upgradeSubscription returns copy"],
    "app/(protected)/upgrade/UpgradeClient.tsx": [1, "upgradeSubscription returns copy"],
    "components/settings/sections/PlanSection.tsx": [1, "upgradeSubscription returns copy"],
    "components/settings/sections/RenewalControl.tsx": [1, "cancelSubscription and resumeSubscription return copy"],
}

/** `x.error` used as text: passed to a message call, or as the first choice before a fallback. */
export function renderedErrors(source: string): string[] {
    return source.split("\n").map((line) => line.trim()).filter((line) => {
        if (line.startsWith("//") || line.startsWith("*")) return false
        const rest = line
            .replace(/\btoast\.error\(/g, "toast(")
            // Translators, and lookups in a table of sentences.
            .replace(/\b(describeActionError|mapWalletErrorToMessage|scanErrorCopy|errorText|bulkImportErrorMessage)\((?:[^()]|\([^()]*\))*\)/g, "")
            .replace(/\[(String\()?\w+\??\.error\)?\]/g, "")
            .replace(/\.error\b\s*([!=]==?|\?\?\s*null)/g, "")
        return /\b(toast(\.\w+)?|set\w*(Error|Message|Notice))\(.*\w\??\.error\b/.test(rest) || /\w\??\.error\s*(\|\||\?\?)\s*\S/.test(rest)
    })
}

const screens = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "app", "components"], { encoding: "utf8" })
    .split("\n")
    // The admin console is English-only and shows its operators the reason.
    .filter((file) => file.endsWith(".tsx") && !file.includes("/admin/") && existsSync(file))

describe("an action's error is translated before anyone reads it", () => {
    it("catches every shape in the probe", () => {
        const probe = readFileSync("tests/fixtures/guard-probes/action-error-rendered.tsx.txt", "utf8")
        expect(renderedErrors(probe)).toHaveLength(6)
    })

    it("holds on every screen outside the admin console", () => {
        expect(screens.length).toBeGreaterThan(200)
        const found = screens
            .filter((file) => !ANSWERS_IN_SENTENCES[file])
            .flatMap((file) => renderedErrors(readFileSync(file, "utf8")).map((line) => `${file}: ${line}`))
        expect(found).toEqual([])
    })

    it("exempts each screen for exactly what it prints today", () => {
        for (const [file, [times]] of Object.entries(ANSWERS_IN_SENTENCES)) {
            expect(renderedErrors(readFileSync(file, "utf8")), file).toHaveLength(times)
        }
    })
})
