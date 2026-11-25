"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Check, Loader2, X } from "lucide-react"
import { toast } from "sonner"
import { useLanguage } from "@/contexts/LanguageContext"
import { acceptAdvisorRelationship, disconnectFromAgent } from "@/app/(protected)/agent/relationship-actions"

/**
 * Αποδοχή / Απόρριψη for an advisor's request to connect (journeys audit A12).
 *
 * A relationship an advisor created is `pending_activation` until the person
 * accepts; the home used to call it «Συνδεδεμένος» and offer nothing but
 * «Άνοιγμα». Accept marks it active; decline ends it through the same
 * termination path as «Αποσύνδεση», which revokes the advisor's grants in the
 * same transaction. Rendered on the home's advisor card and on /agent.
 */
export function AdvisorPendingActions({ relationshipId, className }: { relationshipId: string; className?: string }) {
    const { t } = useLanguage()
    const copy = t.dashboard.home
    const router = useRouter()
    const [busy, setBusy] = useState<null | "accept" | "decline">(null)

    const decide = async (choice: "accept" | "decline") => {
        if (busy) return
        setBusy(choice)
        try {
            const result =
                choice === "accept"
                    ? await acceptAdvisorRelationship(relationshipId)
                    : await disconnectFromAgent(relationshipId)
            if (result.success) {
                toast.success(choice === "accept" ? copy.advisorAccepted : copy.advisorDeclined)
                router.refresh()
            } else if ("error" in result && result.error === "EMAIL_NOT_VERIFIED") {
                toast.error(copy.advisorAcceptNeedsVerifiedEmail)
            } else {
                toast.error(copy.advisorDecisionFailed)
            }
        } catch {
            toast.error(copy.advisorDecisionFailed)
        } finally {
            setBusy(null)
        }
    }

    return (
        <div className={`flex flex-wrap gap-2 ${className ?? ""}`} data-advisor-pending-actions>
            <button
                type="button"
                onClick={() => decide("accept")}
                disabled={busy !== null}
                className="pw-primary-button !px-4 disabled:opacity-60"
            >
                {busy === "accept" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
                {copy.advisorAccept}
            </button>
            <button
                type="button"
                onClick={() => decide("decline")}
                disabled={busy !== null}
                className="pw-soft-button !px-4 disabled:opacity-60"
            >
                {busy === "decline" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <X className="h-4 w-4" aria-hidden />}
                {copy.advisorDecline}
            </button>
        </div>
    )
}
