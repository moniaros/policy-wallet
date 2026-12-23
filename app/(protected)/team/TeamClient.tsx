"use client"

import Link from "next/link"
import { teamCopy as copy } from "@/lib/i18n/team"
import { useId, useMemo, useRef, useState } from "react"
import { useLanguage } from "@/contexts/LanguageContext"
import { branchLabel } from "@/lib/insurance/taxonomy"
import { EmptyState } from "@/components/ui/EmptyState"
import { CardHead } from "@/components/dashboard/home/CardHead"
import { StatGrid, StatTile } from "@/components/ui/StatTile"
import {
    Users, UserPlus, Crown, Shield, User, ArrowRightLeft,
    TrendingUp, Euro, Briefcase, Building2, MoreVertical,
    X, AlertCircle, Loader2
} from "lucide-react"
import type { TeamOverview } from "@/lib/services/team.service"
import { TableShell } from "@/components/ui/TableShell"
import { SortableColumn, MobileSortControl, useTableSort, applySort } from "@/components/ui/SortableColumn"
import {
    createAgencyAction, inviteMemberAction, removeMemberAction,
    updateRoleAction, acceptInviteAction, declineInviteAction, leaveTeamAction,
    getMemberClientsAction, transferCustomerAction
} from "./actions"
import { ConfirmDialog } from "@/components/ui/ConfirmDialog"
import { toast } from "sonner"
import { resolveLocale } from "@/lib/i18n/format"


interface PendingInvite {
    tenantName: string
    role: "owner" | "manager" | "member"
    invitedByName: string | null
}

/** The sentence for a refusal; anything unexpected reads as «try again». */
const errorText = (t: typeof copy.en, error?: string) =>
    error === "UPGRADE_REQUIRED" ? t.upgradeRequired : t.errors[error as keyof typeof t.errors] ?? t.actionFailed

interface PipelineItem {
    id: string
    status: string
    lineOfBusiness: string | null
    estimatedPremium: number | null
    wonPremium: number | null
    customerName: string
    agentName: string
    agentId: string
    agentPhoto: string | null
    updatedAt: string
    notes: string | null
}

interface Props {
    team: TeamOverview | null
    pipeline: PipelineItem[]
    canCreateAgency?: boolean
    /** An invitation waiting for this advisor's answer. */
    invite?: PendingInvite | null
    viewerId?: string
}

type TeamSortKey = "customer" | "agent" | "lob" | "status" | "value"

// State pills on the status TOKENS, the state as a word: no palette literals,
// no CSS uppercase (Greek capitals drop the tonos).
const pill = "inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-caption font-semibold"

export function TeamClient({ team, pipeline, canCreateAgency = false, invite = null, viewerId }: Props) {
    const { language } = useLanguage()
    const t = copy[language === "el" ? "el" : "en"]

    const fmt = (n: number) =>
        new Intl.NumberFormat(resolveLocale(language), {
            style: "currency",
            currency: "EUR",
            minimumFractionDigits: 0,
            maximumFractionDigits: 0,
        }).format(n)

    if (!team) {
        if (invite) return <InviteView t={t} invite={invite} />
        return <CreateAgencyView t={t} canCreate={canCreateAgency} />
    }


    return (
        <div className="pw-page-shell">
            <div className="mx-auto max-w-page-wide space-y-4 px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8">
                {/* Header — what the screen is. The «ΠΡΑΚΤΟΡΕΙΟ» eyebrow is gone:
                    the heading carries its own weight, and CSS uppercase strips
                    the tonos off Greek. */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <h1 className="text-h3 font-semibold tracking-tight text-foreground">{team.tenantName}</h1>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t.subtitle}</p>
                    <p className="mt-2 text-sm text-muted-foreground">{t.role}: {t[team.viewerRole]}</p>
                </div>
                {team.viewerRole !== "owner" && <LeaveTeam t={t} teamName={team.tenantName} />}
                </div>

                {/* Four fact tiles on the shared StatTile — the accent tints the
                    glyph only; the number stays in the text colour. The local
                    StatCard this page carried was a second implementation of it. */}
                <StatGrid>
                    <StatTile icon={Users} label={t.totalMembers} value={team.stats.totalMembers} accent="brand" />
                    <StatTile icon={Briefcase} label={t.totalCustomers} value={team.stats.totalCustomers} />
                    <StatTile icon={TrendingUp} label={team.revenueScope === "own" ? t.ownPipeline : t.totalPipeline} value={fmt(team.stats.totalPipeline)} />
                    <StatTile icon={Euro} label={team.revenueScope === "own" ? t.ownWon : t.totalWon} value={fmt(team.stats.totalWon)} accent="positive" />
                </StatGrid>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                    {/* Team Members */}
                    <div className="lg:col-span-1">
                        <MembersPanel team={team} t={t} fmt={fmt} viewerId={viewerId} />
                    </div>

                    {/* Shared Pipeline */}
                    <div className="lg:col-span-2">
                        <PipelinePanel pipeline={pipeline} team={team} t={t} fmt={fmt} />
                    </div>
                </div>
            </div>
        </div>
    )
}

