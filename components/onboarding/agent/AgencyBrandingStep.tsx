"use client"

import { useState } from "react"
import { ArrowRight, Upload, Palette, Building, Phone, Globe } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { useSupabaseUser } from "@/hooks/useSupabaseUser"
import { acceptAttribute } from "@/lib/security/file-upload"
import { updateAgentProfile, uploadAgentAsset } from "@/app/onboarding/agent/actions"

interface StepProps {
    /** Held by the flow, so «Πίσω» finds what was typed. */
    phone: string
    website: string
    onContact: (value: { phone?: string; website?: string }) => void
    onNext: () => void
    onBack: () => void
}

export function AgencyBrandingStep({ phone, website, onContact, onNext, onBack }: StepProps) {
    const { user } = useSupabaseUser()
    const { language } = useLanguage()
    const t = (el: string, en: string) => (language === "el" ? el : en)
    const [logoPreview, setLogoPreview] = useState<string | null>(null)
    const [logoFile, setLogoFile] = useState<File | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [isLoading, setIsLoading] = useState(false)

    const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (file) {
            setLogoFile(file)
            const reader = new FileReader()
            reader.onloadend = () => {
                setLogoPreview(reader.result as string)
            }
            reader.readAsDataURL(file)
        }
    }

    const handleContinue = async () => {
        if (!user?.id) return
        setIsLoading(true)
        setError(null)
        // A rejected logo or a failed save used to advance as if it had worked.
        const notSaved = t("Η αποθήκευση απέτυχε. Δοκιμάστε ξανά ή επιλέξτε «Παράλειψη προς το παρόν».", "Could not save. Try again, or choose “Skip for now”.")

        try {
            // Upload logo if selected
            if (logoFile) {
                const formData = new FormData()
                formData.append("file", logoFile)
                formData.append("type", "logo")
                const uploaded = await uploadAgentAsset(formData)
                if (!uploaded.success) {
                    setError(t("Το λογότυπο δεν αποθηκεύτηκε. Επιλέξτε εικόνα JPG ή PNG ή συνεχίστε χωρίς λογότυπο.", "The logo was not saved. Choose a JPG, PNG or WebP image, or continue without a logo."))
                    return
                }
                setLogoFile(null)
            }

            // Save phone and website
            if (phone || website) {
                const saved = await updateAgentProfile({
                    phone: phone || undefined,
                    website: website || undefined,
                })
                if (!saved.success) {
                    setError(notSaved)
                    return
                }
            }

            onNext()
        } catch {
            setError(notSaved)
        } finally {
            setIsLoading(false)
        }
    }

    return (
        <div className="space-y-6">
            <div className="w-16 h-16 bg-primary rounded-2xl flex items-center justify-center shadow-lg shadow-primary/25 mb-6">
                <Palette className="w-8 h-8 text-white dark:text-[#1A2420]" />
            </div>

            <div>
                <h1 className="text-3xl font-bold text-slate-900 dark:text-white mb-2">
                    {t("Δώστε ταυτότητα στην επιχείρησή σας.", "Brand your business.")}
                </h1>
                <p className="text-slate-600 dark:text-slate-400 text-lg">
                    {t(
                        "Προσαρμόστε τον τρόπο που εμφανίζεστε στους πελάτες σας στην εφαρμογή PolicyWallet.",
                        "Customize how you appear to your clients in the PolicyWallet app."
                    )}
                </p>
            </div>

            <div className="space-y-6">
                {/* Logo Upload */}
                <div className="space-y-2">
                    <label className="mb-1 block text-sm font-semibold text-foreground">
                        {t("Λογότυπο γραφείου", "Agency logo")}
                    </label>
                    <div className="flex items-center gap-4">
                        <label className={`w-20 h-20 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 flex items-center justify-center bg-slate-50 dark:bg-slate-800/50 overflow-hidden relative cursor-pointer`}>
                            {logoPreview ? (
                                <img src={logoPreview} alt={t("Προεπισκόπηση λογοτύπου", "Logo Preview")} className="w-full h-full object-cover" />
                            ) : (
                                <Building className="w-8 h-8 text-slate-500 dark:text-slate-400" />
                            )}
                            <input
                                type="file"
                                accept={acceptAttribute("image")}
                                aria-label={t("Ανεβάστε λογότυπο", "Upload logo")}
                                onChange={handleLogoUpload}
                                className="absolute inset-0 opacity-0 cursor-pointer"
                                title={t("Ανεβάστε λογότυπο", "Upload logo")}
                            />
                        </label>
                        <div className="flex-1">
                            <label className="text-sm font-semibold text-primary dark:text-mint hover:text-primary-hover cursor-pointer">
                                {t("Ανεβάστε λογότυπο", "Upload logo")}
                                <input
                                    type="file"
                                    accept={acceptAttribute("image")}
                                    aria-label={t("Ανεβάστε λογότυπο", "Upload logo")}
                                    onChange={handleLogoUpload}
                                    className="hidden"
                                />
                            </label>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                                {t("Προτεινόμενο: 400x400px PNG ή JPG.", "Recommended: 400x400px PNG or JPG.")}
                            </p>
                        </div>
                    </div>
                </div>

                {/* Contact Info */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1">
                        <label htmlFor="agencybrandingstep-f1" className="mb-1 block text-sm font-semibold text-foreground">
                            {t("Τηλέφωνο επιχείρησης", "Business phone")}
                        </label>
                        <div className="relative">
                            <Phone className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3 top-3.5" />
                            <input id="agencybrandingstep-f1"
                                type="tel"
                                placeholder="+30 690 000 0000"
                                value={phone}
                                onChange={(e) => onContact({ phone: e.target.value })}
                                className="pw-input pl-10 pr-4"
                            />
                        </div>
                    </div>
                    <div className="space-y-1">
                        <label htmlFor="agencybrandingstep-f2" className="mb-1 block text-sm font-semibold text-foreground">
                            {t("Ιστοσελίδα (προαιρετικά)", "Website (optional)")}
                        </label>
                        <div className="relative">
                            <Globe className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3 top-3.5" />
                            <input id="agencybrandingstep-f2"
                                type="url"
                                placeholder="https://myagency.com"
                                value={website}
                                onChange={(e) => onContact({ website: e.target.value })}
                                className="pw-input pl-10 pr-4"
                            />
                        </div>
                    </div>
                </div>
            </div>

            {error && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{error}</p>}

            <div className="flex gap-3 pt-4">
                <button
                    type="button"
                    onClick={onBack}
                    className="pw-soft-button"
                >
                    {t("Πίσω", "Back")}
                </button>
                <button
                    type="button"
                    onClick={handleContinue}
                    disabled={isLoading}
                    className="pw-primary-button flex-1"
                >
                    {isLoading ? t("Αποθήκευση...", "Saving...") : <>{t("Συνέχεια", "Continue")} <ArrowRight className="w-5 h-5" /></>}
                </button>
            </div>

            <button
                type="button"
                onClick={onNext}
                className="min-h-11 w-full text-center text-sm text-slate-500 dark:text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
            >
                {t("Παράλειψη προς το παρόν", "Skip for now")}
            </button>
        </div>
    )
}
