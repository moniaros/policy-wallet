"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { toast } from "sonner"
import { Users, UserMinus, Mail, X } from "lucide-react"
import { Modal } from "@/components/ui/Modal"
import { useLanguage } from "@/contexts/LanguageContext"
import { formatDate } from "@/lib/i18n/format"
import { endFamilyMembership, inviteFamilyMember, revokeFamilyInvite } from "@/app/(protected)/account/family/actions"

interface Row { id: string; name: string; since: string }
interface Props {
    canInvite: boolean
    members: Row[]
    memberships: Row[]
    pending: { id: string; email: string; sentAt: string }[]
    privateCount: number
}

/**
 * Spec v2 §13 — the family wallet, in Ρυθμίσεις. The section is visible on
 * every plan; the INVITE is what the paid plan gates (§21.2). «What your
 * family can see» is stated as a rule with the count of policies kept out.
 */
export function FamilySection({ canInvite, members, memberships, pending, privateCount }: Props) {
    const { t, language } = useLanguage()
    const locale = language === "el" ? "el" : "en"
    const copy = t.family
    const [email, setEmail] = useState("")
    const [busy, start] = useTransition()

    const [confirmation, setConfirmation] = useState<{
        id: string
        label: string
        action: "remove" | "leave" | "revokeInvite"
    } | null>(null)

    const submit = (work: () => Promise<void>) => {
        if (busy) return
        start(async () => {
            try {
                await work()
            } catch {
                toast.error(t.errors.somethingWentWrong)
            }
        })
    }

    const invite = () => submit(async () => {
        const res = await inviteFamilyMember(email)
        if ("error" in res) {
            toast.error((copy.errors as Record<string, string>)[String(res.error)] ?? t.errors.somethingWentWrong)
            return
        }
        if (res.emailDelivered) toast.success(copy.inviteSent)
        else toast.warning(copy.inviteSentNoEmail)
        setEmail("")
    })

    const confirmChange = () => submit(async () => {
        if (!confirmation) return
        const revoke = confirmation.action === "revokeInvite"
        const result = await (revoke ? revokeFamilyInvite(confirmation.id) : endFamilyMembership(confirmation.id))
        if ("error" in result) toast.error(copy.errors.NOT_FOUND)
        else toast.success(revoke ? copy.inviteRevoked : copy.ended)
        setConfirmation(null)
    })

    return (
        <div className="space-y-6">
            <header>
                <h1 className="text-h3 font-semibold tracking-tight text-foreground">{copy.title}</h1>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{copy.intro}</p>
            </header>

            <section className="pw-card pw-pad" aria-labelledby="family-visibility-heading">
                <h2 id="family-visibility-heading" className="text-title font-semibold text-foreground">{copy.visibilityTitle}</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                    {copy.visibilityRule.replace("{n}", String(privateCount))}
                </p>
                <Link href="/wallet" className="mt-2 inline-flex text-sm font-semibold text-primary dark:text-mint">{copy.managePrivate}</Link>
            </section>

            <section className="pw-card pw-pad" aria-labelledby="family-members-heading">
                <h2 id="family-members-heading" className="text-title font-semibold text-foreground">{copy.membersTitle}</h2>
                {members.length === 0 && pending.length === 0 ? (
                    <p className="mt-2 text-sm text-muted-foreground">{copy.noMembers}</p>
                ) : (
                    <ul className="mt-3 space-y-2">
                        {members.map((m) => (
                            <li key={m.id} className="pw-subcard flex flex-wrap items-center justify-between gap-2 p-3">
                                <div className="flex min-w-0 items-center gap-2">
                                    <span className="pw-card-chip" aria-hidden="true"><Users className="h-4 w-4" strokeWidth={1.75} /></span>
                                    <div className="min-w-0">
                                        <p className="font-semibold text-foreground [overflow-wrap:anywhere]">{m.name}</p>
                                        <p className="text-caption text-muted-foreground">{copy.since.replace("{date}", formatDate(m.since, locale))}</p>
                                    </div>
                                </div>
                                <button type="button" disabled={busy} aria-label={`${copy.remove} · ${m.name}`} onClick={() => setConfirmation({ id: m.id, label: m.name, action: "remove" })} className="pw-soft-button text-status-danger">
                                    <UserMinus className="h-4 w-4" aria-hidden="true" />
                                    {copy.remove}
                                </button>
                            </li>
                        ))}
                        {pending.map((p) => (
                            <li key={p.id} className="pw-subcard flex flex-wrap items-center justify-between gap-2 p-3">
                                <div className="flex min-w-0 items-center gap-2">
                                    <span className="pw-card-chip" aria-hidden="true"><Mail className="h-4 w-4" strokeWidth={1.75} /></span>
                                    <div className="min-w-0">
                                        <p className="font-semibold text-foreground [overflow-wrap:anywhere]">{p.email}</p>
                                        <p className="text-caption text-muted-foreground">{copy.pendingSince.replace("{date}", formatDate(p.sentAt, locale))}</p>
                                    </div>
                                </div>
                                <button type="button" disabled={busy} aria-label={`${copy.revokeInvite} · ${p.email}`} onClick={() => setConfirmation({ id: p.id, label: p.email, action: "revokeInvite" })} className="pw-soft-button">
                                    <X className="h-4 w-4" aria-hidden="true" />
                                    {copy.revokeInvite}
                                </button>
                            </li>
                        ))}
                    </ul>
                )}

                {canInvite ? (
                    <form className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); invite() }}>
                        <div className="min-w-0 flex-1">
                            <label className="mb-1 block text-sm font-medium" htmlFor="family-invite-email">{copy.inviteLabel}</label>
                            <input id="family-invite-email" type="email" required disabled={busy} value={email} onChange={(e) => setEmail(e.target.value)} placeholder={copy.invitePlaceholder} className="pw-input w-full" />
                        </div>
                        <button type="submit" disabled={busy || !email.trim()} className="pw-primary-button">{copy.inviteCta}</button>
                    </form>
                ) : (
                    <div className="pw-subcard mt-4 p-3">
                        <p className="text-sm text-foreground">{copy.upgradeToInvite}</p>
                        <Link href="/upgrade?feature=family_sharing" className="mt-2 inline-flex text-sm font-semibold text-primary dark:text-mint">{copy.upgradeCta}</Link>
                    </div>
                )}
            </section>

            <section className="pw-card pw-pad" aria-labelledby="family-memberships-heading">
                <h2 id="family-memberships-heading" className="text-title font-semibold text-foreground">{copy.membershipsTitle}</h2>
                {memberships.length === 0 ? (
                    <p className="mt-2 text-sm text-muted-foreground">{copy.noMemberships}</p>
                ) : (
                    <ul className="mt-3 space-y-2">
                        {memberships.map((m) => (
                            <li key={m.id} className="pw-subcard flex flex-wrap items-center justify-between gap-2 p-3">
                                <div className="min-w-0">
                                    <p className="font-semibold text-foreground [overflow-wrap:anywhere]">{m.name}</p>
                                    <p className="text-caption text-muted-foreground">{copy.since.replace("{date}", formatDate(m.since, locale))}</p>
                                </div>
                                <button type="button" disabled={busy} aria-label={`${copy.leave} · ${m.name}`} onClick={() => setConfirmation({ id: m.id, label: m.name, action: "leave" })} className="pw-soft-button">{copy.leave}</button>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
            {confirmation && (
                <Modal isOpen ariaLabel={copy[confirmation.action]} closeLabel={t.common.close}
                    onClose={() => { if (!busy) setConfirmation(null) }} className="max-w-md">
                    <div className="space-y-4 p-5">
                        <h2 className="pr-10 text-title font-semibold">{copy[confirmation.action]}</h2>
                        <p className="break-all font-medium">{confirmation.label}</p>
                        <p className="text-sm text-muted-foreground">{copy.confirm[confirmation.action]}</p>
                        <div className="flex flex-col gap-3 sm:flex-row">
                            <button type="button" className="pw-soft-button flex-1" disabled={busy} onClick={() => setConfirmation(null)}>
                                {t.common.back}
                            </button>
                            <button type="button" className="pw-primary-button flex-1" disabled={busy} onClick={confirmChange}>
                                {copy[confirmation.action]}
                            </button>
                        </div>
                    </div>
                </Modal>
            )}
        </div>
    )
}