// ── Sub-components ──

function LeaveTeam({ t, teamName }: { t: typeof copy.en; teamName: string }) {
    const [open, setOpen] = useState(false)
    const leave = async () => {
        const result = await leaveTeamAction().catch(() => ({ error: "FAILED" }))
        if (result.error) toast.error(errorText(t, result.error))
        else setOpen(false)
    }
    return (
        <>
            <button type="button" onClick={() => setOpen(true)} className="pw-soft-button">{t.leave}</button>
            <ConfirmDialog open={open} onOpenChange={setOpen} title={t.leaveTitle.replace("{team}", teamName)} description={t.leaveBody} confirmLabel={t.leave} destructive onConfirm={leave} />
        </>
    )
}

/** Joining opens this advisor's book to the team's managers, so it says so before the button. */
function InviteView({ t, invite }: { t: typeof copy.en; invite: PendingInvite }) {
    const { t: gt } = useLanguage()
    const [accepting, setAccepting] = useState(false)
    const [declining, setDeclining] = useState(false)
    const [error, setError] = useState("")
    const answer = async (action: () => Promise<{ error?: string }>) => {
        setError("")
        const result = await action().catch(() => ({ error: "FAILED" }))
        if (result.error) setError(errorText(t, result.error))
        setDeclining(false)
    }
    const role = t[invite.role]
    return (
        <div className="pw-page-shell">
            <div className="mx-auto max-w-lg px-4 pb-10 pt-6 sm:px-6 lg:pt-8">
                <section className="pw-card pw-pad-roomy">
                    <h1 className="text-h3 font-semibold tracking-tight text-foreground">{t.inviteTitle.replace("{team}", invite.tenantName)}</h1>
                    <p className="mt-2 text-sm text-foreground">
                        {invite.invitedByName
                            ? t.inviteFrom.replace("{name}", invite.invitedByName).replace("{role}", role)
                            : t.inviteAs.replace("{role}", role)}
                    </p>
                    <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{t.inviteMeans}</p>
                    {error && <p role="alert" className="mt-4 text-sm font-semibold text-status-danger">{error}</p>}
                    <div className="mt-6 flex gap-3">
                        <button type="button" onClick={() => setDeclining(true)} disabled={accepting} className="pw-soft-button flex-1">{t.decline}</button>
                        <button
                            type="button"
                            onClick={async () => { setAccepting(true); await answer(acceptInviteAction); setAccepting(false) }}
                            disabled={accepting}
                            aria-busy={accepting}
                            className="pw-primary-button flex-1"
                        >
                            {accepting ? gt.common.loading : t.accept}
                        </button>
                    </div>
                </section>
                <ConfirmDialog open={declining} onOpenChange={setDeclining} title={t.declineTitle} description={t.declineBody} confirmLabel={t.decline} onConfirm={() => answer(declineInviteAction)} />
            </div>
        </div>
    )
}

