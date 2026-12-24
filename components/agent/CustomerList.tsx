"use client"

import React, { useMemo, useState } from "react"
import Link from "next/link"
import { agentWorkspaceCopy } from "@/lib/i18n/agent-workspace"
import { Search, Phone, Mail, LayoutList, LayoutGrid, Download, UserPlus, Sparkles, FileText, ChevronRight, X, ArrowDownUp, Users, Send } from "lucide-react"
import { CardHead } from "@/components/dashboard/home/CardHead"

import { Customer, CustomerListProps } from "./types"
import { useLanguage } from "@/contexts/LanguageContext"
import { getRoleCopy } from "@/lib/i18n/role-copy"
import { isSyntheticNoEmailAddress } from "@/lib/identity/synthetic-email"

/**
 * A customer who has NO email (owner decision D3). The DTO flag is the truth;
 * the synthetic-address check is the fallback for a DTO that lacks it, so the
 * placeholder can never render as an address or feed a mailto.
 */
export function customerHasNoEmail(customer: Pick<Customer, "email" | "contactEmailMissing">): boolean {
    return customer.contactEmailMissing === true || isSyntheticNoEmailAddress(customer.email)
}
import { EmptyState, CustomerPreviewRow } from "@/components/ui/EmptyState"
import { ConsentStatusBadge, type ConsentStatus } from "@/components/ui/ConsentStatusBadge"
import { TableShell } from "@/components/ui/TableShell"
import { RowCheckbox } from "@/components/ui/form"
import { ShowMore, useShowMore } from "@/components/ui/ShowMore"
import { ListSearch } from "@/components/ui/ListSearch"
import { matchesQuery } from "@/lib/text/fold"
import { resolveLocale } from "@/lib/i18n/format"

/**
 * The activation pill a customer row wears.
 *
 * It used to be the DTO's three-way `activationStatus`, which is derived from
 * the relationship's `status` alone — and `pending_activation` is the DEFAULT
 * status, so every customer the agent merely added (manual entry, bulk
 * import, a scanned policy) wore «Προσκεκλημένοι» without an invitation ever
 * leaving. The pill now derives from the relationship's `activation_status`
 * (`not_invited` / `no_policies` / `invited` / `activated` / `active`), with
 * an ended relationship (`inactive` / `terminated`) winning regardless, and
 * the legacy field only as the fallback for a DTO that lacks the raw columns.
 * `no_policies` is the column's DEFAULT: nobody has invited that customer
 * either, so it reads as «Χωρίς πρόσκληση» too.
 */
export type CustomerActivationPill = "activated" | "invited" | "not_invited" | "inactive"

export function customerActivationPill(
    customer: Pick<Customer, "activationStatus" | "relationshipStatus" | "relationshipActivationStatus">,
): CustomerActivationPill {
    if (customer.relationshipStatus === "inactive" || customer.relationshipStatus === "terminated") return "inactive"
    const raw = customer.relationshipActivationStatus
    if (raw === "activated" || raw === "active") return "activated"
    if (raw === "invited") return "invited"
    if (raw === "not_invited" || raw === "no_policies") return "not_invited"
    return customer.activationStatus
}

type SortBy = "name" | "nextRenewal" | "policyCount" | "lastInteractionDate"

/** Both presentations are in the page, so each client is drawn twice: a step of 25 is 50 rows. */
const PAGE_STEP = 25

const STATUS_FILTERS = ["all", "activated", "invited", "not_invited", "inactive"] as const
type StatusFilter = (typeof STATUS_FILTERS)[number]

/**
 * The sets behind the KPI tiles. Each reads the same flag the tile's number is
 * computed from (agent-portal.service), so a tile that says 2 opens a list of 2.
 */
const BOOK_FILTERS = {
    expiring: (c: Customer) => renewalSoon(c.intelligence?.nextRenewalDate),
    gaps: (c: Customer) => (c.intelligence?.gapCount ?? 0) > 0,
    uploaded: (c: Customer) => (c.intelligence?.policiesThisMonth ?? 0) > 0,
    followups: (c: Customer) => c.intelligence?.needsFollowUp === true,
} as const
type BookFilter = keyof typeof BOOK_FILTERS

/** One person's state, in words for one person — the filter tabs keep the plural. */
export function customerStatusLabel(status: CustomerActivationPill, language: "el" | "en"): string {
    const copy = agentWorkspaceCopy[language]
    return {
        activated: copy.statusActivated,
        invited: copy.statusInvited,
        not_invited: copy.statusNotInvited,
        inactive: copy.statusInactive,
    }[status]
}

