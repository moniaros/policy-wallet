import { resolvePolicyLifecycle } from '@/lib/policy-status'
import { policyRowIdentity } from "./policy-identity"
import type { Policy } from "@/components/wallet/types"
import { displayInsurerName, displayPolicyNumber } from "@/lib/wallet/policy-identity"
import { resolveLocale } from "@/lib/i18n/format"
import { hasRecordedPremium } from "@/lib/wallet/premium-footprint"

type Lang = "el" | "en"

export type DocumentStatus = {
    label: string
    tone: "critical" | "warning" | "active" | "inactive" | "info"
    message: string
    daysUntilExpiry: number | null
}

export type DocumentPolicySummary = {
    assetTitle: string
    assetSubtitle: string
    /** Row title: "{Τύπος} • {Ασφαλιστής}" — the insurer appears exactly once. */
    insurerLine: string
    policyNumber: string
    coverageTypeLabel: string
    /**
     * The formatted premium, or null when none was READ (A17): the upload path
     * stores 0 for an unread premium, and `?? 0` printed it as «0,00 €». The
     * cell renders `wallet.premiumNotRead` for null — the premium-footprint
     * rule (`hasRecordedPremium`: null, non-numeric or ≤ 0 is "not recorded").
     */
    premiumDisplay: string | null
    /** null when no trustworthy end date exists — hide, don't render "-". */
    expiryDisplay: string | null
    status: DocumentStatus
    verificationLabel: string
    verificationTone: "warning" | "active" | "inactive"
    exclusions: string[]
    coverageItems: Array<{ label: string; limit?: string }>
}

function toNumber(value: unknown): number | null {
    const n = Number(value)
    return Number.isFinite(n) ? n : null
}

function compactText(value: unknown): string {
    return String(value || "").trim()
}