function MembersPanel({ team, t, fmt, viewerId }: { viewerId?: string; team: TeamOverview; t: typeof copy.en; fmt: (n: number) => string }) {
    const { t: gt } = useLanguage()
    const headingId = useId()
    const [showInvite, setShowInvite] = useState(false)
    const [inviteEmail, setInviteEmail] = useState("")
    const [inviteRole, setInviteRole] = useState<"member" | "manager">("member")
    const [inviteLoading, setInviteLoading] = useState(false)
    const [inviteError, setInviteError] = useState("")
    const [menuOpen, setMenuOpen] = useState<string | null>(null)
    // Which member row has a role change / removal in flight. Both are
    // destructive server actions with no optimistic UI, so without this the
    // menu sat inert after the click and a second click fired them twice.
    const [memberError, setMemberError] = useState("")
    const [confirming, setConfirming] = useState<{ member: TeamOverview["members"][number]; action: "remove" | "role" } | null>(null)
    const [memberBusy, setMemberBusy] = useState<string | null>(null)

    /** Runs a member mutation with a busy guard and a surfaced failure. */
    const runMemberAction = async (userId: string, action: () => Promise<{ error?: string; success?: boolean }>) => {
        if (memberBusy) return
        setMemberBusy(userId)
        setMemberError("")
        try {
            const result = await action()
            if (result.error) {
                setMemberError(errorText(t, result.error))
                return
            }
            setMenuOpen(null)
        } catch {
            setMemberError(t.actionFailed)
        } finally {
            setConfirming(null)
            setMemberBusy(null)
        }
    }

    const handleInvite = async () => {
        if (!inviteEmail.trim()) return
        setInviteLoading(true)
        setInviteError("")
        try {
            const result = await inviteMemberAction(inviteEmail, inviteRole)
            if (result.error) {
                setInviteError(errorText(t, result.error))
            } else {
                toast.success(t.inviteSent)
                setInviteEmail("")
                setShowInvite(false)
            }
        } catch {
            setInviteError(t.actionFailed)
        } finally {
            setInviteLoading(false)
        }
    }

    const roleLabel = (role: string) => {
        if (role === "owner") return t.owner
        if (role === "manager") return t.manager
        return t.member
    }

    // The role was shown only as an unlabelled icon — a screen reader announced
    // nothing and a sighted user had to guess (is Crown owner? Shield manager?).
    // Carry the localised role label as the icon's accessible name + a hover
    // tooltip; the inner SVG is decorative once the wrapper names the role.
    const roleIcon = (role: string) => {
        const label = roleLabel(role)
        const icon =
            role === "owner" ? <Crown className="h-3.5 w-3.5 text-primary dark:text-mint" aria-hidden="true" />
                : role === "manager" ? <Shield className="h-3.5 w-3.5 text-primary dark:text-mint" aria-hidden="true" />
                    : <User className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
        return <span role="img" aria-label={label} title={label} className="inline-flex">{icon}</span>
    }

    const statusBadge = (status: string) => {
        if (status === "invited") return <span className={`${pill} bg-status-warning-tint text-status-warning`}>{t.invited}</span>
        if (status === "suspended") return <span className={`${pill} bg-status-danger-tint text-status-danger`}>{t.suspended}</span>
        return null
    }

    return (
        <section className="pw-card pw-pad" aria-labelledby={headingId}>
            <CardHead
                icon={Users}
                title={t.members}
                id={headingId}
                meta={
                    team.viewerRole !== "member" ? <button
                        type="button"
                        onClick={() => setShowInvite(!showInvite)}
                        aria-expanded={showInvite}
                        className="pw-soft-button"
                    >
                        <UserPlus className="h-4 w-4" aria-hidden="true" />
                        {t.invite}
                    </button> : undefined
                }
            />

            {memberError && <p role="alert" className="mt-3 text-sm text-status-danger">{memberError}</p>}

            {/* Invite form — a sub-card inside the card. */}
            {showInvite && (
                <form className="pw-subcard mt-4 space-y-3 p-3 sm:p-4" onSubmit={(event) => { event.preventDefault(); void handleInvite() }}>
                    <input
                        type="email"
                        required
                        autoFocus
                        aria-label={t.email}
                        placeholder={t.email}
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        className="pw-input pw-input-sm"
                    />
                    <p className="text-caption text-muted-foreground">{t.inviteHint}</p>
                    <select
                        aria-label={t.role}
                        value={inviteRole}
                        onChange={(e) => setInviteRole(e.target.value as "member" | "manager")}
                        className="pw-input pw-input-sm"
                    >
                        <option value="member">{t.member}</option>
                        {team.viewerRole === "owner" && <option value="manager">{t.manager}</option>}
                    </select>
                    {inviteError && (
                        <p role="alert" className="flex items-center gap-1 text-caption font-semibold text-status-danger">
                            <AlertCircle className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" /> {inviteError}
                        </p>
                    )}
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={() => setShowInvite(false)}
                            className="pw-soft-button flex-1"
                        >
                            {t.cancel}
                        </button>
                        <button
                            type="submit"
                            disabled={inviteLoading || !inviteEmail}
                            aria-busy={inviteLoading}
                            className="pw-primary-button flex-1"
                        >
                            {inviteLoading ? gt.common.loading : t.invite}
                        </button>
                    </div>
                </form>
            )}

            {/* Members list — each member a sub-card row: avatar · name with the
                role glyph and state pill · facts as a caption · the row menu. */}
            <ul className="mt-4 space-y-2">
                {team.members.map((m) => (
                    <li key={m.id} className="pw-subcard relative flex min-h-11 items-center gap-3 p-3">
                        {m.photoUrl ? (
                            <img src={m.photoUrl} alt={m.name} className="h-10 w-10 shrink-0 rounded-full object-cover" />
                        ) : (
                            <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary-soft text-sm font-semibold text-primary dark:text-mint">
                                {m.name.charAt(0)}
                            </span>
                        )}
                        <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <p className="truncate text-sm font-semibold text-foreground">{m.name}</p>
                                {roleIcon(m.role)}
                                {statusBadge(m.status)}
                            </div>
                            <div className="mt-0.5 flex items-center gap-3 text-caption text-muted-foreground">
                                <span>
                                    {m.customerCount} {t.customers}
                                </span>
                                <span className="font-semibold tabular-nums text-foreground">
                                    {m.revenueVisible ? fmt(m.wonValue) : t.hiddenRevenue}
                                </span>
                            </div>
                        </div>
                        {m.role !== "owner" && m.userId !== viewerId && (team.viewerRole === "owner" || (team.viewerRole === "manager" && m.role === "member")) && (
                            <button
                                type="button"
                                onClick={() => setMenuOpen(menuOpen === m.id ? null : m.id)}
                                aria-label={`${gt.common.actions}: ${m.name}`}
                                aria-expanded={menuOpen === m.id}
                                className="pw-soft-button h-11 w-11 shrink-0 px-0"
                            >
                                <MoreVertical className="h-4 w-4" aria-hidden="true" />
                            </button>
                        )}

                        {/* Context menu — a floating surface, so its shadow answers
                            to state rather than resting on a card. */}
                        {menuOpen === m.id && (
                            <div className="absolute right-0 top-full z-10 mt-1 w-48 rounded-2xl border border-border bg-card p-1 shadow-xl">
                                {team.viewerRole === "owner" && <button
                                    type="button"
                                    onClick={() => setConfirming({ member: m, action: "role" })}
                                    disabled={memberBusy === m.userId}
                                    className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    {memberBusy === m.userId ? (
                                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                    ) : (
                                        <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
                                    )}
                                    {m.role === "manager" ? t.makeMember : t.makeManager}
                                </button>}
                                <button
                                    type="button"
                                    onClick={() => setConfirming({ member: m, action: "remove" })}
                                    disabled={memberBusy === m.userId}
                                    className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-medium text-status-danger transition-colors hover:bg-status-danger-tint disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    {memberBusy === m.userId ? (
                                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                    ) : (
                                        <X className="h-4 w-4" aria-hidden="true" />
                                    )}
                                    {m.status === "invited" ? t.withdraw : t.remove}
                                </button>
                            </div>
                        )}
                    </li>
                ))}
            </ul>
            <MoveClient team={team} t={t} />
            {confirming && (() => {
                const { member, action } = confirming
                const invited = member.status === "invited"
                const nextRole = member.role === "manager" ? "member" as const : "manager" as const
                const [title, body, label] = action === "role"
                    ? nextRole === "manager" ? [t.managerTitle, t.managerBody, t.makeManager] : [t.memberTitle, t.memberBody, t.makeMember]
                    : invited ? [t.withdrawTitle, t.withdrawBody, t.withdraw] : [t.removeTitle, t.removeBody, t.remove]
                return (
                    <ConfirmDialog
                        open
                        onOpenChange={(open) => { if (!open) setConfirming(null) }}
                        title={title.replace("{name}", member.name)}
                        description={body}
                        confirmLabel={label}
                        destructive={action === "remove"}
                        onConfirm={() => runMemberAction(member.userId, () => action === "remove" ? removeMemberAction(member.userId) : updateRoleAction(member.userId, nextRole))}
                    />
                )
            })()}
        </section>
    )
}