function renewalSoon(iso: string | null | undefined): boolean {
    return Boolean(iso) && new Date(iso!).getTime() - Date.now() <= 30 * 24 * 60 * 60 * 1000
}

export function CustomerList({
    customers,
    initialFilter,
    onCustomerClick,
    onAddCustomer,
    onCall,
    onEmail,
    onBulkAction,
    onInvite,
    onAddEmail,
}: CustomerListProps) {
    const { language, t } = useLanguage()
    const roleCopy = getRoleCopy(language)
    const custCopy = t.agentPages.customers
    const [searchQuery, setSearchQuery] = useState("")
    const [statusFilter, setStatusFilter] = useState<StatusFilter>(
        (STATUS_FILTERS as readonly string[]).includes(initialFilter ?? "") ? (initialFilter as StatusFilter) : "all"
    )
    const [bookFilter, setBookFilter] = useState<BookFilter | null>(
        initialFilter && initialFilter in BOOK_FILTERS ? (initialFilter as BookFilter) : null
    )
    const [sortBy, setSortBy] = useState<SortBy>("name")
    const [viewMode, setViewMode] = useState<"table" | "grid">("table")
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

    const filteredCustomers = useMemo(() => {
        let filtered = customers
        // The placeholder address of a client with no email is not something to find them by.
        if (searchQuery.trim()) {
            filtered = customers.filter((c) => matchesQuery(searchQuery, c.name, c.surname, customerHasNoEmail(c) ? "" : c.email, c.phone, c.phone?.replace(/\D/g, "")))
        }
        if (bookFilter) filtered = filtered.filter(BOOK_FILTERS[bookFilter])
        if (statusFilter !== "all") {
            filtered = filtered.filter((c) => customerActivationPill(c) === statusFilter)
        }

        filtered = [...filtered].sort((a, b) => {
            // 'el' collation, matching the shared table sort — the default puts
            // Greek names after z, so a Greek client list would order wrongly.
            if (sortBy === "name") return `${a.name} ${a.surname}`.localeCompare(`${b.name} ${b.surname}`, "el", { sensitivity: "base" })
            if (sortBy === "policyCount") return b.policyCount - a.policyCount
            if (sortBy === "nextRenewal") {
                // The closest end first; a client with nothing to renew goes last.
                const end = (c: Customer) => (c.intelligence?.nextRenewalDate ? Date.parse(c.intelligence.nextRenewalDate) : Infinity)
                const [x, y] = [end(a), end(b)]
                return x === y ? 0 : x - y
            }
            if (!a.lastInteractionDate) return 1
            if (!b.lastInteractionDate) return -1
            return new Date(b.lastInteractionDate).getTime() - new Date(a.lastInteractionDate).getTime()
        })
        return filtered
    }, [customers, searchQuery, statusFilter, bookFilter, sortBy])
    const { visible, more } = useShowMore(filteredCustomers, PAGE_STEP, [searchQuery, statusFilter, bookFilter, sortBy].join("|"))

    const statusCounts = useMemo(() => {
        const counts: Record<StatusFilter, number> = { all: customers.length, activated: 0, invited: 0, not_invited: 0, inactive: 0 }
        for (const c of customers) counts[customerActivationPill(c)] += 1
        return counts
    }, [customers])

    const workspace = agentWorkspaceCopy[language]
    const bookFilterLabel = bookFilter && {
        expiring: workspace.filterExpiring,
        gaps: workspace.filterGaps,
        uploaded: workspace.filterUploaded,
        followups: workspace.filterFollowups,
    }[bookFilter]
    const nameOf = (c: Customer) => `${c.name} ${c.surname}`.trim()

    const statusLabel = (status: CustomerActivationPill) =>
        status === "not_invited" ? custCopy.statusNotInvited : roleCopy.customerList[status]

    // A bulk export or email covers the ticked clients on screen, never one a
    // search or a filter has since hidden.
    React.useEffect(() => { setSelectedIds(new Set()) }, [searchQuery, statusFilter, bookFilter])

    const toggleSelection = (id: string) => {
        const next = new Set(selectedIds)
        if (next.has(id)) next.delete(id)
        else next.add(id)
        setSelectedIds(next)
    }

    const toggleAll = () => {
        if (selectedIds.size === filteredCustomers.length) setSelectedIds(new Set())
        else setSelectedIds(new Set(filteredCustomers.map((c) => c.id)))
    }

    const formatLastContact = (dateStr?: string) => {
        if (!dateStr) return roleCopy.customerList.never
        const date = new Date(dateStr)
        const now = new Date()
        const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24))
        if (diffDays === 0) return roleCopy.customerList.today
        if (diffDays === 1) return roleCopy.customerList.yesterday
        if (diffDays < 7) return roleCopy.customerList.daysAgo(diffDays)
        return date.toLocaleDateString(resolveLocale(language))
    }

    const ACTION_LABELS: Record<string, string> = {
        send_invite: workspace.sendInvite,
        resend_invite: roleCopy.customerList.actionResendInvite,
        add_first_policy: roleCopy.customerList.actionAddFirstPolicy,
        request_consent: roleCopy.customerList.actionRequestConsent,
        review_renewal: roleCopy.customerList.actionReviewRenewal,
        discuss_gaps: roleCopy.customerList.actionDiscussGaps,
        run_analysis: roleCopy.customerList.actionRunAnalysis,
        check_in: roleCopy.customerList.actionCheckIn,
        all_good: roleCopy.customerList.actionAllGood,
    }
    // Recommended-action pills on the status TOKENS: info = a step to take,
    // warning = something waiting, danger = a gap to discuss, success = all
    // good, muted = a routine check-in.
    const ACTION_TONES: Record<string, string> = {
        send_invite: "bg-status-info-tint text-status-info",
        resend_invite: "bg-status-info-tint text-status-info",
        add_first_policy: "bg-status-info-tint text-status-info",
        request_consent: "bg-status-warning-tint text-status-warning",
        review_renewal: "bg-status-warning-tint text-status-warning",
        discuss_gaps: "bg-status-danger-tint text-status-danger",
        run_analysis: "bg-status-info-tint text-status-info",
        check_in: "bg-muted text-muted-foreground",
        all_good: "bg-status-success-tint text-status-success",
    }
    const CONSENT_LABELS: Record<string, string> = {
        granted: roleCopy.customerList.consentGranted,
        attested: roleCopy.customerList.consentAttested,
        none: roleCopy.customerList.consentNone,
    }
    const consentStatusOf = (raw: string | null | undefined): ConsentStatus =>
        raw === 'granted' || raw === 'attested' ? raw : 'none'

    const pill = "inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-caption font-semibold"

    const formatRenewal = (iso: string | null | undefined) => {
        if (!iso) return "—"
        return new Date(iso).toLocaleDateString(resolveLocale(language))
    }

    /** The step a never-invited client needs. Without an email no invitation can leave, so it asks for one. */
    const inviteButton = (customer: Customer, className = "pw-soft-button") => {
        if (customerActivationPill(customer) !== "not_invited") return null
        const noEmail = customerHasNoEmail(customer)
        const run = noEmail ? onAddEmail : onInvite
        if (!run) return null
        const Icon = noEmail ? Mail : Send
        return (
            <button
                type="button"
                data-testid={noEmail ? "customer-add-email" : "customer-send-invite"}
                onClick={(e) => { e.stopPropagation(); run(customer.id) }}
                className={className}
            >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {noEmail ? custCopy.addEmailToInvite : custCopy.sendInvite}
            </button>
        )
    }

    return (
        <div className="space-y-4">
            {/* Toolbar on the canvas — search, the status switch on the segmented
                recipe, and (from xl, where the table exists) the table/grid
                toggle. No card around it: a toolbar is not content. */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <ListSearch value={searchQuery} onChange={setSearchQuery} label={roleCopy.customerList.searchPlaceholder} className="w-full flex-1 sm:max-w-md" />

                <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
                    <div className="pw-segmented pw-scroll-strip min-w-0" role="group" aria-label={roleCopy.customerList.tableClient}>
                        {STATUS_FILTERS.map((status) => {
                            const label = status === "all" ? roleCopy.customerList.all : statusLabel(status)
                            return (
                                <button
                                    key={status}
                                    type="button"
                                    onClick={() => setStatusFilter(status)}
                                    aria-pressed={statusFilter === status}
                                    className="pw-segment"
                                >
                                    {label}
                                    <span className="tabular-nums font-medium">{statusCounts[status]}</span>
                                </button>
                            )
                        })}
                    </div>

                    {/* xl only — below that the cards ARE the presentation and a
                        toggle would be a no-op (customer-list-responsive). */}
                    <div className="pw-segmented hidden xl:flex">
                        <button
                            type="button"
                            onClick={() => setViewMode("table")}
                            aria-label={t.a11yLabels.tableView}
                            aria-pressed={viewMode === "table"}
                            className="pw-segment grid h-10 w-10 place-items-center px-0"
                        >
                            <LayoutList className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                            type="button"
                            onClick={() => setViewMode("grid")}
                            aria-label={t.a11yLabels.gridView}
                            aria-pressed={viewMode === "grid"}
                            className="pw-segment grid h-10 w-10 place-items-center px-0"
                        >
                            <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                        </button>
                    </div>
                </div>
            </div>

            {/* The table's headings sort from xl; the cards have none, so a phone sorts here. */}
            {customers.length > 1 && (
                <label className={`flex items-center gap-2 text-caption font-medium text-muted-foreground ${viewMode === "table" ? "xl:hidden" : ""}`}>
                    {t.common.sort}
                    <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SortBy)} className="pw-input pw-input-sm w-auto">
                        <option value="name">{workspace.sortName}</option>
                        <option value="nextRenewal">{workspace.sortRenewal}</option>
                        <option value="policyCount">{workspace.sortPolicies}</option>
                        <option value="lastInteractionDate">{workspace.sortContact}</option>
                    </select>
                </label>
            )}

            {bookFilterLabel && (
                <button type="button" onClick={() => setBookFilter(null)} aria-label={`${workspace.clearFilter}: ${bookFilterLabel}`} className="pw-soft-button">
                    {bookFilterLabel}
                    <span className="tabular-nums">{filteredCustomers.length}</span>
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
            )}

            {selectedIds.size > 0 && (
                <div className="pw-subcard flex items-center justify-between gap-3 p-3">
                    <div className="flex items-center gap-3">
                        <span className="rounded-full bg-primary px-2.5 py-1 text-caption font-semibold tabular-nums text-primary-foreground">{selectedIds.size}</span>
                        <span className="text-sm font-medium text-foreground">
                            {selectedIds.size === 1 ? roleCopy.customerList.selectedOne : roleCopy.customerList.selectedMany}
                        </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <button type="button" onClick={() => onBulkAction?.("email", Array.from(selectedIds))} className="pw-soft-button h-11 w-11 px-0" aria-label={roleCopy.customerList.sendEmail} title={roleCopy.customerList.sendEmail}>
                            <Mail className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button type="button" onClick={() => onBulkAction?.("export", Array.from(selectedIds))} className="pw-soft-button h-11 w-11 px-0" aria-label={roleCopy.customerList.export} title={roleCopy.customerList.export}>
                            <Download className="h-4 w-4" aria-hidden="true" />
                        </button>
                    </div>
                </div>
            )}

            {customers.length === 0 ? (
                <EmptyState
                    icon={UserPlus}
                    headline={roleCopy.customerList.zeroHeadline}
                    description={roleCopy.customerList.zeroBenefit}
                    cta={onAddCustomer ? { label: roleCopy.customerList.zeroCta, onClick: onAddCustomer } : undefined}
                    previewLabel={roleCopy.customerList.zeroPreviewLabel}
                    preview={
                        <>
                            <CustomerPreviewRow
                                name={roleCopy.customerList.zeroExampleName1}
                                meta={roleCopy.customerList.zeroExampleMeta1}
                                initial={roleCopy.customerList.zeroExampleName1.charAt(0)}
                            />
                            <CustomerPreviewRow
                                name={roleCopy.customerList.zeroExampleName2}
                                meta={roleCopy.customerList.zeroExampleMeta2}
                                initial={roleCopy.customerList.zeroExampleName2.charAt(0)}
                                healthy={false}
                            />
                        </>
                    }
                    trust={roleCopy.customerList.zeroTrust}
                />
            ) : filteredCustomers.length === 0 && statusFilter === "invited" && !bookFilter && !searchQuery.trim() ? (
                <EmptyState
                    icon={Mail}
                    headline={roleCopy.customerList.invitedEmptyTitle}
                    description={roleCopy.customerList.invitedEmptySubtitle}
                    cta={onAddCustomer ? { label: roleCopy.customerList.invitedEmptyCta, onClick: onAddCustomer } : undefined}
                />
            ) : filteredCustomers.length === 0 ? (
                <EmptyState
                    icon={Search}
                    headline={roleCopy.customerList.emptyTitle}
                    description={bookFilter ? workspace.emptyFilter : roleCopy.customerList.emptySubtitle}
                    cta={{
                        label: t.emptyStates.clearFilters,
                        onClick: () => {
                            setSearchQuery("")
                            setStatusFilter("all")
                            setBookFilter(null)
                        },
                    }}
                />
            ) : (
                /* Presentation is CSS-first, like the wallet: the dense table is
                   desktop-only and the existing card grid IS the mobile view, so an
                   agent on a phone gets cards instead of a horizontally-scrolling
                   table. `viewMode` only decides what DESKTOP shows. */
                <>
                {viewMode === "table" && (
                <div className="hidden xl:block pw-card overflow-hidden">
                    <div className="pw-pad pb-0">
                        <CardHead
                            icon={Users}
                            title={t.nav.customers}
                            meta={<span className="tabular-nums">{filteredCustomers.length}</span>}
                        />
                    </div>
                    <TableShell label={t.nav.customers}>
                        <table className="w-full text-left text-sm">
                            <thead className="border-b border-border text-caption font-semibold text-muted-foreground">
                                <tr>
                                    <th className="w-10 px-4 py-3">
                                        <RowCheckbox label={t.common.all} checked={selectedIds.size === filteredCustomers.length && filteredCustomers.length > 0} onChange={toggleAll} />
                                    </th>
                                    <th aria-sort={sortBy === "name" ? "ascending" : "none"} className="px-4 py-3">
                                        <button type="button" onClick={() => setSortBy("name")} className="inline-flex items-center gap-1 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
                                            {roleCopy.customerList.tableClient}
                                            {sortBy === "name" && <ArrowDownUp className="h-3 w-3 shrink-0" aria-hidden="true" />}
                                        </button>
                                    </th>
                                    <th aria-sort={sortBy === "policyCount" ? "descending" : "none"} className="px-4 py-3 text-center">
                                        <button type="button" onClick={() => setSortBy("policyCount")} className="inline-flex items-center gap-1 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
                                            {roleCopy.customerList.tablePolicies}
                                            {sortBy === "policyCount" && <ArrowDownUp className="h-3 w-3 shrink-0" aria-hidden="true" />}
                                        </button>
                                    </th>
                                    <th aria-sort={sortBy === "nextRenewal" ? "ascending" : "none"} className="px-4 py-3">
                                        <button type="button" onClick={() => setSortBy("nextRenewal")} className="inline-flex items-center gap-1 text-left transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
                                            {roleCopy.customerList.tableNextRenewal}
                                            {sortBy === "nextRenewal" && <ArrowDownUp className="h-3 w-3 shrink-0" aria-hidden="true" />}
                                        </button>
                                    </th>
                                    <th className="px-4 py-3 text-center">{roleCopy.customerList.tableGaps}</th>
                                    <th className="px-4 py-3">{roleCopy.customerList.tableConsent}</th>
                                    <th aria-sort={sortBy === "lastInteractionDate" ? "descending" : "none"} className="hidden px-4 py-3 text-right min-[1536px]:table-cell">
                                        <button type="button" onClick={() => setSortBy("lastInteractionDate")} className="inline-flex items-center gap-1 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
                                            {roleCopy.customerList.tableLastActivity}
                                            {sortBy === "lastInteractionDate" && <ArrowDownUp className="h-3 w-3 shrink-0" aria-hidden="true" />}
                                        </button>
                                    </th>
                                    <th className="px-4 py-3">{roleCopy.customerList.tableAction}</th>
                                    <th className="w-10 px-4 py-3"></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border/60">
                                {visible.map((customer) => {
                                    const intel = customer.intelligence
                                    return (
                                    <tr key={customer.id} onClick={() => onCustomerClick(customer.id)} className="group cursor-pointer transition-colors hover:bg-muted/40">
                                        <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                                            <RowCheckbox label={nameOf(customer)} checked={selectedIds.has(customer.id)} onChange={() => toggleSelection(customer.id)} />
                                        </td>
                                        <td className="px-4 py-3">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <Link href={`/customers/${customer.id}`} onClick={(e) => e.stopPropagation()} className="inline-flex min-h-6 items-center text-sm font-semibold text-foreground hover:underline">{nameOf(customer)}</Link>
                                                <span data-testid="customer-activation-pill" data-activation={customerActivationPill(customer)} className="inline-flex items-center whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-caption font-medium text-foreground">
                                                    {customerStatusLabel(customerActivationPill(customer), language)}
                                                </span>
                                                {/* A customer with no email wears a neutral pill; the
                                                    synthetic placeholder is never rendered as an address. */}
                                                {customerHasNoEmail(customer) && (
                                                    <span data-testid="customer-no-email-pill" className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-caption font-medium text-muted-foreground">
                                                        {custCopy.noEmail}
                                                    </span>
                                                )}
                                            </div>
                                            {!customerHasNoEmail(customer) && (
                                                <div className="mt-0.5 max-w-[200px] truncate text-caption text-muted-foreground">{customer.email}</div>
                                            )}
                                        </td>
                                        <td className="px-4 py-3 text-center">
                                            <span data-count="client.policyCount" data-count-subject={customer.id} className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-muted text-caption font-semibold tabular-nums text-foreground">{customer.policyCount}</span>
                                        </td>
                                        <td className="whitespace-nowrap px-4 py-3 text-caption">
                                            <span className={renewalSoon(intel?.nextRenewalDate) ? "font-semibold text-status-warning" : "text-muted-foreground"} data-fact="client.nextRenewalDate" data-fact-subject={customer.id} data-fact-value={intel?.nextRenewalDate ? new Date(intel?.nextRenewalDate).toISOString().slice(0, 10) : ""}>
                                                {formatRenewal(intel?.nextRenewalDate)}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3 text-center">
                                            {intel && intel.gapCount > 0 ? (
                                                <span className={`${pill} gap-1 tabular-nums ${intel.criticalGapCount > 0 ? "bg-status-danger-tint text-status-danger" : "bg-status-warning-tint text-status-warning"}`} data-count="client.openGapCount" data-count-subject={customer.id}>
                                                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                                                    {intel.gapCount}
                                                </span>
                                            ) : (
                                                <span className="text-caption tabular-nums text-muted-foreground" data-count="client.openGapCount" data-count-subject={customer.id}>0</span>
                                            )}
                                            {intel && (intel.underReviewCount ?? 0) > 0 && (
                                                <span className="ml-1 whitespace-nowrap text-caption tabular-nums text-muted-foreground" data-count="client.underReviewCount" data-count-subject={customer.id}>
                                                    +{intel.underReviewCount} {roleCopy.customerList.underReview}
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-4 py-3">
                                            {customerActivationPill(customer) === "activated" ? <ConsentStatusBadge
                                                status={consentStatusOf(intel?.consentStatus)}
                                                label={CONSENT_LABELS[consentStatusOf(intel?.consentStatus)]}
                                            /> : "—"}
                                        </td>
                                        <td className="hidden whitespace-nowrap px-4 py-3 text-right text-caption text-muted-foreground min-[1536px]:table-cell">{formatLastContact(customer.lastInteractionDate)}</td>
                                        <td className="px-4 py-3">
                                            {/* A never-invited client's next step is a button, not a label of one. */}
                                            {inviteButton(customer)}
                                            {intel && customerActivationPill(customer) !== "not_invited" && (customerActivationPill(customer) !== "invited" || intel.recommendedAction === "resend_invite") && (
                                                <span className={`${pill} ${ACTION_TONES[intel.recommendedAction]}`}>
                                                    {ACTION_LABELS[intel.recommendedAction]}
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-4 py-3 text-right">
                                            <div className="flex items-center justify-end gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                                                {customer.phone && <button type="button" aria-label={`${t.a11yLabels.callClient}: ${nameOf(customer)}`} onClick={(e) => { e.stopPropagation(); onCall?.(customer.id) }} className="grid h-9 w-9 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"><Phone className="h-4 w-4" aria-hidden="true" /></button>}
                                                {!customerHasNoEmail(customer) && (
                                                    <button type="button" aria-label={`${t.a11yLabels.emailClient}: ${nameOf(customer)}`} onClick={(e) => { e.stopPropagation(); onEmail?.(customer.id) }} className="grid h-9 w-9 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"><Mail className="h-4 w-4" aria-hidden="true" /></button>
                                                )}
                                                <ChevronRight className="ml-1 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                                            </div>
                                        </td>
                                    </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </TableShell>
                </div>
                )}

                {/* The card grid — the phone's presentation, and the desktop's
                    when the toggle says grid. One white card per customer: the
                    person as the card head, facts as caption rows, pills for
                    the two signals, soft pills for the actions. */}
                <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 ${viewMode === "table" ? "xl:hidden" : ""}`}>
                    {visible.map((customer) => (
                        <div key={customer.id} onClick={() => onCustomerClick(customer.id)} className="pw-card pw-pad group relative cursor-pointer">
                            <div className="mb-3 flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <h3 className="text-sm font-semibold text-foreground">
                                        <Link href={`/customers/${customer.id}`} onClick={(e) => e.stopPropagation()} className="inline-flex min-h-6 items-center hover:underline">{nameOf(customer)}</Link>
                                    </h3>
                                    <span data-testid="customer-activation-pill" data-activation={customerActivationPill(customer)} className="mt-1 inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-caption font-medium text-foreground">
                                        {customerStatusLabel(customerActivationPill(customer), language)}
                                    </span>
                                    {customerHasNoEmail(customer) && (
                                        <span data-testid="customer-no-email-pill" className="ml-1.5 mt-1 inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-caption font-medium text-muted-foreground">
                                            {custCopy.noEmail}
                                        </span>
                                    )}
                                </div>
                                <RowCheckbox label={nameOf(customer)} checked={selectedIds.has(customer.id)} onChange={(e) => { e.stopPropagation(); toggleSelection(customer.id) }} />
                            </div>
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-caption text-muted-foreground">
                                <span className="flex items-center gap-1" data-count="client.policyCount" data-count-subject={customer.id}><FileText className="h-3 w-3" aria-hidden="true" />{customer.policyCount} {customer.policyCount === 1 ? roleCopy.customerList.policy : roleCopy.customerList.policies}</span>
                                {customer.intelligence?.nextRenewalDate ? (
                                    <span className={renewalSoon(customer.intelligence.nextRenewalDate) ? "font-semibold text-status-warning" : undefined}>
                                        {workspace.sortRenewal} {formatRenewal(customer.intelligence.nextRenewalDate)}
                                    </span>
                                ) : (
                                    <span>{workspace.sortContact}: {formatLastContact(customer.lastInteractionDate)}</span>
                                )}
                            </div>
                            {customer.intelligence && customerActivationPill(customer) !== "not_invited" && (
                                <div className="mb-3 flex flex-wrap items-center gap-1.5">
                                    <span className={`${pill} ${ACTION_TONES[customer.intelligence.recommendedAction]}`}>
                                        {ACTION_LABELS[customer.intelligence.recommendedAction]}
                                    </span>
                                </div>
                            )}
                            {customer.openGapsCount > 0 && (
                                <div className="pw-subcard mb-3 flex items-center gap-1.5 px-2.5 py-1.5 text-caption font-semibold text-status-warning">
                                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                                    <span>{customer.openGapsCount} {customer.openGapsCount === 1 ? roleCopy.customerList.openOpportunityOne : roleCopy.customerList.openOpportunityMany}</span>
                                </div>
                            )}
                            <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                                {/* The card and the name open the client. Where inviting is the step, a
                                    third door beside it only pushed the phone button to a second line. */}
                                {inviteButton(customer, "pw-soft-button min-w-0 flex-1 !whitespace-normal text-balance") ?? (
                                    <Link href={`/customers/${customer.id}`} onClick={(e) => e.stopPropagation()} aria-label={workspace.openClient.replace("{name}", nameOf(customer))} className="pw-soft-button flex-1">
                                        {roleCopy.customerList.profile}
                                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                                    </Link>
                                )}
                                {customer.phone && <button type="button" aria-label={`${t.a11yLabels.callClient}: ${nameOf(customer)}`} onClick={(e) => { e.stopPropagation(); onCall?.(customer.id) }} className="pw-soft-button h-11 w-11 px-0"><Phone className="h-4 w-4" aria-hidden="true" /></button>}
                                {!customerHasNoEmail(customer) && (
                                    <button type="button" aria-label={`${t.a11yLabels.emailClient}: ${nameOf(customer)}`} onClick={(e) => { e.stopPropagation(); onEmail?.(customer.id) }} className="pw-soft-button h-11 w-11 px-0"><Mail className="h-4 w-4" aria-hidden="true" /></button>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
                <ShowMore {...more} />
                </>
            )}
        </div>
    )
}
