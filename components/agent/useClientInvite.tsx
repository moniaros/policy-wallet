"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { createAgentInvite } from "@/app/(protected)/agent/actions"
import { useLanguage } from "@/contexts/LanguageContext"
import { describeActionError } from "@/lib/i18n/action-error"
import { AddCustomerEmailModal } from "./AddCustomerEmailModal"
import { customerHasNoEmail } from "./CustomerList"
import type { Customer } from "./types"

type Invitee = Pick<Customer, "id" | "name" | "surname" | "email" | "contactEmailMissing">

/**
 * «Αποστολή πρόσκλησης» for a client who was added but never invited, wherever
 * the client is shown. A client without an email is asked for one first, and the
 * invitation leaves with it. A rejected transport (expired session, deploy skew)
 * is caught, never left to window.onunhandledrejection.
 */
export function useClientInvite() {
    const router = useRouter()
    const { t } = useLanguage()
    const copy = t.agentPages.customers
    const [addEmailFor, setAddEmailFor] = useState<Invitee | null>(null)
    const [inviting, setInviting] = useState(false)

    const send = async (customer: Invitee, email: string) => {
        setInviting(true)
        try {
            const result = await createAgentInvite(email, "portfolio")
            if (result.success) {
                if ("emailDelivered" in result && result.emailDelivered === false) {
                    const link = "inviteLink" in result ? result.inviteLink : undefined
                    if (link) navigator.clipboard?.writeText(link).catch(() => {})
                    toast.warning(t.agentDashboard.inviteEmailFailed)
                } else {
                    toast.success(copy.inviteSent)
                }
                router.refresh()
            } else if ("error" in result && result.error) {
                // A code, localised here — never the literal. A customer without
                // an email cannot be invited; open the add-email dialog instead.
                const details = "details" in result ? (result.details as never) : undefined
                toast.error(describeActionError(t, result.error, details, result as Record<string, unknown>).message)
                if (result.error === "CUSTOMER_NOT_CONTACTABLE") setAddEmailFor(customer)
            }
        } catch {
            toast.error(t.apiErrors.generic)
        } finally {
            setInviting(false)
        }
    }

    const invite = async (customer: Invitee) => {
        if (customerHasNoEmail(customer)) { setAddEmailFor(customer); return }
        if (customer.email && !inviting) await send(customer, customer.email)
    }

    const inviteDialog = (
        <AddCustomerEmailModal
            isOpen={addEmailFor !== null}
            customerId={addEmailFor?.id ?? null}
            customerName={addEmailFor ? `${addEmailFor.name} ${addEmailFor.surname}`.trim() : undefined}
            onClose={() => setAddEmailFor(null)}
            // The address was saved: send the invitation with it, as the button promised.
            onSaved={async (_id, email) => {
                const customer = addEmailFor
                setAddEmailFor(null)
                toast.success(copy.emailAdded)
                if (customer) await send(customer, email)
            }}
        />
    )

    return { invite, inviting, setAddEmailFor, inviteDialog }
}
