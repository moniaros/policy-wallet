"use client"

import { useEffect, useId, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import {
    CalendarClock,
    AlertTriangle,
    CheckCircle2,
    XCircle,
    Clock,
    Filter,
    Send,
    ChevronDown,
    TrendingUp,
    ShieldAlert,
    Euro,
} from "lucide-react"
import { toast } from "sonner"
import Link from "next/link"
import { advisorRiskCopy } from "@/lib/i18n/advisor-risk"
import { riskToolsCopy } from "@/lib/i18n/risk-tools"
import { reviewCopy } from "@/lib/i18n/renewal-review"
import { useLanguage } from "@/contexts/LanguageContext"
import { normalizeBranch } from "@/lib/insurance/taxonomy"
import { formatCurrency } from "@/lib/i18n/format"
import { formatTotalsCompact, type PremiumTotals } from "@/lib/agent/premium-totals"
import { formatDate as formatDateShared } from "@/lib/i18n/format"
import { daysLeftLabel } from "@/lib/wallet/days-left-label"
import { EmptyState, RenewalPreviewRow } from "@/components/ui/EmptyState"
import { StatTile } from "@/components/ui/StatTile"
import { CardHead } from "@/components/dashboard/home/CardHead"
import type { RenewalView } from "./actions"
import { updateRenewalOutcome, sendBatchRenewalReminder } from "./actions"
import { ConfirmDialog } from "@/components/ui/ConfirmDialog"
import { ShowMore, useShowMore } from "@/components/ui/ShowMore"
import { ContactLink } from "@/components/agent/ContactLink"
import { ListSearch } from "@/components/ui/ListSearch"
import { matchesQuery } from "@/lib/text/fold"
import { useDialog } from "@/hooks/useDialog"
import { TableShell } from "@/components/ui/TableShell"
import { RowCheckbox } from "@/components/ui/form"

import { SortableColumn, MobileSortControl, useTableSort, applySort } from "@/components/ui/SortableColumn"
import { displayInsurerName, displayPolicyNumber } from '@/lib/wallet/policy-identity'

const isOpen = (r: RenewalView) => r.status === "pending" || r.status === "overdue"
/** The cover ended: what happens to the risk is the next question. */
const isLost = (outcome: string | null | undefined) => outcome === "lapsed" || outcome === "cancelled"
/** A reminder can only reach a client who has accepted this advisor. */
const canBeReminded = (r: RenewalView) => isOpen(r) && !r.readiness.missing.includes("consent_to_contact")

const copy = {
    en: {
        title: "Renewals",
        intelligence: "Model premium retention",
        sortLabel: "Sort",
        defaultOrder: "Default order",
        subtitle: "Track and manage upcoming policy renewals across your portfolio.",
        kicker: "PIPELINE",
        pending: "Pending",
        readyToContact: "Ready to contact",
        noActiveConnection: "No active connection",
        overdue: "Overdue",
        expiresToday: "Today",
        expiresTomorrow: "Tomorrow",
        daysLeftSuffix: "d",
        completed: "Completed",
        lapsed: "Not renewed",
        all: "All",
        expiringThisWeek: "Expiring this week",
        expiringThisMonth: "Expiring this month",
        completedThisMonth: "Renewed this month",
        lapsedThisMonth: "Not renewed this month",
        premiumAtRisk: "Premium at risk",
        totalTracked: "Total tracked",
        filterBy: "Filter",
        timeframe: "Timeframe",
        days: "days",
        customer: "Customer",
        policy: "Policy",
        insurer: "Insurer",
        lob: "Line",
        premium: "Premium",
        expires: "Expires",
        daysLeft: "Days left",
        status: "Status",
        actions: "Actions",
        markOutcome: "Record outcome",
        outcomeShort: "Outcome",
        renewedSame: "Renewed (same insurer)",
        renewedDifferent: "Renewed (another insurer)",
        cancelled: "Policy cancelled",
        sendReminder: "Send Reminder",
        sendBatchReminder: "Send Reminders",
        noRenewals: "No renewals to display",
        noRenewalsDesc: "Renewals will appear here as policies approach their expiry dates.",
        emptyHeadline: "No renewals waiting",
        emptyBenefit: "As client policies come in, expirations appear here 90 days ahead.",
        emptyCta: "Add client policies",
        emptyPreviewLabel: "Example",
        emptyExampleName: "Maria K. — Motor",
        emptyExampleMeta: "Interamerican · €312/yr",
        emptyExampleDays: "in 45 days",
        selected: "Selected",
        notes: "Notes (optional)",
        save: "Save",
        cancel: "Cancel",
        outcomeRecorded: "Outcome recorded",
        actionFailed: "Failed",
        remindersNeedPlan: "Sending reminders from here needs the Agent Pro plan.",
        anyExpiry: "Any expiry",
        seePlans: "See plans",
        search: "Search client, policy or insurer…",
        reminded: "Reminded {date}",
        select: "Select {name} for a reminder",
        selectAll: "Select everyone who can be reminded",
        confirmTitle: "Send {count} reminders?",
        confirmTitleOne: "Send 1 reminder?",
        confirmBody: "Each client gets a message now, with their policy number and its expiry date. A client is reminded about the same renewal at most once a day.",
        remindersSent: "Reminders sent: {sent}",
        remindersSkipped: "Not sent: {skipped}. Those clients were already reminded today, or the renewal has changed.",
        chooseOutcome: "What happened with this renewal?",
        clientIsTold: "The client is told the outcome. Your notes stay with you.",
        clientNotTold: "The client has not accepted your connection, so they are not told. Your notes stay with you.",
        alreadyRecorded: "An outcome has already been recorded for this renewal.",
    },
    el: {
        title: "Ανανεώσεις",
        intelligence: "Σενάρια διατήρησης ασφαλίστρων",
        sortLabel: "Ταξινόμηση",
        defaultOrder: "Προεπιλεγμένη σειρά",
        subtitle: "Παρακολούθηση και διαχείριση ανανεώσεων ασφαλιστηρίων.",
        kicker: "PIPELINE",
        pending: "Εκκρεμεί",
        readyToContact: "Έτοιμο για επικοινωνία",
        noActiveConnection: "Χωρίς ενεργή σύνδεση",
        overdue: "Ληξιπρόθεσμο",
        expiresToday: "Σήμερα",
        expiresTomorrow: "Αύριο",
        daysLeftSuffix: " ημ.",
        completed: "Ολοκληρώθηκε",
        lapsed: "Δεν ανανεώθηκε",
        all: "Όλα",
        expiringThisWeek: "Λήγουν αυτή την εβδομάδα",
        expiringThisMonth: "Λήγουν αυτόν τον μήνα",
        completedThisMonth: "Ανανεώθηκαν",
        lapsedThisMonth: "Δεν ανανεώθηκαν τον μήνα",
        premiumAtRisk: "Ασφάλιστρα σε κίνδυνο",
        totalTracked: "Σύνολο",
        filterBy: "Φίλτρο",
        timeframe: "Χρονικό πλαίσιο",
        days: "ημέρες",
        customer: "Πελάτης",
        policy: "Ασφαλιστήριο",
        insurer: "Ασφαλιστική",
        lob: "Κλάδος",
        premium: "Ασφάλιστρο",
        expires: "Λήξη",
        daysLeft: "Ημέρες",
        status: "Κατάσταση",
        actions: "Ενέργειες",
        markOutcome: "Καταγραφή αποτελέσματος",
        outcomeShort: "Αποτέλεσμα",
        renewedSame: "Ανανέωση στην ίδια ασφαλιστική",
        renewedDifferent: "Ανανέωση σε άλλη ασφαλιστική",
        cancelled: "Ακυρώθηκε το ασφαλιστήριο",
        sendReminder: "Αποστολή υπενθύμισης",
        sendBatchReminder: "Αποστολή υπενθυμίσεων",
        noRenewals: "Δεν υπάρχουν ανανεώσεις",
        noRenewalsDesc: "Οι ανανεώσεις θα εμφανιστούν εδώ καθώς πλησιάζουν οι ημερομηνίες λήξης.",
        emptyHeadline: "Καμία ανανέωση σε εκκρεμότητα",
        emptyBenefit: "Μόλις προστεθούν ασφαλιστήρια πελατών, οι λήξεις εμφανίζονται εδώ 90 ημέρες πριν.",
        emptyCta: "Προσθήκη ασφαλιστηρίων πελατών",
        emptyPreviewLabel: "Παράδειγμα",
        emptyExampleName: "Μαρία Κ. — Αυτοκίνητο",
        emptyExampleMeta: "Interamerican · €312/έτος",
        emptyExampleDays: "σε 45 ημέρες",
        selected: "Επιλεγμένα",
        notes: "Σημειώσεις (προαιρετικά)",
        save: "Αποθήκευση",
        cancel: "Ακύρωση",
        outcomeRecorded: "Το αποτέλεσμα καταγράφηκε",
        actionFailed: "Αποτυχία",
        remindersNeedPlan: "Η αποστολή υπενθυμίσεων από εδώ χρειάζεται το πλάνο Agent Pro.",
        anyExpiry: "Κάθε λήξη",
        seePlans: "Δείτε τα πλάνα",
        search: "Αναζήτηση πελάτη, αριθμού ή ασφαλιστικής…",
        reminded: "Υπενθύμιση {date}",
        select: "Επιλογή για υπενθύμιση: {name}",
        selectAll: "Επιλογή όλων όσοι μπορούν να λάβουν υπενθύμιση",
        confirmTitle: "Αποστολή {count} υπενθυμίσεων;",
        confirmTitleOne: "Αποστολή 1 υπενθύμισης;",
        confirmBody: "Κάθε πελάτης λαμβάνει μήνυμα τώρα, με τον αριθμό και τη λήξη του ασφαλιστηρίου του. Για την ίδια ανανέωση στέλνεται το πολύ μία υπενθύμιση την ημέρα.",
        remindersSent: "Υπενθυμίσεις που στάλθηκαν: {sent}",
        remindersSkipped: "Δεν στάλθηκαν: {skipped}. Οι πελάτες αυτοί έλαβαν ήδη υπενθύμιση σήμερα ή η ανανέωση έχει αλλάξει.",
        chooseOutcome: "Τι έγινε με αυτή την ανανέωση;",
        clientIsTold: "Ο πελάτης ενημερώνεται για το αποτέλεσμα. Οι σημειώσεις μένουν σε εσάς.",
        clientNotTold: "Ο πελάτης δεν έχει αποδεχτεί τη σύνδεση, οπότε δεν ενημερώνεται. Οι σημειώσεις μένουν σε εσάς.",
        alreadyRecorded: "Έχει ήδη καταγραφεί αποτέλεσμα για αυτή την ανανέωση.",
    },
}

interface Props {
    initialTimeframe?: "7" | "15" | "30" | "60" | "90" | "all"
    initialRenewals: RenewalView[]
    stats: {
        total: number
        pending: number
        overdue: number
        completedThisMonth: number
        lapsedThisMonth: number
        expiringThisWeek: number
        expiringThisMonth: number
        premiumAtRisk: PremiumTotals
    }
    /** Whether this advisor's plan sends reminders from here. */
    canRemind?: boolean
}

type OutcomeType = "renewed_same_insurer" | "renewed_different_insurer" | "lapsed" | "cancelled"

type RenewalSortKey = "customer" | "insurer" | "lob" | "premium" | "expires"

export function RenewalsClient({ initialRenewals, initialTimeframe = "all", stats, canRemind = false }: Props) {
    const { language, t: gt } = useLanguage()
    const t = copy[language === "el" ? "el" : "en"]
    const stakesCopy = advisorRiskCopy[language].renewals
    const eventNames = riskToolsCopy[language].loss.events_
    const router = useRouter()

    const [query, setQuery] = useState("")
    const [statusFilter, setStatusFilter] = useState("all")
    const [timeframe, setTimeframe] = useState<"7" | "15" | "30" | "60" | "90" | "all">(initialTimeframe)
    // The server order (expiry ascending) is the meaningful default, so the
    // third toggle state returns to it rather than cycling asc/desc forever.
    const { sort, toggle, setSort } = useTableSort<RenewalSortKey>()
    const visibleRows = useMemo(
        () => initialRenewals.filter((r) =>
            (statusFilter === "all" || r.status === statusFilter) &&
            (timeframe === "all" || (r.daysBeforeExpiry >= 0 && r.daysBeforeExpiry <= Number(timeframe))) &&
            matchesQuery(query, r.customerName, displayPolicyNumber(r.policyNumber), displayInsurerName(r.insurerName))
        ),
        [initialRenewals, statusFilter, timeframe, query]
    )
    const renewals = useMemo(
        () => applySort<RenewalView, RenewalSortKey>(visibleRows, sort, {
            customer: (r) => r.customerName,
            insurer: (r) => displayInsurerName(r.insurerName),
            lob: (r) => r.lineOfBusiness,
            premium: (r) => r.premiumAmount,
            expires: (r) => (r.policyEndDate ? new Date(r.policyEndDate) : null),
        }),
        [visibleRows, sort]
    )

    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
    const [confirmSend, setConfirmSend] = useState(false)
    const { visible, more } = useShowMore(renewals, 25, [statusFilter, timeframe, query, sort?.key, sort?.direction].join("|"))
    // «Select all» means the rows on screen: it leads to a message to each of them.
    const remindable = visible.filter(canBeReminded)
    // A tick belongs to a row the advisor can see. One left behind by a filter
    // or a search would send a message to a client who is no longer on screen.
    const selected = remindable.filter((r) => selectedIds.has(r.id))
    const statusCount = (status: string) => (status === "all" ? initialRenewals.length : initialRenewals.filter((r) => r.status === status).length)
    useEffect(() => { setSelectedIds(new Set()) }, [statusFilter, timeframe, query])
    const [outcomeModal, setOutcomeModal] = useState<RenewalView | null>(null)
    // The outcome modal was a bare overlay: no trap, no Escape, no dialog role.
    const renewDialogRef = useDialog<HTMLDivElement>(() => setOutcomeModal(null), Boolean(outcomeModal))
    const renewTitleId = useId()
    const [outcomeChoice, setOutcomeChoice] = useState<OutcomeType | null>(null)
    const [outcomeNotes, setOutcomeNotes] = useState("")
    const [isSaving, setIsSaving] = useState(false)
    const [isSending, setIsSending] = useState(false)

    const handleOutcomeSave = async () => {
        if (!outcomeModal || !outcomeChoice) return
        setIsSaving(true)
        try {
            const result = await updateRenewalOutcome(outcomeModal.id, {
                outcome: outcomeChoice,
                notes: outcomeNotes || undefined,
            })

            if (!result.success) {
                toast.error(result.error === "ALREADY_RECORDED" ? t.alreadyRecorded : t.actionFailed)
                if (result.error === "ALREADY_RECORDED") router.refresh()
                return
            }

            // A policy that ended leaves its risk behind: lead to the decision about it.
            const plan = `/customers/${outcomeModal.customerId}/risk`
            if (isLost(outcomeChoice)) toast.success(stakesCopy.recorded, { duration: 10_000, action: { label: stakesCopy.plan, onClick: () => router.push(plan) } })
            else toast.success(t.outcomeRecorded)
            setOutcomeModal(null)
            setOutcomeNotes("")
            router.refresh()
        } catch {
            // A transport failure used to skip setIsSaving(false) entirely,
            // pinning the modal on "Saving…" with the outcome unrecorded.
            toast.error(t.actionFailed)
        } finally {
            setIsSaving(false)
        }
    }

    const handleBatchReminder = async () => {
        if (selected.length === 0) return
        setIsSending(true)
        try {
            const result = await sendBatchRenewalReminder(selected.map((r) => r.id))

            if (!result.success) {
                toast.error(result.error === "PLAN_REQUIRED" ? t.remindersNeedPlan : t.actionFailed)
                return
            }

            const skipped = result.skipped ? t.remindersSkipped.replace("{skipped}", String(result.skipped)) : undefined
            if (result.sent > 0) toast.success(t.remindersSent.replace("{sent}", String(result.sent)), { description: skipped })
            else toast.info(skipped ?? t.remindersSent.replace("{sent}", "0"))
            // Only clear the selection once the send is confirmed — clearing it
            // on a failure would leave the advisor unable to retry without
            // re-selecting every renewal.
            setSelectedIds(new Set())
            router.refresh()
        } catch {
            toast.error(t.actionFailed)
        } finally {
            setIsSending(false)
            setConfirmSend(false)
        }
    }

    const toggleSelect = (id: string) => {
        setSelectedIds((prev) => {
            const next = new Set(prev)
            if (next.has(id)) next.delete(id)
            else next.add(id)
            return next
        })
    }

    const toggleSelectAll = () => {
        setSelectedIds(selected.length === remindable.length ? new Set() : new Set(remindable.map((r) => r.id)))
    }

    // «5d» was hardcoded English on a Greek-default UI — and the countdown reached
    // 0 and 1, where a bare number is the wrong thing to read on the last day of
    // cover. (lint:i18n-changed only inspects CHANGED files, so a literal that
    // has always been here was never put in front of it.)
    const outcomeLabels: Record<OutcomeType, string> = {
        renewed_same_insurer: t.renewedSame,
        renewed_different_insurer: t.renewedDifferent,
        lapsed: t.lapsed,
        cancelled: t.cancelled,
    }

    const dayLabels = { today: t.expiresToday, tomorrow: t.expiresTomorrow, suffix: t.daysLeftSuffix }

    // Status pills on the status TOKENS, the state as a word: no palette
    // literals, no CSS uppercase (Greek capitals drop the tonos).
    const pill = "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-caption font-semibold"
    const getStatusBadge = (status: string, daysLeft: number) => {
        if (status === "completed") return (
            <span className={`${pill} bg-status-success-tint text-status-success`}>
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> {t.completed}
            </span>
        )
        if (status === "overdue" || status === "lapsed") return (
            <span className={`${pill} bg-status-danger-tint text-status-danger`}>
                <XCircle className="h-3 w-3" aria-hidden="true" /> {status === "overdue" ? t.overdue : t.lapsed}
            </span>
        )
        if (daysLeft <= 7) return (
            <span className={`${pill} bg-status-warning-tint text-status-warning`}>
                <AlertTriangle className="h-3 w-3" aria-hidden="true" /> {daysLeftLabel(daysLeft, dayLabels)}
            </span>
        )
        return (
            <span className={`${pill} bg-muted text-muted-foreground`}>
                <Clock className="h-3 w-3" aria-hidden="true" /> {daysLeftLabel(daysLeft, dayLabels)}
            </span>
        )
    }

    // Pinned to Athens via the shared helper: a bare toLocaleDateString resolves
    // against the runtime zone, so this rendered UTC on the server and Athens in
    // the browser for the same policy.
    const formatDate = (iso: string) =>
        formatDateShared(iso, language === "el" ? "el" : "en", { day: "2-digit", month: "short", year: "numeric" })

    return (
        <div className="pw-page-shell">
            <div className="mx-auto flex max-w-page-wide flex-col gap-4 px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8">
                {/* Header — what the screen is. The «PIPELINE» eyebrow is gone:
                    the heading carries its own weight. */}
                <div className="min-w-0">
                    <h1 className="text-h3 font-semibold tracking-tight text-foreground">{t.title}</h1>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t.subtitle}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                        <Link href="/renewals/review" prefetch={false} className="pw-primary-button">{reviewCopy[language].title}</Link>
                        <Link href={timeframe === "all" ? "/market-desk#benchmark" : "/market-desk?days=" + timeframe + "#renewal-planner"} prefetch={false} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary underline underline-offset-4">
                            <TrendingUp aria-hidden size={16} /> {t.intelligence} · Insurance Intelligence
                        </Link>
                    </div>
                </div>

                {/* Six fact tiles on the shared StatTile — the accent tints the
                    glyph only; the number stays in the text colour. */}
                {/* Last on a phone: six tiles pushed the first renewal off the screen. */}
                <div className="grid grid-cols-2 gap-3 max-md:order-last md:grid-cols-3 2xl:grid-cols-6">
                    <StatTile icon={CalendarClock} label={t.expiringThisWeek} value={stats.expiringThisWeek} accent="warning" />
                    <StatTile icon={Clock} label={t.expiringThisMonth} value={stats.expiringThisMonth} accent="brand" />
                    <StatTile icon={ShieldAlert} label={t.overdue} value={stats.overdue} accent="critical" />
                    <StatTile icon={CheckCircle2} label={t.completedThisMonth} value={stats.completedThisMonth} accent="positive" />
                    <StatTile icon={Euro} label={t.premiumAtRisk} value={formatTotalsCompact(stats.premiumAtRisk, language)} accent="warning" />
                    <StatTile icon={TrendingUp} label={t.totalTracked} value={stats.total} />
                </div>

                {/* Filters — the status switch on the segmented recipe, the
                    timeframe as a select, the batch action when rows are ticked. */}
                <div className="flex flex-wrap items-center gap-3">
                    <div className="pw-segmented pw-scroll-strip min-w-0" role="group" aria-label={t.filterBy}>
                        {["all", "pending", "overdue", "completed", "lapsed"].map((s) => (
                            <button
                                key={s}
                                type="button"
                                onClick={() => setStatusFilter(s)}
                                aria-pressed={statusFilter === s}
                                className="pw-segment"
                            >
                                {s === "all" ? t.all : s === "pending" ? t.pending : s === "overdue" ? t.overdue : s === "completed" ? t.completed : t.lapsed}
                                {statusCount(s) > 0 && <span className="font-medium tabular-nums">{statusCount(s)}</span>}
                            </button>
                        ))}
                    </div>

                    <div className="flex w-full items-center gap-2 lg:ml-auto lg:w-auto">
                        <ListSearch value={query} onChange={setQuery} label={t.search} className="min-w-0 flex-1 lg:w-72" />
                        <select
                            aria-label={gt.a11yLabels.timeframeFilter}
                            value={timeframe}
                            onChange={(e) => setTimeframe(e.target.value as typeof timeframe)}
                            className="pw-input pw-input-sm w-auto shrink-0"
                        >
                            <option value="all">{t.anyExpiry}</option>
                            <option value="7">7 {t.days}</option>
                            <option value="15">15 {t.days}</option>
                            <option value="30">30 {t.days}</option>
                            <option value="60">60 {t.days}</option>
                            <option value="90">90 {t.days}</option>
                        </select>

                    </div>
                </div>

                {canRemind && selected.length > 0 && (
                    <div className="pw-card pw-pad-tight sticky top-20 z-20 flex flex-wrap items-center justify-between gap-3 shadow-lg">
                        <p className="text-sm font-semibold tabular-nums text-foreground" role="status">{t.selected}: {selected.length}</p>
                        <button type="button" onClick={() => setConfirmSend(true)} disabled={isSending} className="pw-primary-button">
                            <Send className="h-4 w-4" aria-hidden="true" />
                            {t.sendBatchReminder}
                        </button>
                    </div>
                )}
                {!canRemind && initialRenewals.some(canBeReminded) && (
                    <p className="text-caption text-muted-foreground">
                        {t.remindersNeedPlan}{" "}
                        <Link href="/agent/pricing" className="inline-flex min-h-6 items-center font-semibold text-primary underline underline-offset-4 dark:text-mint">{t.seePlans}</Link>
                    </p>
                )}
                <ConfirmDialog
                    open={confirmSend}
                    onOpenChange={setConfirmSend}
                    title={selected.length === 1 ? t.confirmTitleOne : t.confirmTitle.replace("{count}", String(selected.length))}
                    description={t.confirmBody}
                    confirmLabel={t.sendReminder}
                    onConfirm={handleBatchReminder}
                />

                {/* Timeline Table */}
                {renewals.length === 0 ? (
                    stats.total === 0 ? (
                        <EmptyState
                            icon={CalendarClock}
                            headline={t.emptyHeadline}
                            description={t.emptyBenefit}
                            cta={{ label: t.emptyCta, href: "/customers" }}
                            previewLabel={t.emptyPreviewLabel}
                            preview={
                                <RenewalPreviewRow
                                    name={t.emptyExampleName}
                                    meta={t.emptyExampleMeta}
                                    daysLabel={t.emptyExampleDays}
                                />
                            }
                        />
                    ) : (
                        <EmptyState
                            icon={Filter}
                            headline={t.noRenewals}
                            description={t.noRenewalsDesc}
                            cta={{
                                label: gt.emptyStates.clearFilters,
                                onClick: () => { setStatusFilter("all"); setTimeframe("all"); setQuery("") },
                            }}
                        />
                    )
                ) : (
                    <div className="pw-card overflow-hidden">
                        <div className="pw-pad pb-0">
                            <CardHead
                                icon={CalendarClock}
                                title={t.title}
                                meta={<span className="tabular-nums">{renewals.length}</span>}
                            />
                            {/* thead is sr-only below lg, so the column headers cannot be used
                                on a phone — this drives the same sort state. */}
                            <MobileSortControl
                                sort={sort}
                                onSort={toggle}
                                onClear={() => setSort(null)}
                                columns={[{ key: "customer", label: t.customer }, { key: "insurer", label: t.insurer }, { key: "lob", label: t.lob }, { key: "premium", label: t.premium }, { key: "expires", label: t.expires }]}
                                label={t.sortLabel}
                                defaultLabel={t.defaultOrder}
                                className="mt-3"
                            />
                        </div>
                        <TableShell label={t.title}>
                            <table className="pw-stacked-table pw-stacked-compact w-full text-sm">
                                <thead>
                                    <tr className="border-b border-border">
                                        <th className="px-4 py-3 text-left">
                                            {canRemind && remindable.length > 0 && <RowCheckbox
                                                label={t.selectAll}
                                                checked={selected.length > 0 && selected.length === remindable.length}
                                                onChange={toggleSelectAll}
                                            />}
                                        </th>
                                        <SortableColumn columnKey="customer" sort={sort} onSort={toggle} label={t.customer} align="left" />
                                        <SortableColumn columnKey="insurer" sort={sort} onSort={toggle} label={t.insurer} align="left" />
                                        <SortableColumn columnKey="lob" sort={sort} onSort={toggle} label={t.lob} align="left" />
                                        <SortableColumn columnKey="premium" sort={sort} onSort={toggle} label={t.premium} align="right" />
                                        <SortableColumn columnKey="expires" sort={sort} onSort={toggle} label={t.expires} align="center" />
                                        <th className="px-4 py-3 text-center text-caption font-semibold text-muted-foreground">{t.status}</th>
                                        <th className="px-4 py-3 text-right text-caption font-semibold text-muted-foreground">{t.actions}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visible.map((r) => {
                                        const isActionable = isOpen(r)
                                        return (
                                            <tr key={r.id} className="border-b border-border/60 transition-colors hover:bg-muted/40">
                                                <td data-cell="select" className="px-4 py-3">
                                                    {canRemind && canBeReminded(r) && (
                                                        <RowCheckbox
                                                            label={t.select.replace("{name}", r.customerName)}
                                                            checked={selectedIds.has(r.id)}
                                                            onChange={() => toggleSelect(r.id)}
                                                        />
                                                    )}
                                                </td>
                                                <td data-label={t.customer} data-cell="title" className="px-4 py-3">
                                                    <div>
                                                        <Link href={`/customers/${r.customerId}`} className="inline-flex min-h-6 items-center font-semibold text-foreground hover:underline">{r.customerName}</Link>
                                                        <div className="text-caption text-muted-foreground">{displayPolicyNumber(r.policyNumber)}</div>
                                                        {!!r.stakes?.length && <div className="mt-0.5 max-w-60 text-caption text-muted-foreground max-lg:max-w-none">{stakesCopy.stops.replace("{list}", r.stakes.map((s) => eventNames[s.event].name).join(", "))}</div>}
                                                    </div>
                                                </td>
                                                <td data-label={t.insurer} className="px-4 py-3 text-foreground">{displayInsurerName(r.insurerName)}</td>
                                                <td data-label={t.lob} className="px-4 py-3">
                                                    <span className="rounded-full bg-muted px-2 py-0.5 text-caption font-medium text-foreground">
                                                        {normalizeBranch(r.lineOfBusiness).label[language]}
                                                    </span>
                                                </td>
                                                <td data-label={t.premium} className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">
                                                    {r.premiumAmount != null && r.premiumCurrency ? formatCurrency(r.premiumAmount, language, { currency: r.premiumCurrency, decimals: 2 }) : "—"}
                                                </td>
                                                <td data-label={t.expires} className="px-4 py-3 text-center text-muted-foreground">
                                                    {formatDate(r.policyEndDate)}
                                                </td>
                                                <td data-label={t.status} className="px-4 py-3 text-center">
                                                    {getStatusBadge(r.status, r.daysBeforeExpiry)}
                                                    {/* MEDIC renewal-actionable gate (§H): ready = real-date
                                                        window + active customer-accepted relationship; a
                                                        missing connection is the one hole worth flagging.
                                                        Suppressed rows (completed/renewed) show nothing. */}
                                                    {r.readiness.ready && (
                                                        <span className="mt-1 block text-caption font-semibold text-primary dark:text-mint">
                                                            {t.readyToContact}
                                                        </span>
                                                    )}
                                                    {!r.readiness.ready && r.readiness.missing.includes('consent_to_contact') && (
                                                        <span className="mt-1 block text-caption text-muted-foreground">
                                                            {t.noActiveConnection}
                                                        </span>
                                                    )}
                                                    {isActionable && r.lastReminderAt && (
                                                        <span className="mt-1 block text-caption text-muted-foreground">
                                                            {t.reminded.replace("{date}", formatDate(r.lastReminderAt))}
                                                        </span>
                                                    )}
                                                </td>
                                                <td data-label={t.actions} data-cell="action" className="px-4 py-3 text-right">
                                                    {isActionable && (
                                                        <span className="inline-flex items-center justify-end gap-1.5">
                                                        <ContactLink name={r.customerName} phone={r.customerPhone} email={r.customerEmail} />
                                                        <button
                                                            onClick={() => {
                                                                setOutcomeModal(r)
                                                                setOutcomeChoice(null)
                                                                setOutcomeNotes("")
                                                            }}
                                                            aria-label={`${t.markOutcome}: ${r.customerName}`}
                                                            className="pw-soft-button whitespace-nowrap"
                                                        >
                                                            {t.outcomeShort}
                                                        </button>
                                                        </span>
                                                    )}
                                                    {r.outcome && (
                                                        <span className="text-caption text-muted-foreground">
                                                            {outcomeLabels[r.outcome as OutcomeType] ?? t.completed}
                                                        </span>
                                                    )}
                                                    {isLost(r.outcome) && <Link href={`/customers/${r.customerId}/risk`} aria-label={`${stakesCopy.plan}: ${r.customerName}`} className="flex min-h-6 items-center justify-end text-caption font-semibold underline underline-offset-4">{stakesCopy.plan}</Link>}
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </TableShell>
                        <ShowMore {...more} className="p-4" />
                    </div>
                )}

                {/* Outcome Modal */}
                {outcomeModal && (
                    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                        <div ref={renewDialogRef} role="dialog" aria-modal="true" aria-labelledby={renewTitleId} tabIndex={-1} className="pw-card max-h-[calc(100dvh-2rem)] w-full max-w-md space-y-5 overflow-y-auto p-6 shadow-xl">
                            <h3 id={renewTitleId} className="text-title font-semibold text-foreground">
                                {t.markOutcome}
                            </h3>
                            <p className="text-sm text-muted-foreground"><span className="font-semibold text-foreground">{outcomeModal.customerName}</span> · {t.chooseOutcome}</p>

                            <div className="space-y-2">
                                {(Object.entries(outcomeLabels) as [OutcomeType, string][]).map(([value, label]) => (
                                    <label
                                        key={value}
                                        className={`pw-subcard flex min-h-11 cursor-pointer items-center gap-3 p-3 transition-colors ${
                                            outcomeChoice === value ? "ring-2 ring-primary" : "hover:bg-muted"
                                        }`}
                                    >
                                        <input
                                            type="radio"
                                            name="outcome"
                                            value={value}
                                            checked={outcomeChoice === value}
                                            onChange={() => setOutcomeChoice(value)}
                                            className="accent-primary"
                                        />
                                        <span className="text-sm font-semibold text-foreground">{label}</span>
                                    </label>
                                ))}
                            </div>

                            {isLost(outcomeChoice) && (
                                <div role="status" className="space-y-2 rounded-xl bg-status-warning-tint p-3.5 text-sm text-foreground">
                                    <p className="font-semibold">{stakesCopy.stopsTitle}</p>
                                    {outcomeModal.stakes?.length
                                        ? <ul className="space-y-1.5">{outcomeModal.stakes.map((s) => (
                                            <li key={s.event}>{eventNames[s.event].name}{s.cap !== null && ` ${stakesCopy.upTo.replace("{amount}", formatCurrency(s.cap, language))}`}
                                                {s.elsewhere !== null && <span className="block text-caption">{s.elsewhere ? stakesCopy.other : stakesCopy.alone}</span>}</li>
                                        ))}</ul>
                                        : <p>{stakesCopy.unknown}</p>}
                                    <p className="text-caption">{stakesCopy.next}</p>
                                </div>
                            )}

                            <div>
                                {/* Was a sibling <label> with no htmlFor, so the
                                    textarea had no accessible name — on the field
                                    that records WHY a renewal lapsed. */}
                                <label htmlFor="renewal-outcome-notes" className="text-caption font-medium text-muted-foreground">{t.notes}</label>
                                <textarea
                                    id="renewal-outcome-notes"
                                    value={outcomeNotes}
                                    onChange={(e) => setOutcomeNotes(e.target.value)}
                                    rows={2}
                                    className="pw-input mt-1 resize-none"
                                />
                            </div>

                            <p className="text-caption text-muted-foreground">{canBeReminded(outcomeModal) ? t.clientIsTold : t.clientNotTold}</p>
                            <div className="flex gap-3">
                                <button
                                    onClick={() => setOutcomeModal(null)}
                                    className="pw-soft-button flex-1"
                                >
                                    {t.cancel}
                                </button>
                                <button
                                    onClick={handleOutcomeSave}
                                    disabled={isSaving || !outcomeChoice}
                                    aria-busy={isSaving}
                                    className="pw-primary-button flex-1"
                                >
                                    {isSaving ? gt.common.loading : t.save}
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    )
}
