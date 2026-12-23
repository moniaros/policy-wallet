"use client"

import { formatDate } from "@/lib/i18n/format"
import { useState, useEffect, useRef } from "react"
import { cancelShareInvite, sharePolicy, revokeShare } from "@/app/(protected)/wallet/actions"
import { toast } from "sonner"
import { useRouter } from "next/navigation"
import { useLanguage } from "@/contexts/LanguageContext"
import { trackJourneyEvent } from "@/lib/journey/funnel"
import { Users, UserPlus, Mail, Shield, Clock, CheckCircle2, Copy, Trash2, Eye, Edit3, AlertCircle } from "lucide-react"
import { mapWalletErrorToMessage } from "@/lib/i18n/wallet-error"
import { Modal } from "@/components/ui/Modal"
import { displayPersonName } from '@/lib/wallet/policy-identity'

export interface Share {
    id: string
    email: string
    name: string | null
    image: string | null
    grantedAt: string | null
    permissions?: "view" | "edit" | "manage"
}

/** An invitation nobody has answered yet: a link that works, and no access. */
export interface PendingShare {
    id: string
    email: string
    expiresAt: string
    permissions: "view" | "edit"
}

const MANAGE_BADGE_COPY = {
    el: "Διαχειρίζεται το ασφαλιστήριο",
    en: "Manages this policy",
} as const

interface CollaborationPanelProps {
    policyId: string
    policyNumber: string
    canInvite?: boolean
    shareRequest?: number
    initialShares: Share[]
    pendingShares?: PendingShare[]
    isOwner: boolean
}

const DEFAULT_WALLET_COPY = {
    invitationCreated: "Invitation sent.",
    invitationSentTo: "We sent the invitation to {email}",
    invitationSentHint: "If it does not arrive, you can send the link yourself.",
    pendingInvitations: "Waiting for an answer",
    invitationExpires: "No access yet. The invitation expires on {date}.",
    cancelInvitation: "Cancel invitation",
    cancelInvitationNote: "The link that was sent will stop working.",
    invitationCancelled: "Invitation cancelled.",
    invitationEmailFailed: "Email not delivered — copy the link below and share it yourself.",
    policyShared: "Policy shared successfully.",
    linkCopied: "Link copied.",
    revokeAccess: "Revoke access?",
    accessRevoked: "Access revoked.",
    invitationLinkCreated: "Invitation Link Created",
    accessGrantedTo: "Access Granted To",
    revoke: "Revoke",
    collaboration: {
        title: "Collaboration",
        notSharedYet: "Not shared yet",
        emptyDescription: "Invite collaborators to manage this policy together.",
        collaboratorSingular: "collaborator",
        collaboratorPlural: "collaborators",
        invite: "Invite",
        inviteCollaborator: "Invite Collaborator",
        collaboratorEmail: "Collaborator Email",
        collaboratorEmailPlaceholder: "agent@example.com",
        permissions: "Permissions",
        viewOnly: "View Only",
        readOnlyAccess: "Sees the policy and its documents",
        canEdit: "Can Edit",
        fullManagement: "Corrects details, adds documents",
        permissionsDeleteNote:
            "Neither option allows deleting the policy — only you can do that, and you can revoke access at any time.",
        cancel: "Cancel",
        sending: "Sending...",
        sendInvite: "Send Invite",
        minutesAgo: "{count}m ago",
        hoursAgo: "{count}h ago",
        daysAgo: "{count}d ago",
        agent: "Advisor",
        footerInfo: "Collaborators can access this policy based on granted permissions.",
    },
} as const