export function getDocumentPolicySummary(
    policy: Policy,
    language: Lang,
    policyTypeLabel: string
): DocumentPolicySummary {
    const locale = resolveLocale(language)
    const vehicle = (policy.acordData as any)?.vehicle
    const property = (policy.acordData as any)?.property
    const extraction = (policy.acordData as any)?.extraction

    // Last resort is the insurer, which does not exist yet on a policy whose
    // extraction has not landed — fall through to the branch label rather than
    // titling the row "__PENDING_EXTRACTION__".
    const insuredTitle =
        policy.insuredItem?.title ||
        `${compactText(vehicle?.make)} ${compactText(vehicle?.model)}`.trim() ||
        compactText(property?.address) ||
        displayInsurerName(policy.insurerName, policyTypeLabel)

    // The identifier comes from the primitive, not from a raw read. This
    // fell back to `vehicle?.plateNumber` directly, so an extractor mask
    // («XXXX») or a sentinel rendered here as though it were the plate — and
    // only motor got a subtitle at all. `policyRowIdentity` rejects both and
    // answers for every line.
    const insuredSubtitle =
        policy.insuredItem?.subtitle ||
        policyRowIdentity(policy as any).value ||
        (language === "el" ? "Ασφαλιστήριο" : "Policy")

    const coverageTypeRaw = compactText(policyTypeLabel)

    // Recorded = a positive number, from the envelope first, then the column.
    // Zero is what the upload path stores when nothing was read, so it is
    // "not read", never a premium of 0,00 €.
    const envelopePremium = toNumber((policy.acordData as any)?.policy?.premium?.amount)
    const premiumAmount =
        envelopePremium !== null && envelopePremium > 0
            ? envelopePremium
            : hasRecordedPremium(policy)
                ? Number(policy.premiumAmount)
                : null
    const premiumCurrency = compactText((policy.acordData as any)?.policy?.currency) || policy.premiumCurrency || "EUR"
    const premiumDisplay =
        premiumAmount === null
            ? null
            : new Intl.NumberFormat(locale, {
                  style: "currency",
                  currency: premiumCurrency,
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
              }).format(premiumAmount)

    // ONE call resolves the real end date (latest renewal-history end →
    // extracted envelope → column; an envelope value that exists but cannot be
    // parsed means unknown, never the upload-day placeholder) and the Athens
    // countdown. This block was a third clock that skipped renewal history
    // (PW-BRIDGE-01 C-01b, closed here).
    const lifecycle = resolvePolicyLifecycle(policy)
    const endDate = lifecycle.endDate
    const daysUntilExpiry = lifecycle.daysUntilExpiry
    const expiryDisplay = endDate ? endDate.toLocaleDateString(locale, { timeZone: "UTC" }) : null

    const status: DocumentStatus = (() => {
        const s = String(policy.status || "").toLowerCase()
        if (s === "analyzing") {
            return {
                label: language === "el" ? "ΑΝΑΛΥΣΗ" : "ANALYZING",
                tone: "info",
                message: language === "el" ? "Η ανάλυση AI είναι σε εξέλιξη." : "AI analysis is in progress.",
                daysUntilExpiry,
            }
        }
        if (s === "cancelled") {
            return {
                label: language === "el" ? "ΑΚΥΡΟ" : "CANCELLED",
                tone: "inactive",
                message: language === "el" ? "Το ασφαλιστήριο έχει ακυρωθεί." : "This policy is cancelled.",
                daysUntilExpiry,
            }
        }
        if (daysUntilExpiry !== null && daysUntilExpiry < 0) {
            // A fact of the calendar, not an alarm — amber, never green.
            return {
                label: language === "el" ? "ΛΗΓΜΕΝΟ" : "EXPIRED",
                tone: "warning",
                message:
                    language === "el"
                        ? `Έληξε στις ${expiryDisplay}.`
                        : `Expired on ${expiryDisplay}.`,
                daysUntilExpiry,
            }
        }
        if (daysUntilExpiry !== null && daysUntilExpiry <= 30) {
            return {
                label: language === "el" ? "ΧΡΕΙΑΖΕΤΑΙ ΑΝΑΝΕΩΣΗ" : "RENEWAL NEEDED",
                tone: "critical",
                message:
                    language === "el"
                        ? `Λήγει σε ${daysUntilExpiry} ημέρες.`
                        : `Expires in ${daysUntilExpiry} days.`,
                daysUntilExpiry,
            }
        }
        if (daysUntilExpiry === null) {
            // No trustworthy end date: no ΕΝΕΡΓΟ badge, no fabricated countdown.
            return {
                label: language === "el" ? "ΑΓΝΩΣΤΗ ΔΙΑΡΚΕΙΑ" : "UNKNOWN DURATION",
                tone: "warning",
                message:
                    language === "el"
                        ? "Δεν εντοπίστηκε ημερομηνία λήξης — συμπληρώστε την."
                        : "No expiry date detected — please fill it in.",
                daysUntilExpiry,
            }
        }
        if (s === "action_needed" || s === "incomplete") {
            return {
                label: language === "el" ? "ΛΕΙΠΟΥΝ ΣΤΟΙΧΕΙΑ" : "MISSING INFO",
                tone: "warning",
                message:
                    language === "el"
                        ? "Χρειάζεται έλεγχος πεδίων από το έγγραφο."
                        : "Some fields need document review.",
                daysUntilExpiry,
            }
        }
        return {
            label: language === "el" ? "ΕΝΕΡΓΟ" : "ACTIVE",
            tone: "active",
            message: language === "el" ? `Ενεργό έως ${expiryDisplay}.` : `Active until ${expiryDisplay}.`,
            daysUntilExpiry,
        }
    })()

    const reviewStatePending =
        extraction?.reviewState === 'unconfirmed' || extraction?.reviewState === 'flagged'
    const computedRequiresReview = Boolean(
        extraction?.requiresReview
        || reviewStatePending
        || (typeof extraction?.confidence?.overall === 'number' && extraction.confidence.overall < 80)
        || (Array.isArray(extraction?.missingCriticalFields) && extraction.missingCriticalFields.length > 0)
    )
    const isVerified = (typeof policy.verified === 'boolean'
        ? policy.verified
        : !computedRequiresReview) && !reviewStatePending

    const verificationLabel = isVerified
        ? (language === "el" ? "ΕΠΙΒΕΒΑΙΩΜΕΝΗ" : "VERIFIED")
        : reviewStatePending
            ? (language === "el" ? "ΕΛΕΓΞΤΕ ΤΑ ΔΕΔΟΜΕΝΑ AI" : "REVIEW EXTRACTED DATA")
            : (language === "el" ? "ΧΡΕΙΑΖΕΤΑΙ ΕΛΕΓΧΟ" : "REVIEW REQUIRED")

    const verificationTone = isVerified ? "active" : "warning"

    const coverageItems = Array.isArray((policy.acordData as any)?.coverages)
        ? (policy.acordData as any).coverages
            .map((cov: any) => ({
                label: compactText(cov.coverageName || cov.name || cov.type || cov.title),
                limit: compactText(cov.limitAmount || cov.limit || cov.amount || cov.value),
            }))
            .filter((cov: any) => cov.label)
        : []

    const exclusionsFromAcord = Array.isArray((policy.acordData as any)?.exclusions)
        ? (policy.acordData as any).exclusions
        : []
    const exclusionsFromAi = Array.isArray(policy.aiInsights?.exclusions)
        ? policy.aiInsights?.exclusions
        : []
    const exclusions = [...exclusionsFromAcord, ...exclusionsFromAi]
        .map((e) => compactText(e))
        .filter(Boolean)
        .slice(0, 5)

    return {
        assetTitle: insuredTitle,
        assetSubtitle: insuredSubtitle,
        // Composed only from the parts that are real — a policy still waiting
        // on extraction has no insurer, and printing the placeholder next to a
        // bullet reads as a company name.
        insurerLine: [policyTypeLabel || coverageTypeRaw, displayInsurerName(policy.insurerName)]
            .filter(Boolean)
            .join(' • '),
        policyNumber: displayPolicyNumber(policy.policyNumber) ?? '',
        coverageTypeLabel: coverageTypeRaw || policyTypeLabel,
        premiumDisplay,
        expiryDisplay,
        status,
        verificationLabel,
        verificationTone,
        exclusions,
        coverageItems,
    }
}
