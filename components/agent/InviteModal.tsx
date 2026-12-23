"use client"

import React, { useState } from 'react'
import {
    InviteModalProps
} from './types'
import { useLanguage } from '@/contexts/LanguageContext'
import { UserPlus } from 'lucide-react'
import { CardHead } from '@/components/dashboard/home/CardHead'
import { useDialog } from '@/hooks/useDialog'

export function InviteModal({
    isOpen,
    onClose,
    onSendInvite
}: InviteModalProps) {
    const { t } = useLanguage()
    const dialogRef = useDialog<HTMLDivElement>(() => onClose?.(), isOpen)
    const [email, setEmail] = useState('')
    const [sending, setSending] = useState(false)
    const [emailError, setEmailError] = useState(false)

    if (!isOpen) return null

    const handleSend = async () => {
        // Button onClick, not a form submit, so type="email" never validates —
        // an agent could send an invite to a mistyped address that goes nowhere.
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
            setEmailError(true)
            return
        }
        setEmailError(false)
        setSending(true)
        try {
            await onSendInvite?.(email, 'upload_only')
            onClose?.()
        } catch {
            // Without this a transport failure skipped BOTH lines below: the
            // modal sat on "Sending…" forever and never closed. Keep it open so
            // the typed address is not lost, and let the caller's own toast
            // explain the failure.
        } finally {
            setSending(false)
        }
    }

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />

            <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="invite-title" tabIndex={-1} className="pw-card pw-pad relative max-h-[90vh] w-full max-w-lg overflow-y-auto animate-in fade-in zoom-in-95 duration-300">
                <CardHead as="h2" id="invite-title" icon={UserPlus} title={t.invite.growthProtocol} />
                <p className="mt-2 text-sm text-muted-foreground">{t.invite.desc}</p>

                <div className="mt-5 space-y-1.5">
                    <label htmlFor="invitemodal-f1" className="block text-caption font-semibold text-foreground">{t.invite.emailLabel}</label>
                    <input id="invitemodal-f1"
                        type="email"
                        value={email}
                        onChange={(e) => { setEmail(e.target.value); if (emailError) setEmailError(false) }}
                        aria-invalid={emailError || undefined}
                        aria-describedby={emailError ? "invitemodal-f1-error" : undefined}
                        placeholder="customer@example.com"
                        className="pw-input"
                    />
                    {emailError && (
                        <p id="invitemodal-f1-error" role="alert" className="text-caption font-semibold text-status-danger">
                            {t.invite.emailInvalid}
                        </p>
                    )}
                </div>

                {/* There was an access-level choice here. Neither level ever granted
                    anything (lib/policy-access.ts), and one of them promised the
                    client's whole portfolio. What is true is said instead. */}
                <p className="pw-subcard mt-4 p-3 text-caption leading-snug text-muted-foreground">{t.invite.accessNote}</p>

                <div className="mt-5 flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:justify-end">
                    <button type="button" onClick={onClose} className="pw-soft-button">
                        {t.invite.cancel}
                    </button>
                    <button type="button" onClick={handleSend} disabled={sending || !email} className="pw-primary-button">
                        {sending ? t.invite.dispatching : t.invite.dispatch}
                    </button>
                </div>
            </div>
        </div>
    )
}
