"use client"

import { ArrowRight, Briefcase } from "lucide-react"

import { updateAgentProfile } from "@/app/onboarding/agent/actions"
import { useSupabaseUser } from "@/hooks/useSupabaseUser"
import { useLanguage } from "@/contexts/LanguageContext"
import { useState } from "react"

interface StepProps {
    /** Held by the flow, so «Πίσω» finds what was typed. */
    agencyName: string
    onAgencyName: (value: string) => void
    onNext: () => void
}

export function AgentWelcomeStep({ agencyName, onAgencyName, onNext }: StepProps) {
    const { user } = useSupabaseUser()
    const { language } = useLanguage()
    const t = (el: string, en: string) => (language === "el" ? el : en)
    const [isLoading, setIsLoading] = useState(false)
    const [failed, setFailed] = useState(false)

    const handleNext = async () => {
        if (!user?.id) return

        setIsLoading(true)
        setFailed(false)
        try {
            const result = await updateAgentProfile({ agencyName: agencyName.trim() })
            if (result.success) onNext()
            else setFailed(true)
        } catch {
            setFailed(true)
        } finally {
            setIsLoading(false)
        }
    }

    return (
        <div className="space-y-6">
            <div className="w-16 h-16 bg-primary rounded-2xl flex items-center justify-center shadow-lg shadow-primary/25 mb-6">
                <Briefcase className="w-8 h-8 text-white dark:text-[#1A2420]" />
            </div>

            <div>
                <h1 className="text-3xl font-bold text-slate-900 dark:text-white mb-2">
                    {t("Ας ρυθμίσουμε το γραφείο σας.", "Let's set up your office.")}
                </h1>
                <p className="text-slate-600 dark:text-slate-400 text-lg">
                    {t(
                        "Τέσσερα σύντομα βήματα. Ξεκινήστε με το όνομα που θα βλέπουν οι πελάτες σας. Όλα αλλάζουν αργότερα από τις ρυθμίσεις.",
                        "Four short steps. Start with the name your clients will see. You can change everything later in settings."
                    )}
                </p>
            </div>

            <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-6 shadow-sm space-y-4">
                <div className="flex gap-4">
                    <div className="flex-1">
                        {/* The label was adjacent but not associated: no htmlFor and
                            the input was not nested, so a screen reader announced an
                            unnamed edit field on the agent's very first screen. */}
                        <label
                            htmlFor="agent-onboarding-agency-name"
                            className="mb-1 block text-sm font-semibold text-foreground"
                        >
                            {t("Επωνυμία γραφείου", "Agency name")}
                        </label>
                        <input
                            id="agent-onboarding-agency-name"
                            type="text"
                            placeholder={t("π.χ. Ασφαλιστικό Γραφείο Παπαδόπουλος", "e.g. Papadopoulos Insurance Agency")}
                            value={agencyName}
                            onChange={(e) => onAgencyName(e.target.value)}
                            className="pw-input"
                        />
                    </div>
                </div>
            </div>

            {failed && (
                <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">
                    {t("Η αποθήκευση απέτυχε. Δοκιμάστε ξανά.", "Could not save. Please try again.")}
                </p>
            )}

            <button
                type="button"
                onClick={handleNext}
                disabled={isLoading}
                className="pw-primary-button w-full"
            >
                {isLoading ? t("Αποθήκευση...", "Saving...") : <><span className="mr-1">{t("Έναρξη ρύθμισης", "Start setup")}</span> <ArrowRight className="w-5 h-5" /></>}
            </button>
        </div>
    )
}
