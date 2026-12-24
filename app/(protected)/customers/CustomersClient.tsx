"use client"

import { csvCell } from "@/lib/csv/csv-cell"
import { useState, useMemo } from "react"
import { CustomerList, AddCustomerModal } from "@/components/agent"
import { customerActivationPill, customerHasNoEmail, customerStatusLabel } from "@/components/agent/CustomerList"
import { UploadPolicyModal } from "@/components/agent/UploadPolicyModal"
import { BulkImportModal } from "@/components/agent/BulkImportModal"
import { useClientInvite } from "@/components/agent/useClientInvite"
import { AgentKpiStrip } from "@/components/agent/AgentKpiStrip"
import { Customer } from "@/components/agent/types"
import { agentWorkspaceCopy } from "@/lib/i18n/agent-workspace"
import { getRoleCopy } from "@/lib/i18n/role-copy"
import { useRouter } from "next/navigation"
import { User, FileText, Upload } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import type { AgentPortalStats } from "@/lib/services/agent-portal.service"

interface Props {
    /** Read from props, never copied into state: `router.refresh()` after an add, an import or an invitation must change this list. */
    customers: Customer[]
    portalStats?: AgentPortalStats | null
    /** `?filter=` from a KPI tile. */
    initialFilter?: string
}

export function CustomersClient({ customers, portalStats, initialFilter }: Props) {
    const [isAddModalOpen, setIsAddModalOpen] = useState(false)
    const [isUploadModalOpen, setIsUploadModalOpen] = useState(false)
    const [isBulkImportOpen, setIsBulkImportOpen] = useState(false)
    const router = useRouter()
    const { t, language } = useLanguage()
    const workspace = agentWorkspaceCopy[language]
    const cust_t = t.agentPages.customers

    const customerById = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers])

    const handleSuccess = () => {
        router.refresh()
    }

    const handleBulkImportSuccess = () => {
        // The modal shows its own "Import Complete" step; just refresh the list.
        router.refresh()
    }

    const handleBulkAction = (action: 'export' | 'email' | 'delete', ids: string[]) => {
        const selected = ids.map((id) => customerById.get(id)).filter(Boolean) as Customer[]

        if (action === 'email') {
            // BCC the customers' real email addresses (not their ids) — a
            // no-email customer's synthetic placeholder is never one of them.
            const emails = selected.filter((c) => !customerHasNoEmail(c)).map((c) => c.email).filter(Boolean)
            if (emails.length) window.location.href = `mailto:?bcc=${emails.join(',')}`
            return
        }

        if (action === 'export') {
            // Real client-side CSV download of the selected customers.
            const header = [workspace.csvName, 'Email', workspace.csvPhone, getRoleCopy(language).customerList.tablePolicies, getRoleCopy(language).customerList.tableStatus]
            const rows = selected.map((c) => [
                `${c.name} ${c.surname}`.trim(),
                // The placeholder address of a client with no email is not an address.
                customerHasNoEmail(c) ? '' : c.email,
                c.phone,
                c.policyCount ?? 0,
                customerStatusLabel(customerActivationPill(c), language),
            ])
            const csv = [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n')
            const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' })
            const url = URL.createObjectURL(blob)
            const a = document.createElement('a')
            a.href = url
            a.download = workspace.csvFile
            a.click()
            URL.revokeObjectURL(url)
        }
    }

    const handleCall = (id: string) => {
        const phone = customerById.get(id)?.phone
        if (phone) window.location.href = `tel:${phone}`
    }
    const handleEmail = (id: string) => {
        const customer = customerById.get(id)
        // A no-email customer's address is a synthetic placeholder — never a mailto.
        if (!customer || customerHasNoEmail(customer)) return
        if (customer.email) window.location.href = `mailto:${customer.email}`
    }

    // The step a client who was added but never invited needs.
    const { invite, setAddEmailFor, inviteDialog } = useClientInvite()
    const handleInvite = (id: string) => {
        const customer = customerById.get(id)
        if (customer) void invite(customer)
    }
    const handleAddEmail = (id: string) => setAddEmailFor(customerById.get(id) ?? null)

    // The add-customer dialog's second door: close it and open the upload
    // flow, which is the ONLY path that saves a document with the policy.
    const openUploadInstead = () => {
        setIsAddModalOpen(false)
        setIsUploadModalOpen(true)
    }

    return (
        <div className="pw-page-shell">
            <div className="mx-auto flex max-w-page-wide flex-col gap-4 px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8">
                {/* Header — what the screen is, plus the one primary action
                    (upload a policy); import and add are soft pills. min-w-0
                    lets the title column shrink so the actions keep their size;
                    the row wraps rather than pushing the page wide. */}
                <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                        <h1 className="text-h3 font-semibold tracking-tight text-foreground">{cust_t.title}</h1>
                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{cust_t.subtitle}</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">
                        <button
                            type="button"
                            onClick={() => setIsBulkImportOpen(true)}
                            className="pw-soft-button"
                        >
                            <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>{cust_t.import}</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setIsAddModalOpen(true)}
                            className="pw-soft-button"
                        >
                            <User className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>{cust_t.addClient}</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setIsUploadModalOpen(true)}
                            className="pw-primary-button"
                        >
                            <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>{cust_t.uploadPolicy}</span>
                        </button>
                    </div>
                </header>

                {portalStats && <AgentKpiStrip stats={portalStats} className="max-md:order-last" />}

                <CustomerList
                    customers={customers}
                    initialFilter={initialFilter}
                    onAddCustomer={() => setIsAddModalOpen(true)}
                    onCustomerClick={(id: string) => router.push(`/customers/${id}`)}
                    onBulkAction={handleBulkAction}
                    onCall={handleCall}
                    onEmail={handleEmail}
                    onInvite={handleInvite}
                    onAddEmail={handleAddEmail}
                />

                {inviteDialog}

                <AddCustomerModal
                    isOpen={isAddModalOpen}
                    onClose={() => setIsAddModalOpen(false)}
                    onSuccess={handleSuccess}
                    onUploadInstead={openUploadInstead}
                />

                <UploadPolicyModal
                    isOpen={isUploadModalOpen}
                    onClose={() => setIsUploadModalOpen(false)}
                    onSuccess={handleSuccess}
                />

                <BulkImportModal
                    isOpen={isBulkImportOpen}
                    onClose={() => setIsBulkImportOpen(false)}
                    onSuccess={handleBulkImportSuccess}
                />
            </div>
        </div>
    )
}