/** Moving a client changes who may see their policies, so every effect is listed before the button. */
function MoveClient({ team, t }: { team: TeamOverview; t: typeof copy.en }) {
    const { t: gt } = useLanguage()
    const id = useId()
    const advisors = team.members.filter((m) => m.status === "active")
    const [open, setOpen] = useState(false)
    const [from, setFrom] = useState("")
    const [clients, setClients] = useState<{ id: string; name: string }[] | null>(null)
    const [client, setClient] = useState("")
    const [to, setTo] = useState("")
    const [error, setError] = useState("")
    // The answer for an advisor chosen earlier must not fill the list of a later one.
    const asked = useRef("")

    const chooseFrom = async (advisor: string) => {
        asked.current = advisor
        setFrom(advisor)
        setClients(null)
        setClient("")
        setError("")
        if (to === advisor) setTo("")
        if (!advisor) return
        const result: { clients?: { id: string; name: string }[]; error?: string } =
            await getMemberClientsAction(advisor).catch(() => ({ error: "FAILED" }))
        if (asked.current !== advisor) return
        if (result.clients) setClients(result.clients)
        else setError(errorText(t, result.error))
    }

    const start = () => {
        setOpen(true)
        setTo("")
        void chooseFrom("")
    }

    const move = async () => {
        setError("")
        const result = await transferCustomerAction(client, to).catch(() => ({ error: "FAILED" }))
        if (result.error) return setError(errorText(t, result.error))
        toast.success(t.transferred
            .replace("{client}", clients?.find((c) => c.id === client)?.name ?? "")
            .replace("{advisor}", advisors.find((m) => m.userId === to)?.name ?? ""))
        setOpen(false)
    }

    if (team.viewerRole === "member" || advisors.length < 2) return null

    const field = "mt-1 pw-input pw-input-sm w-full"
    const label = "block text-caption font-semibold text-foreground"
    return (
        <>
            <button type="button" onClick={start} className="pw-soft-button mt-4 w-full">
                <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
                {t.transferCustomer}
            </button>
            <ConfirmDialog
                open={open}
                onOpenChange={setOpen}
                title={t.transferCustomer}
                description={t.transferIntro}
                consequences={t.transferEffects}
                confirmLabel={t.transfer}
                confirmDisabled={!client || !to}
                onConfirm={move}
            >
                <div className="space-y-3">
                    <div>
                        <label htmlFor={`${id}-from`} className={label}>{t.transferFrom}</label>
                        <select id={`${id}-from`} value={from} onChange={(e) => void chooseFrom(e.target.value)} className={field}>
                            <option value="">{t.choose}</option>
                            {advisors.map((m) => <option key={m.userId} value={m.userId}>{m.name} ({m.customerCount})</option>)}
                        </select>
                    </div>
                    <div>
                        <label htmlFor={`${id}-client`} className={label}>{t.transferClient}</label>
                        <select id={`${id}-client`} value={client} onChange={(e) => setClient(e.target.value)} disabled={!clients?.length} className={field}>
                            <option value="">{from && !clients && !error ? gt.common.loading : t.choose}</option>
                            {clients?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                        {clients?.length === 0 && <p role="status" className="mt-1 text-caption text-muted-foreground">{t.noClients}</p>}
                    </div>
                    <div>
                        <label htmlFor={`${id}-to`} className={label}>{t.transferTo}</label>
                        <select id={`${id}-to`} value={to} onChange={(e) => setTo(e.target.value)} className={field}>
                            <option value="">{t.choose}</option>
                            {advisors.filter((m) => m.userId !== from).map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
                        </select>
                    </div>
                    {error && <p role="alert" className="text-sm font-semibold text-status-danger">{error}</p>}
                </div>
            </ConfirmDialog>
        </>
    )
}

function PipelinePanel({ pipeline, team, t, fmt }: {
    pipeline: PipelineItem[]
    team: TeamOverview
    t: typeof copy.en
    fmt: (n: number) => string
}) {
    const headingId = useId()
    // Stage and line labels come from the dictionary and the taxonomy — a raw
    // `won` / `motor_liability` slug is not a word a customer-facing table shows.
    const { t: gt, language } = useLanguage()
    const stageLabel = gt.agentPages.opportunities.status as Record<string, string>
    const { sort, toggle, setSort } = useTableSort<TeamSortKey>()
    const sortedPipeline = useMemo(
        () => applySort<PipelineItem, TeamSortKey>(pipeline, sort, {
            customer: (r) => r.customerName,
            agent: (r) => r.agentName,
            lob: (r) => r.lineOfBusiness,
            status: (r) => r.status,
            // The value column shows won premium, falling back to estimated.
            value: (r) => r.wonPremium ?? r.estimatedPremium,
        }),
        [pipeline, sort]
    )
    // Pipeline stage pills on the status TOKENS: info = in conversation,
    // warning = waiting on a quote, success = won, danger = lost, neutral = open.
    const statusTone: Record<string, string> = {
        open: "bg-muted text-foreground",
        contacted: "bg-status-info-tint text-status-info",
        quoted: "bg-status-warning-tint text-status-warning",
        won: "bg-status-success-tint text-status-success",
        lost: "bg-status-danger-tint text-status-danger",
    }
    const isEmpty = pipeline.length === 0

    return (
        <section className={`pw-card ${isEmpty ? "pw-pad" : "overflow-hidden"}`} aria-labelledby={headingId}>
            <div className={isEmpty ? undefined : "pw-pad pb-0"}>
                <CardHead
                    icon={TrendingUp}
                    title={team.revenueScope === "own" ? t.ownPipelineTitle : t.sharedPipeline}
                    id={headingId}
                    meta={isEmpty ? undefined : <span className="tabular-nums">{pipeline.length}</span>}
                />
                {/* thead is sr-only below lg, so the column headers cannot be used
                    on a phone — this drives the same sort state. */}
                {!isEmpty && (
                    <MobileSortControl
                        sort={sort}
                        onSort={toggle}
                        onClear={() => setSort(null)}
                        columns={[{ key: "customer", label: t.customer }, { key: "agent", label: t.agent }, { key: "lob", label: t.lob }, { key: "status", label: t.status }, { key: "value", label: t.value }]}
                        label={t.sortLabel}
                        defaultLabel={t.defaultOrder}
                        className="mt-3"
                    />
                )}
            </div>

            {isEmpty ? (
                <EmptyState
                    className="!border-0 !bg-transparent px-0 py-6 !shadow-none"
                    icon={TrendingUp}
                    headline={t.noOpps}
                    description={t.noOppsDesc}
                />
            ) : (
                <TableShell label={t.title}>
                    <table className="pw-stacked-table w-full text-sm">
                        <thead>
                            <tr className="border-b border-border">
                                <SortableColumn columnKey="customer" sort={sort} onSort={toggle} label={t.customer} align="left" />
                                <SortableColumn columnKey="agent" sort={sort} onSort={toggle} label={t.agent} align="left" />
                                <SortableColumn columnKey="lob" sort={sort} onSort={toggle} label={t.lob} align="left" />
                                <SortableColumn columnKey="status" sort={sort} onSort={toggle} label={t.status} align="left" />
                                <SortableColumn columnKey="value" sort={sort} onSort={toggle} label={t.value} align="right" />
                            </tr>
                        </thead>
                        <tbody>
                            {sortedPipeline.map((item) => (
                                <tr key={item.id} className="border-b border-border/60 transition-colors hover:bg-muted/40">
                                    <td data-label={t.customer} className="px-4 py-3 font-semibold text-foreground">{item.customerName}</td>
                                    <td data-label={t.agent} className="px-4 py-3">
                                        <div className="flex items-center gap-2">
                                            {item.agentPhoto ? (
                                                <img src={item.agentPhoto} alt="" className="h-6 w-6 rounded-full object-cover" />
                                            ) : (
                                                <span aria-hidden="true" className="grid h-6 w-6 place-items-center rounded-full bg-muted text-caption font-semibold text-foreground">
                                                    {item.agentName.charAt(0)}
                                                </span>
                                            )}
                                            <span className="text-sm text-muted-foreground">{item.agentName}</span>
                                        </div>
                                    </td>
                                    <td data-label={t.lob} className="px-4 py-3 text-muted-foreground">{item.lineOfBusiness ? branchLabel(item.lineOfBusiness, language === "en" ? "en" : "el") : "—"}</td>
                                    <td data-label={t.status} className="px-4 py-3">
                                        <span className={`${pill} ${statusTone[item.status] || statusTone.open}`}>
                                            {stageLabel[item.status] ?? item.status}
                                        </span>
                                    </td>
                                    <td data-label={t.value} className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">
                                        {item.estimatedPremium ? fmt(item.wonPremium || item.estimatedPremium) : "—"}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </TableShell>
            )}
        </section>
    )
}

function CreateAgencyView({ t, canCreate }: { t: typeof copy.en; canCreate: boolean }) {
    const { t: gt } = useLanguage()
    const [name, setName] = useState("")
    const [website, setWebsite] = useState("")
    const [phone, setPhone] = useState("")
    const [address, setAddress] = useState("")
    const [taxId, setTaxId] = useState("")
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState("")

    const handleCreate = async () => {
        if (!name.trim()) return
        setLoading(true)
        setError("")
        try {
            const result = await createAgencyAction({ name, website, phone, address, taxId })
            if (result.error) setError(errorText(t, result.error))
        } catch {
            setError(t.actionFailed)
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="pw-page-shell">
            <div className="mx-auto max-w-lg px-4 pb-10 pt-6 sm:px-6 lg:pt-8">
                <section className="pw-card pw-pad-roomy text-center">
                    <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-primary-soft">
                        <Building2 className="h-7 w-7 text-primary dark:text-mint" aria-hidden="true" />
                    </div>
                    {/* This branch is a whole PAGE, not a card inside one — it is
                        what an agent or admin without a team lands on. Its title
                        was an <h2>, so the route rendered no <h1> at all and a
                        screen-reader user had nothing naming the page. */}
                    <h1 className="mt-5 text-h3 font-semibold tracking-tight text-foreground">
                        {t.noTeam}
                    </h1>
                    <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
                        {t.noTeamDesc}
                    </p>

                    {!canCreate && <div className="mt-6 space-y-3"><p className="text-sm text-muted-foreground">{t.creationRequirement}</p><Link className="pw-primary-button" href="/agent/pricing">{t.viewPlans}</Link></div>}
                    {canCreate && <div className="mt-8 space-y-3 text-left">
                        <div>
                            <label htmlFor="team-name" className="mb-1.5 block text-caption font-medium text-muted-foreground">{t.agencyName} *</label>
                            <input id="team-name"
                                type="text"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                className="pw-input"
                                placeholder={t.agencyName}
                            />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label htmlFor="team-phone" className="mb-1.5 block text-caption font-medium text-muted-foreground">{t.phone}</label>
                                <input
                                    id="team-phone"
                                    type="tel"
                                    value={phone}
                                    onChange={(e) => setPhone(e.target.value)}
                                    className="pw-input"
                                />
                            </div>
                            <div>
                                <label htmlFor="team-taxId" className="mb-1.5 block text-caption font-medium text-muted-foreground">{t.taxId}</label>
                                <input
                                    id="team-taxId"
                                    type="text"
                                    value={taxId}
                                    onChange={(e) => setTaxId(e.target.value)}
                                    className="pw-input"
                                />
                            </div>
                        </div>
                        <div>
                            <label htmlFor="team-website" className="mb-1.5 block text-caption font-medium text-muted-foreground">{t.website}</label>
                            <input
                                    id="team-website"
                                type="url"
                                value={website}
                                onChange={(e) => setWebsite(e.target.value)}
                                className="pw-input"
                            />
                        </div>
                        <div>
                            <label htmlFor="team-address" className="mb-1.5 block text-caption font-medium text-muted-foreground">{t.address}</label>
                            <input
                                    id="team-address"
                                type="text"
                                value={address}
                                onChange={(e) => setAddress(e.target.value)}
                                className="pw-input"
                            />
                        </div>
                    </div>}

                    {error && (
                        <p role="alert" className="mt-4 flex items-center justify-center gap-1 text-caption font-semibold text-status-danger">
                            <AlertCircle className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" /> {error}
                        </p>
                    )}

                    {canCreate && <button
                        type="button"
                        onClick={handleCreate}
                        disabled={loading || !name.trim()}
                        aria-busy={loading}
                        className="pw-primary-button mt-6 w-full"
                    >
                        {loading ? gt.common.loading : t.createAgency}
                    </button>}
                </section>
            </div>
        </div>
    )
}