export function CollaborationPanel({ policyId, policyNumber: _policyNumber, initialShares, pendingShares = [], isOwner, canInvite = true, shareRequest = 0 }: CollaborationPanelProps) {
    const { t, language } = useLanguage()
    const walletCopy = t.wallet ?? DEFAULT_WALLET_COPY
    const [revokingId, setRevokingId] = useState<string | null>(null)
    const [isRevoking, setIsRevoking] = useState(false)
    const copy = walletCopy.collaboration ?? DEFAULT_WALLET_COPY.collaboration
    const allowInvite = isOwner && canInvite
    const linkRef = useRef<HTMLInputElement>(null)
    const [error, setError] = useState("")
    const revokingShare = initialShares.find(share => share.id === revokingId)
    const revokingInvite = pendingShares.find(invite => invite.id === revokingId)
    const [shares, setShares] = useState<Share[]>(initialShares)
    const [email, setEmail] = useState("")
    /** Where the last invitation was emailed; null when only the link exists. */
    const [inviteSentTo, setInviteSentTo] = useState<string | null>(null)
    const [permissions, setPermissions] = useState<"view" | "edit">("view")
    const [loading, setLoading] = useState(false)
    const [inviteLink, setInviteLink] = useState<string | null>(null)
    const [showInviteForm, setShowInviteForm] = useState(false)

    useEffect(() => {
        if (shareRequest && allowInvite) setShowInviteForm(true)
    }, [shareRequest, allowInvite])

    useEffect(() => {
        if (!showInviteForm) return
        const input = document.getElementById("collaborator-email")
        input?.focus({ preventScroll: true })
        input?.scrollIntoView?.({ block: "center" })
    }, [showInviteForm, shareRequest])
    const router = useRouter()

    useEffect(() => {
        setShares(initialShares)
    }, [initialShares])

    const closeInvite = () => {
        setShowInviteForm(false)
        setEmail("")
        setPermissions("view")
        setError("")
    }

    const handleShare = async () => {
        if (loading || !allowInvite || !email.trim()) return
        setLoading(true)
        setError("")
        setInviteLink(null)
        try {
            const res = await sharePolicy(policyId, email.trim(), permissions)
            if (res.error) {
                setError(mapWalletErrorToMessage(res.error, t, "sharePolicy"))
                return
            }
            if (res.link) {
                setInviteLink(res.link)
                setInviteSentTo(res.emailDelivered === false ? null : email.trim())
                if (res.emailDelivered === false) {
                    toast.warning(walletCopy.invitationEmailFailed)
                } else {
                    toast.success(walletCopy.invitationCreated)
                }
                trackJourneyEvent("first_policy_shared", {
                    policy_id: policyId,
                    share_type: "agent_invite",
                })
            } else {
                toast.success(walletCopy.policyShared)
                trackJourneyEvent("first_policy_shared", {
                    policy_id: policyId,
                    share_type: "agent_existing",
                })
            }

            closeInvite()
            router.refresh()
        } catch {
            setError(mapWalletErrorToMessage("", t, "sharePolicy"))
        } finally {
            setLoading(false)
        }
    }

    const copyLink = async () => {
        if (!inviteLink) return
        try {
            await navigator.clipboard.writeText(inviteLink)
            toast.success(walletCopy.linkCopied)
        } catch {
            linkRef.current?.focus()
            linkRef.current?.select()
            toast.error(mapWalletErrorToMessage("COPY_FAILED", t, "copy"))
        }
    }

    const confirmRevoke = async () => {
        if (!revokingId || isRevoking) return
        setIsRevoking(true)
        try {
            const res = await (revokingInvite ? cancelShareInvite(revokingId) : revokeShare(revokingId))
            if (res.success) {
                setShares(prev => prev.filter(share => share.id !== revokingId))
                setRevokingId(null)
                // The link in the box above may be the one that just died.
                if (revokingInvite) setInviteLink(null)
                toast.success(revokingInvite ? walletCopy.invitationCancelled : walletCopy.accessRevoked)
                router.refresh()
            } else {
                toast.error(mapWalletErrorToMessage(res.error, t, "revokeShare"))
                // Someone may have accepted it a moment ago: show what is true now.
                if (revokingInvite) {
                    setRevokingId(null)
                    router.refresh()
                }
            }
        } catch {
            toast.error(mapWalletErrorToMessage("", t, "revokeShare"))
        } finally {
            setIsRevoking(false)
        }
    }

    const getPermissionBadge = (permission: "view" | "edit" | "manage" = "view") => {
        if (permission === "manage") {
            return (
                <div className="flex items-center gap-1.5 px-2.5 py-1 bg-primary-soft border border-primary/30 dark:border-primary/40 rounded-full">
                    <Shield className="w-3 h-3 text-status-success" />
                    <span className="text-kicker font-bold text-status-success uppercase tracking-wider">{MANAGE_BADGE_COPY[language]}</span>
                </div>
            )
        }

        if (permission === "edit") {
            return (
                <div className="flex items-center gap-1.5 px-2.5 py-1 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-full">
                    <Edit3 className="w-3 h-3 text-amber-700 dark:text-amber-400" />
                    <span className="text-kicker font-bold text-amber-700 dark:text-amber-300 uppercase tracking-wider">{copy.canEdit}</span>
                </div>
            )
        }

        return (
            <div className="flex items-center gap-1.5 px-2.5 py-1 bg-primary-soft border border-primary/30 dark:border-primary/40 rounded-full">
                <Eye className="w-3 h-3 text-primary dark:text-mint" />
                <span className="text-kicker font-bold text-primary dark:text-mint uppercase tracking-wider">{copy.viewOnly}</span>
            </div>
        )
    }

    return (
        <div id="policy-access" className="pw-card overflow-hidden">
            <div className="px-3 py-3 sm:px-6 sm:py-5 border-b border-slate-200/50 dark:border-slate-700/50 bg-primary-tint dark:bg-primary/10">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-primary hidden sm:flex items-center justify-center shadow-lg">
                            <Users className="w-5 h-5 text-primary-foreground" />
                        </div>
                        <div>
                            <h3 className="text-lg font-black text-slate-900 dark:text-white tracking-tight">{copy.title}</h3>
                            {/* At zero shares this said «Δεν έχει μοιραστεί ακόμα»
                                and the empty state ~150px below said it again —
                                one component, one string, twice on screen. The
                                empty state owns that sentence (it can also
                                explain and offer the invite); the header keeps
                                the count, which is the only thing it can say
                                that the panel below does not. */}
                            {shares.length > 0 && (
                                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                    {`${shares.length} ${shares.length === 1 ? copy.collaboratorSingular : copy.collaboratorPlural}`}
                                </p>
                            )}
                        </div>
                    </div>
                    {allowInvite && (
                        <button
                            aria-label={copy.invite}
                            aria-expanded={showInviteForm}
                            disabled={loading}
                            onClick={() => showInviteForm ? closeInvite() : setShowInviteForm(true)}
                            className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary-hover text-primary-foreground rounded-xl font-bold text-sm shadow-lg shadow-primary/25 transition-all duration-200 active:scale-95"
                        >
                            <UserPlus className="w-4 h-4" />
                            <span className="hidden sm:inline">{copy.invite}</span>
                        </button>
                    )}
                </div>
            </div>

            {inviteLink && (
                <div className="mx-3 mt-4 sm:mx-6 bg-primary-tint border border-primary-soft dark:border-primary/30 rounded-xl p-4 animate-in fade-in slide-in-from-top-2 duration-300">
                    <div className="flex items-start gap-3">
                        <div className="mt-0.5">
                            <CheckCircle2 className="w-5 h-5 text-primary dark:text-mint" />
                        </div>
                        <div className="flex-1 min-w-0">
                            <p className="text-sm font-bold text-status-success mb-2 [overflow-wrap:anywhere]">
                                {inviteSentTo ? walletCopy.invitationSentTo.replace("{email}", inviteSentTo) : walletCopy.invitationLinkCreated}
                            </p>
                            {inviteSentTo && <p className="mb-2 text-xs text-muted-foreground">{walletCopy.invitationSentHint}</p>}
                            <div className="flex flex-col sm:flex-row gap-2">
                                <input
                                    ref={linkRef}
                                    aria-label={walletCopy.invitationLinkCreated}
                                    readOnly
                                    value={inviteLink}
                                    className="pw-input pw-input-sm flex-1 font-mono border-primary-soft"
                                />
                                <button
                                    onClick={copyLink}
                                    className="pw-primary-button"
                                >
                                    <Copy className="w-3.5 h-3.5" />
                                    {t.common.copy}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {allowInvite && showInviteForm && (
                <form onSubmit={event => { event.preventDefault(); void handleShare() }} className="sm:mx-6 sm:mt-6 p-3 sm:p-5 sm:bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 animate-in fade-in slide-in-from-top-2 duration-300">
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <label htmlFor="collaborator-email" className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                                <Mail className="w-3.5 h-3.5" />
                                {copy.collaboratorEmail}
                            </label>
                            <input
                                id="collaborator-email"
                                type="email"
                                required
                                disabled={loading}
                                maxLength={254}
                                placeholder={copy.collaboratorEmailPlaceholder}
                                value={email}
                                onChange={e => { setEmail(e.target.value); setError("") }}
                                className="pw-input"
                            />
                        </div>

                        <div className="space-y-2">
                            <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                                <Shield className="w-3.5 h-3.5" />
                                {copy.permissions}
                            </label>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <button
                                    type="button"
                                    disabled={loading}
                                    aria-pressed={permissions === "view"}
                                    onClick={() => setPermissions("view")}
                                    className={`group relative px-4 py-3 rounded-xl border-2 transition-all duration-200 ${permissions === "view"
                                        ? "bg-primary-tint border-primary dark:border-mint shadow-lg shadow-primary/20"
                                        : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-primary/40 dark:hover:border-primary/60"
                                        }`}
                                >
                                    <div className="flex items-center gap-2 mb-1">
                                        <Eye className={`w-4 h-4 ${permissions === "view" ? "text-primary dark:text-mint" : "text-muted-foreground"}`} />
                                        <span className={`text-sm font-bold ${permissions === "view" ? "text-primary dark:text-mint" : "text-slate-600 dark:text-slate-400"}`}>
                                            {copy.viewOnly}
                                        </span>
                                    </div>
                                    <p className={`text-xs font-medium ${permissions === "view" ? "text-status-success" : "text-muted-foreground"}`}>
                                        {copy.readOnlyAccess}
                                    </p>
                                </button>

                                <button
                                    type="button"
                                    disabled={loading}
                                    aria-pressed={permissions === "edit"}
                                    onClick={() => setPermissions("edit")}
                                    className={`group relative px-4 py-3 rounded-xl border-2 transition-all duration-200 ${permissions === "edit"
                                        ? "bg-amber-50 dark:bg-amber-950/30 border-amber-500 dark:border-amber-400 shadow-lg shadow-amber-500/20"
                                        : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-amber-300 dark:hover:border-amber-600"
                                        }`}
                                >
                                    <div className="flex items-center gap-2 mb-1">
                                        <Edit3 className={`w-4 h-4 ${permissions === "edit" ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`} />
                                        <span className={`text-sm font-bold ${permissions === "edit" ? "text-amber-900 dark:text-amber-100" : "text-slate-600 dark:text-slate-400"}`}>
                                            {copy.canEdit}
                                        </span>
                                    </div>
                                    <p className={`text-xs font-medium ${permissions === "edit" ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground"}`}>
                                        {copy.fullManagement}
                                    </p>
                                </button>
                            </div>
                            {/* The owner is consenting to something specific, so it has to
                                be described specifically. "Επεξεργασία" previously read
                                «Πλήρης διαχείριση» / "Full management" — the name of the
                                MANAGE level, which this button does not grant and which is
                                the only one that permits deletion (lib/policy-access:
                                canDelete requires grantLevel === "manage"). */}
                            <p className="mt-2 text-kicker leading-snug text-slate-500 dark:text-slate-400">
                                {copy.permissionsDeleteNote}
                            </p>
                        </div>

                        {error && <p role="alert" className="text-sm text-status-danger">{error}</p>}
                        <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2">
                            <button
                                type="button"
                                onClick={closeInvite}
                                disabled={loading}
                                className="flex-1 px-4 py-2.5 rounded-xl font-bold text-sm text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                            >
                                {copy.cancel}
                            </button>
                            <button
                                type="submit"
                                disabled={loading || !email.trim()}
                                className="pw-primary-button flex-1 shadow-primary/25"
                            >
                                {loading ? copy.sending : copy.sendInvite}
                            </button>
                        </div>
                    </div>
                </form>
            )}

            <div className="p-3 sm:p-6">
                {shares.length === 0 ? (showInviteForm || inviteLink || pendingShares.length > 0 ? null :
                    <div className="text-center py-12">
                        <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                            <Users className="w-8 h-8 text-slate-500 dark:text-slate-400" />
                        </div>
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-2">{copy.notSharedYet}</h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto leading-relaxed">{copy.emptyDescription}</p>
                        {allowInvite && !showInviteForm && (
                            <button
                                onClick={() => setShowInviteForm(true)}
                                className="mt-6 inline-flex items-center gap-2 px-6 py-2.5 bg-primary hover:bg-primary-hover text-primary-foreground rounded-xl font-bold text-sm shadow-lg shadow-primary/25 transition-all duration-200 active:scale-95"
                            >
                                <UserPlus className="w-4 h-4" />
                                {copy.inviteCollaborator}
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="space-y-3">
                        <div className="flex items-center gap-2 mb-4">
                            <Clock className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                            <p className="text-kicker font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">{walletCopy.accessGrantedTo}</p>
                        </div>
                        {shares.map((share, index) => (
                            <div
                                key={share.id}
                                className="group relative p-3 sm:p-4 bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-primary/40 dark:hover:border-primary/60 transition-all duration-200 hover:shadow-md animate-in fade-in slide-in-from-left-2"
                                style={{ animationDelay: `${index * 50}ms` }}
                            >
                                <div className="flex items-start justify-between gap-1 sm:gap-4">
                                    <div className="flex items-start gap-3 flex-1 min-w-0">
                                        <div className="relative hidden sm:block flex-shrink-0">
                                            {share.image ? (
                                                <img
                                                    src={share.image}
                                                    alt={displayPersonName(share.name) || share.email}
                                                    className="w-10 h-10 rounded-full object-cover ring-2 ring-white dark:ring-slate-700"
                                                />
                                            ) : (
                                                <div className="w-10 h-10 rounded-full bg-primary flex items-center justify-center text-primary-foreground font-bold text-sm shadow-lg">
                                                    {(displayPersonName(share.name)[0] || share.email[0]).toUpperCase()}
                                                </div>
                                            )}
                                            <div className="absolute -bottom-1 -right-1 w-4 h-4 bg-primary rounded-full border-2 border-white dark:border-slate-800 flex items-center justify-center">
                                                <CheckCircle2 className="w-2.5 h-2.5 text-primary-foreground" />
                                            </div>
                                        </div>

                                        <div className="flex-1 min-w-0">
                                            <div className="flex flex-wrap items-center gap-2 mb-1">
                                                <p className="font-bold text-sm text-slate-900 dark:text-white break-words">{displayPersonName(share.name) || copy.agent}</p>
                                                {share.permissions && getPermissionBadge(share.permissions)}
                                            </div>
                                            <p className="text-xs text-slate-500 dark:text-slate-400 break-words mb-1">{share.email}</p>
                                            <div className="flex items-center gap-1.5 text-kicker text-slate-500 dark:text-slate-400">
                                                <Clock className="w-3 h-3" />
                                                <span>{formatDate(share.grantedAt, language)}</span>
                                            </div>
                                        </div>
                                    </div>

                                    {isOwner && (
                                        <button
                                            onClick={() => setRevokingId(share.id)}
                                            className="flex-shrink-0 min-w-11 min-h-11 grid place-items-center text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors group/btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40"
                                            aria-label={`${walletCopy.revoke} · ${share.email}`}
                                            title={walletCopy.revoke}
                                        >
                                            <Trash2 className="w-4 h-4 group-hover/btn:scale-110 transition-transform" />
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
                {pendingShares.length > 0 && (
                    <div className={`space-y-3 ${shares.length > 0 ? "mt-6" : ""}`}>
                        <h4 className="text-sm font-semibold text-foreground">{walletCopy.pendingInvitations}</h4>
                        <ul className="space-y-3">
                            {pendingShares.map(invite => (
                                <li key={invite.id} className="pw-subcard flex items-start justify-between gap-1 p-3 sm:gap-4 sm:p-4">
                                    <div className="min-w-0 flex-1">
                                        <div className="mb-1 flex flex-wrap items-center gap-2">
                                            <p className="text-sm font-bold text-foreground [overflow-wrap:anywhere]">{invite.email}</p>
                                            {getPermissionBadge(invite.permissions)}
                                        </div>
                                        <p className="text-xs text-muted-foreground">
                                            {walletCopy.invitationExpires.replace("{date}", formatDate(invite.expiresAt, language))}
                                        </p>
                                    </div>
                                    {isOwner && (
                                        <button
                                            type="button"
                                            onClick={() => setRevokingId(invite.id)}
                                            className="grid min-h-11 min-w-11 flex-shrink-0 place-items-center rounded-lg text-red-700 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40 dark:text-red-300 dark:hover:bg-red-950/30"
                                            aria-label={`${walletCopy.cancelInvitation} · ${invite.email}`}
                                            title={walletCopy.cancelInvitation}
                                        >
                                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </div>

            {shares.length > 0 && (
                <div className="px-3 pb-3 sm:px-6 sm:pb-6">
                    <div className="flex items-start gap-3 p-4 bg-primary-tint border border-primary/20 rounded-xl">
                        <AlertCircle className="w-4 h-4 text-primary dark:text-mint flex-shrink-0 mt-0.5" />
                        <p className="text-xs text-foreground leading-relaxed">{copy.footerInfo}</p>
                    </div>
                </div>
            )}

            <Modal
                isOpen={revokingId !== null}
                onClose={() => { if (!isRevoking) setRevokingId(null) }}
                ariaLabel={revokingInvite ? walletCopy.cancelInvitation : walletCopy.revokeAccess}
                closeLabel={t.common.cancel}
                className="max-w-md"
            >
                <div className="p-6 sm:p-7">
                    <h2 className="text-lg font-black text-foreground">{revokingInvite ? walletCopy.cancelInvitation : walletCopy.revokeAccess}</h2>
                    <p className="mt-2 text-sm text-muted-foreground break-all">{revokingInvite?.email ?? revokingShare?.email}</p>
                    {revokingInvite && <p className="mt-2 text-sm text-muted-foreground">{walletCopy.cancelInvitationNote}</p>}
                    <div className="mt-6 flex flex-col sm:flex-row gap-3">
                        <button
                            type="button"
                            disabled={isRevoking}
                            onClick={() => setRevokingId(null)}
                            className="flex-1 py-3 px-4 bg-muted text-foreground rounded-xl font-bold hover:bg-muted/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                        >
                            {revokingInvite ? t.common.back : t.common.cancel}
                        </button>
                        <button
                            type="button"
                            onClick={confirmRevoke}
                            disabled={isRevoking}
                            className="flex-1 py-3 px-4 bg-red-600 text-white rounded-xl font-bold hover:bg-red-700 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/50"
                        >
                            {revokingInvite ? walletCopy.cancelInvitation : walletCopy.revoke}
                        </button>
                    </div>
                </div>
            </Modal>
        </div>
    )
}
