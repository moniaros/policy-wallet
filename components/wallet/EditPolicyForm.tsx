"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { updatePolicy } from "@/app/(protected)/wallet/actions"
import { useLanguage } from "@/contexts/LanguageContext"
import { mapWalletErrorToMessage } from "@/lib/i18n/wallet-error"
import { WRITE_BRANCH_IDS } from "@/lib/insurance/taxonomy"
import { displayInsurerName, displayPolicyNumber } from '@/lib/wallet/policy-identity'
import { AiDisclaimer } from "@/components/ui/AiDisclaimer"

interface EditPolicyFormProps {
    policy: {
        id: string
        insurerName: string
        policyNumber: string
        lineOfBusiness: string
        startDate: Date
        endDate: Date
        premiumCurrency?: string | null
        premiumAmount?: number | null
        coverageSummary?: string | null
        nickname?: string | null
        privateToOwner?: boolean
        ownerUserId?: string
    }
    /** The signed-in user — the private toggle is the owner's alone. */
    currencies?: string[]
    viewerId?: string
    t?: any
    /** Same-origin path to navigate back to after save (agent surfaces). */
    returnTo?: string
}

export function EditPolicyForm({ policy, t, returnTo, viewerId, currencies = ["EUR", "USD", "GBP", "CHF"] }: EditPolicyFormProps) {
    const { t: contextT } = useLanguage()
    const i18n = t || contextT
    const router = useRouter()
    const [isPending, startTransition] = useTransition()
    const isOwner = Boolean(viewerId && policy.ownerUserId && viewerId === policy.ownerUserId)

    const [formData, setFormData] = useState({
        // Placeholders are not editable text — the field starts empty so the
        // user types the real value rather than deleting '__PENDING_EXTRACTION__'.
        insurerName: displayInsurerName(policy.insurerName),
        policyNumber: displayPolicyNumber(policy.policyNumber) ?? '',
        lineOfBusiness: policy.lineOfBusiness,
        startDate: policy.startDate ? new Date(policy.startDate).toISOString().split("T")[0] : "",
        endDate: policy.endDate ? new Date(policy.endDate).toISOString().split("T")[0] : "",
        premiumCurrency: policy.premiumCurrency?.trim().toUpperCase() ?? "",
        premiumAmount: policy.premiumAmount ? String(policy.premiumAmount) : "",
        coverageSummary: policy.coverageSummary || "",
        nickname: policy.nickname || "",
        privateToOwner: Boolean(policy.privateToOwner),
    })

    const copy = {
        save: i18n.common.save,
        saving: i18n.common.saving,
        cancel: i18n.common.cancel,
        success: i18n.wallet.editPolicyForm.updateSuccess,
        labels: {
            insurer: i18n.wallet.insurer,
            number: i18n.wallet.policyNumber,
            type: i18n.wallet.type,
            start: i18n.wallet.starts,
            end: i18n.wallet.ends,
            summary: i18n.wallet.summary,
            nickname: i18n.wallet.nickname,
            nicknameHint: i18n.wallet.nicknameHint,
            privateToOwner: i18n.wallet.privateToOwner,
            privateToOwnerHint: i18n.wallet.privateToOwnerHint,
        },
    }

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        const { name, value } = e.target
        setFormData((prev) => ({ ...prev, [name]: value }))
    }

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault()
        startTransition(async () => {
            const data = new FormData()
            data.append("insurerName", formData.insurerName)
            data.append("policyNumber", formData.policyNumber)
            data.append("lineOfBusiness", formData.lineOfBusiness)
            data.append("startDate", formData.startDate)
            data.append("endDate", formData.endDate)
            data.append("premiumAmount", formData.premiumAmount)
            if (formData.premiumAmount && formData.premiumCurrency !== policy.premiumCurrency) data.append("premiumCurrency", formData.premiumCurrency)
            data.append("coverageSummary", formData.coverageSummary)
            data.append("nickname", formData.nickname)
            if (isOwner) data.append("privateToOwner", formData.privateToOwner ? "true" : "false")

            const result = await updatePolicy(policy.id, data)

            if (result.error) {
                toast.error(mapWalletErrorToMessage(result.error, i18n, "updatePolicy"))
            } else {
                toast.success(copy.success)
                router.push(returnTo ?? `/wallet/${policy.id}`)
                router.refresh()
            }
        })
    }

    // Derived from the taxonomy, not hand-listed. The previous 9-value literal
    // was narrower than the write enum the server accepts, so opening this form
    // on a pension, boat or cyber policy offered no option matching its own
    // type — saving silently changed it.
    const policyTypes = WRITE_BRANCH_IDS

    const inputClass = "pw-input pw-input-sm flex"
    const labelClass = "text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 text-foreground"

    return (
        <form onSubmit={handleSubmit} className="space-y-6 pb-20">
        {/* H-006/H-007: This form is pre-filled with values an AI read out of the document — including the coverage summary it WROTE. The reader is correcting a machine, and should be told so. */}
        <AiDisclaimer variant="inline" />
            <div className="space-y-4">
                <div className="grid gap-2">
                    <label htmlFor="insurerName" className={labelClass}>{copy.labels.insurer}</label>
                    <input
                        id="insurerName"
                        name="insurerName"
                        value={formData.insurerName}
                        onChange={handleChange}
                        className={inputClass}
                        disabled={isPending}
                        required
                    />
                </div>

                <div className="grid gap-2">
                    <label htmlFor="policyNumber" className={labelClass}>{copy.labels.number}</label>
                    <input
                        id="policyNumber"
                        name="policyNumber"
                        value={formData.policyNumber}
                        onChange={handleChange}
                        className={inputClass}
                        disabled={isPending}
                        required
                    />
                </div>

                <div className="grid gap-2">
                    <label htmlFor="lineOfBusiness" className={labelClass}>{copy.labels.type}</label>
                    <div className="relative">
                        <select
                            id="lineOfBusiness"
                            name="lineOfBusiness"
                            value={formData.lineOfBusiness}
                            onChange={handleChange}
                            className={inputClass}
                            disabled={isPending}
                            required
                        >
                            <option value="" disabled>{i18n.wallet.editPolicyForm.selectType}</option>
                            {policyTypes.map((type) => (
                                <option key={type} value={type}>
                                    {i18n.policyTypes[type] || type}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                    <div className="grid gap-2">
                        <label htmlFor="startDate" className={labelClass}>{copy.labels.start}</label>
                        <input
                            id="startDate"
                            name="startDate"
                            type="date"
                            value={formData.startDate}
                            onChange={handleChange}
                            className={inputClass}
                            disabled={isPending}
                            required
                        />
                    </div>
                    <div className="grid gap-2">
                        <label htmlFor="endDate" className={labelClass}>{copy.labels.end}</label>
                        <input
                            id="endDate"
                            name="endDate"
                            min={formData.startDate && Number.isFinite(Date.parse(formData.startDate)) ? new Date(Date.parse(formData.startDate) + 86400000).toISOString().slice(0, 10) : undefined}
                            type="date"
                            value={formData.endDate}
                            onChange={handleChange}
                            className={inputClass}
                            disabled={isPending}
                            required
                        />
                    </div>
                </div>

                <div className="grid gap-2">
                    <label htmlFor="premiumAmount" className={labelClass}>{i18n.policyholderExperience.termPremium}</label>
                    <input
                        id="premiumAmount"
                        name="premiumAmount"
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={formData.premiumAmount}
                        onChange={handleChange}
                        className={inputClass}
                        disabled={isPending}
                    />
                </div>

                <div className="grid gap-2">
                    <label htmlFor="premiumCurrency" className={labelClass}>{i18n.policyholderExperience.premiumCurrency}</label>
                    <select id="premiumCurrency" name="premiumCurrency" value={formData.premiumCurrency}
                        onChange={handleChange} className={inputClass} disabled={isPending || !formData.premiumAmount}
                        required={Boolean(formData.premiumAmount)}>
                        <option value="">—</option>
                        {currencies.map(code => <option key={code} value={code}>{code}</option>)}
                    </select>
                </div>

                <div className="grid gap-2">
                    <label htmlFor="nickname" className={labelClass}>{copy.labels.nickname}</label>
                    <input
                        id="nickname"
                        name="nickname"
                        type="text"
                        maxLength={60}
                        value={formData.nickname}
                        onChange={handleChange}
                        className={inputClass}
                        disabled={isPending}
                        aria-describedby="nickname-hint"
                    />
                    <p id="nickname-hint" className="text-caption text-muted-foreground">{copy.labels.nicknameHint}</p>
                </div>

                {isOwner && (
                    <label className="flex items-start gap-2 text-sm text-foreground">
                        <input
                            type="checkbox"
                            name="privateToOwner"
                            checked={formData.privateToOwner}
                            onChange={(e) => setFormData((prev) => ({ ...prev, privateToOwner: e.target.checked }))}
                            className="mt-1"
                            disabled={isPending}
                        />
                        <span>
                            <span className="font-semibold">{copy.labels.privateToOwner}</span>
                            <span className="block text-caption text-muted-foreground">{copy.labels.privateToOwnerHint}</span>
                        </span>
                    </label>
                )}

                <div className="grid gap-2">
                    <label htmlFor="coverageSummary" className={labelClass}>{copy.labels.summary}</label>
                    <textarea
                        id="coverageSummary"
                        name="coverageSummary"
                        value={formData.coverageSummary}
                        onChange={handleChange}
                        className={`${inputClass} h-32 py-3`}
                        disabled={isPending}
                    />
                </div>
            </div>

            <div className="flex items-center gap-3 pt-4 border-t border-border">
                <button
                    type="button"
                    onClick={() => router.back()}
                    disabled={isPending}
                    className="flex-1 h-10 px-4 py-2 bg-card border border-border rounded-lg text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                    {copy.cancel}
                </button>
                <button
                    type="submit"
                    disabled={isPending}
                    className="pw-primary-button flex-1 h-10"
                >
                    {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {isPending ? copy.saving : copy.save}
                </button>
            </div>
        </form>
    )
}
