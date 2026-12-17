/**
 * Journeys audit 2026-11-25, A17: the upload path stores 0 for a premium it
 * could not read. The desktop table formatted that as «0,00 €», and the policy
 * page silently dropped the tile. «Not recorded» is the premium-footprint rule
 * (`hasRecordedPremium`: null, non-numeric or ≤ 0), and an unread value says it
 * could not be read and points at the source document (lib/wallet/unreadable-value.ts).
 */
import { describe, expect, it } from "vitest"
import { render } from "@testing-library/react"

import { getDocumentPolicySummary } from "@/lib/wallet/document-insights"
import { KeyDatesCard } from "@/components/wallet/policy-detail/KeyDatesCard"
import { el } from "@/lib/i18n/translations/el"

describe("A17: a premium nobody read is said so, never «0,00 €»", () => {
    const walletPolicy = (premiumAmount: unknown, acordData: unknown = {}) =>
        ({
            id: "p1",
            policyNumber: "ABC-123",
            insurerName: "Interamerican",
            insurerLogo: null,
            lineOfBusiness: "motor",
            status: "active",
            startDate: "2026-01-01",
            endDate: "2027-01-01",
            lastUpdated: "2026-01-01",
            sharedWithAgents: [],
            coverageHighlights: [],
            documents: [],
            premiumAmount,
            premiumCurrency: "EUR",
            acordData,
        }) as any

    it("the desktop table summary: 0, null and garbage are «not read»; a real figure formats", () => {
        for (const unread of [0, null, undefined, "0", "XXXX", -5]) {
            expect(getDocumentPolicySummary(walletPolicy(unread), "el", "Αυτοκίνητο").premiumDisplay, String(unread)).toBeNull()
        }
        expect(getDocumentPolicySummary(walletPolicy(320), "el", "Αυτοκίνητο").premiumDisplay).toMatch(/320,00\s€/)
        // Original extraction evidence must never restore a cleared price or denomination.
        expect(getDocumentPolicySummary(walletPolicy(0, { policy: { premium: { amount: 410 } } }), "el", "x").premiumDisplay).toBeNull()
        const edited = { ...walletPolicy(500.62, { policy: { premium: { amount: 600 }, currency: "EUR" } }), premiumCurrency: "GBP" }
        expect(getDocumentPolicySummary(edited, "en", "Motor").premiumDisplay).toBe("£500.62")
        expect(getDocumentPolicySummary({ ...edited, premiumAmount: null }, "en", "Motor").premiumDisplay).toBeNull()
        expect(getDocumentPolicySummary(walletPolicy(250, { policy: { premium: { amount: 0 } } }), "el", "x").premiumDisplay).toMatch(/250,00/)
    })

    it("the policy page's dates card states it and links the document", () => {
        const copy = {
            keyDatesTitle: "t", startedOn: "s", expiresOn: "e", expiredOn: "x", renewalDateLabel: "r", renewalStatusLabel: "rs",
            periodProgress: "p", autoRenewalNote: "a", renewalHistory: "h", noRenewalHistory: "nh", expiresIn: "ei", days: "d",
            requestQuote: "q", requestingQuote: "qq", annualPremium: el.wallet.annualPremium,
            reminders: { title: "t", periodEnding: "p", daysBeforeExpiry: "d", statuses: {} },
        }
        const base = {
            startDate: "2026-01-01", endDate: "2027-01-01", renewalDate: null, daysLeft: 100, statusLabel: "s",
            statusColor: { bg: "", text: "", border: "" }, hasAutoRenewal: false, renewalHistory: [], renewals: [], locale: "el-GR",
            suppressStatusAndCountdown: true, copy,
            premiumUnread: { label: el.wallet.premiumNotRead, documentCta: "Άνοιγμα εγγράφου", documentHref: "/api/doc/1" },
        }
        const unread = render(<KeyDatesCard {...base} premiumAmount={undefined} />).container
        expect(unread.textContent).toContain("Δεν διαβάστηκε το ασφάλιστρο")
        expect(unread.textContent).not.toMatch(/0,00/)
        expect(unread.querySelector('a[href="/api/doc/1"]')).not.toBeNull()

        const read = render(<KeyDatesCard {...base} premiumAmount={320} premiumCurrency="EUR" />).container
        expect(read.textContent).not.toContain("Δεν διαβάστηκε το ασφάλιστρο")
        expect(read.querySelector('[data-fact="policy.premiumAmount"]')).not.toBeNull()
    })
})
