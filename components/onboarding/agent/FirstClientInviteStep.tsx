"use client"

import { useState } from "react"
import { ArrowRight, Send, UserPlus, Check } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"

import { sendClientInvite, completeOnboarding } from "@/app/onboarding/agent/actions"
import { useSupabaseUser } from "@/hooks/useSupabaseUser"

interface StepProps {
    onNext: () => void // In this case, 'Finish'
    onBack: () => void
}

export function FirstClientInviteStep({ onNext, onBack }: StepProps) {
    const { user } = useSupabaseUser()
    const { language } = useLanguage()
    const t = (el: string, en: string) => (language === "el" ? el : en)
    const [email, setEmail] = useState("")
    const [inviteSent, setInviteSent] = useState(false)
    const [isLoading, setIsLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    /** The invite exists but its email did not leave: the agent passes the link on. */
    const [inviteLink, setInviteLink] = useState<string | null>(null)

    const handleInvite = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!user?.id) return

        setIsLoading(true)
        setError(null)
        setInviteLink(null)
        try {
            // The result decides what is said: this screen used to report
            // «στάλθηκε» for a refused address and a failed send alike.
            const result = await sendClientInvite(email)
            if (!result.success) {
                setError(t("Η πρόσκληση δεν στάλθηκε. Ελέγξτε το email και δοκιμάστε ξανά σε λίγο.", "The invite was not sent. Check the email address and try again shortly."))
                return
            }
            if (!result.emailQueued && result.token) setInviteLink(`${window.location.origin}/invite/${result.token}`)
            setInviteSent(true)
        } catch {
            setError(t("Η πρόσκληση δεν στάλθηκε. Δοκιμάστε ξανά.", "The invite was not sent. Please try again."))
        } finally {
            setIsLoading(false)
        }
    }

    const handleFinish = async () => {
        if (!user?.id) return

        setIsLoading(true)
        setError(null)
        try {
            const result = await completeOnboarding()
            if (!result.success) throw new Error(result.error)
            onNext()
        } catch {
            setError(t("Η ολοκλήρωση απέτυχε. Δοκιμάστε ξανά.", "Could not finish. Please try again."))
            setIsLoading(false)
        }
    }


    return (
        <div className="space-y-6">
            <div className="w-16 h-16 bg-primary rounded-2xl flex items-center justify-center shadow-lg shadow-primary/25 mb-6">
                <UserPlus className="w-8 h-8 text-white dark:text-[#1A2420]" />
            </div>

            <div>
                <h1 className="text-3xl font-bold text-slate-900 dark:text-white mb-2">
                    {t("Προσκαλέστε τον πρώτο σας πελάτη.", "Invite your first client.")}
                </h1>
                <p className="text-slate-600 dark:text-slate-400 text-lg">
                    {t(
                        "Στείλτε πρόσκληση σε έναν πελάτη. Μπορείτε να το κάνετε και αργότερα από τους Πελάτες.",
                        "Send a client an invite. You can also do this later from Clients."
                    )}
                </p>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-6">
                {!inviteSent ? (
                    <form onSubmit={handleInvite} className="space-y-4">
                        <div>
                            <label htmlFor="agent-onboarding-client-email" className="mb-1 block text-sm font-semibold text-foreground">
                                {t("Email πελάτη", "Client email")}
                            </label>
                            <input
                                id="agent-onboarding-client-email"
                                type="email"
                                required
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder={t("pelatis@example.com", "client@example.com")}
                                className="pw-input"
                            />
                        </div>
                        <button
                            type="submit"
                            disabled={isLoading}
                            className="pw-primary-button w-full"
                        >
                            <Send className="w-4 h-4" /> {isLoading ? t("Αποστολή...", "Sending...") : t("Αποστολή πρόσκλησης", "Send invite")}
                        </button>
                    </form>
                ) : (
                    <div className="text-center py-4">
                        <div className="w-12 h-12 bg-primary-soft rounded-full flex items-center justify-center mx-auto mb-3">
                            <Check className="w-6 h-6 text-primary dark:text-mint" />
                        </div>
                        <p className="font-bold text-slate-900 dark:text-white">
                            {inviteLink ? t("Η πρόσκληση δημιουργήθηκε", "Invite created") : t("Η πρόσκληση στάλθηκε", "Invite sent")}
                        </p>
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                            {inviteLink
                                ? t("Το email δεν στάλθηκε. Αντιγράψτε τον σύνδεσμο και στείλτε τον στον πελάτη σας:", "The email was not sent. Copy this link and send it to your client:")
                                : t(`Στείλαμε email ενεργοποίησης στο ${email}.`, `We've sent an onboarding email to ${email}.`)}
                        </p>
                        {inviteLink && (
                            <input
                                readOnly
                                value={inviteLink}
                                aria-label={t("Σύνδεσμος πρόσκλησης", "Invite link")}
                                onFocus={(e) => e.currentTarget.select()}
                                className="pw-input mt-3"
                            />
                        )}
                        <button
                            type="button"
                            onClick={() => { setInviteSent(false); setInviteLink(null); setEmail(""); }}
                            className="min-h-11 text-sm text-primary dark:text-mint font-bold mt-2 hover:underline"
                        >
                            {t("Αποστολή σε άλλον", "Send another")}
                        </button>
                    </div>
                )}

            </div>

            {error && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{error}</p>}

            <div className="flex gap-3 pt-4">
                <button
                    onClick={onBack}
                    className="pw-soft-button"
                >
                    {t("Πίσω", "Back")}
                </button>
                <button
                    onClick={handleFinish}
                    disabled={isLoading}
                    className="pw-primary-button flex-1"
                >
                    {isLoading ? t("Ολοκλήρωση...", "Finishing...") : t("Ολοκλήρωση ρύθμισης", "Finish setup")} <ArrowRight className="w-5 h-5" />
                </button>
            </div>
        </div>
    )
}
