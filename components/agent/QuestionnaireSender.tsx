"use client"

import { branchLabel } from "@/lib/insurance/taxonomy"
import { questionnaireTitle } from "@/lib/questionnaires/presentation"

import { getBranchIcon } from "@/lib/insurance/branch-icons"
import { useRef, useId, useState, useEffect, useCallback } from "react"
import { getQuestionnaireTemplates, sendQuestionnaire } from "@/app/(protected)/agent/actions"
import { useLanguage } from "@/contexts/LanguageContext"
import { Car, Home, HeartPulse, Shield, PawPrint, FileQuestion } from "lucide-react"
import { useDialog } from "@/hooks/useDialog"

import { Alert } from "@/components/ui/Alert"
import { ListSearch } from "@/components/ui/ListSearch"
import { matchesQuery } from "@/lib/text/fold"
import type { ConnectedClient } from "@/lib/agent/connected-clients"
interface QuestionnaireSenderProps {
    /** The recipient, when the sender opens from one client's page. */
    relationshipId?: string
    customerName?: string
    /** Otherwise the clients to choose from. */
    clients?: ConnectedClient[]
    initialTemplateId?: string
    onSent?: () => void
    /** Controlled open state — omit to keep the component self-triggered. */
    open?: boolean
    onOpenChange?: (open: boolean) => void
    /** Hide the built-in trigger button (e.g. when opened from an external FAB). */
    hideTrigger?: boolean
}

/* Canonical branch icons — see lib/insurance/branch-icons. */

const copy = {
    en: {
        sendRequest: "Questionnaire",
        gatherInsights: "Send a questionnaire",
        requestInfo: "Ask",
        identifyGaps: "for details that are missing from their profile.",
        selectTemplate: "Questionnaire",
        requestSent: "The questionnaire was sent.",
        followUpWhatsApp: "Follow up via WhatsApp",
        sendFailed: "Failed to send. Please try again.",
        cancel: "Cancel",
        close: "Close",
        client: "Client",
        chooseClientHint: "Choose who receives it. They get a message and answer in their account.",
        searchClient: "Search client…",
        noClients: "No client has accepted your connection yet. A questionnaire can be sent once one does.",
        noClientMatch: "No client matches.",
        loadingTemplates: "Loading questionnaires…",
        loadFailed: "The questionnaires could not be loaded. Close this and try again.",
        sendInsightsRequest: "Send questionnaire",
        sending: "Sending...",
        questions: "questions",
        whatsappMessage: 'Hi {name}, I\'ve sent you a questionnaire on PolicyWallet so we can check for any gaps in your coverage. You\'ll find it under "Tasks". Thank you!',
    },
    el: {
        sendRequest: "Ερωτηματολόγιο",
        gatherInsights: "Αποστολή ερωτηματολογίου",
        requestInfo: "Παραλήπτης:",
        identifyGaps: "· Ζητήστε στοιχεία που λείπουν από το προφίλ.",
        selectTemplate: "Ερωτηματολόγιο",
        requestSent: "Το ερωτηματολόγιο στάλθηκε.",
        followUpWhatsApp: "Μήνυμα στο WhatsApp",
        sendFailed: "Αποτυχία αποστολής. Δοκιμάστε ξανά.",
        cancel: "Ακύρωση",
        close: "Κλείσιμο",
        client: "Πελάτης",
        chooseClientHint: "Διαλέξτε ποιος θα το λάβει. Ενημερώνεται με μήνυμα και απαντά από τον λογαριασμό του.",
        searchClient: "Αναζήτηση πελάτη…",
        noClients: "Κανένας πελάτης δεν έχει αποδεχτεί ακόμη τη σύνδεσή σας. Το ερωτηματολόγιο στέλνεται μόλις γίνει η αποδοχή.",
        noClientMatch: "Δεν βρέθηκε πελάτης.",
        loadingTemplates: "Φόρτωση ερωτηματολογίων…",
        loadFailed: "Τα ερωτηματολόγια δεν φορτώθηκαν. Κλείστε το παράθυρο και δοκιμάστε ξανά.",
        sendInsightsRequest: "Αποστολή ερωτηματολογίου",
        sending: "Αποστολή...",
        questions: "ερωτήσεις",
        whatsappMessage: 'Γεια σας {name}, σας έστειλα ένα ερωτηματολόγιο στο PolicyWallet για να δούμε αν υπάρχουν κενά στην κάλυψή σας. Θα το βρείτε στην ενότητα «Εκκρεμότητες». Ευχαριστώ!',
    },
} as const

export function QuestionnaireSender({ relationshipId, customerName, clients, initialTemplateId, onSent, open, onOpenChange, hideTrigger }: QuestionnaireSenderProps) {
    const [internalOpen, setInternalOpen] = useState(false)
    const isControlled = open !== undefined
    const isOpen = isControlled ? open : internalOpen
    const setIsOpen = useCallback((next: boolean) => {
        if (!isControlled) setInternalOpen(next)
        onOpenChange?.(next)
    }, [isControlled, onOpenChange])
    // Ad-hoc overlay with no trap/Escape/dialog role until now. Sending guards the
    // close, matching the backdrop's existing `!isSending` behaviour.
    const qsDialogRef = useDialog<HTMLDivElement>(() => { if (!isSendingRef.current) setIsOpen(false) }, isOpen)
    const qsTitleId = useId()
    const [templates, setTemplates] = useState<any[]>([])
    const [selectedTemplate, setSelectedTemplate] = useState(initialTemplateId ?? "")
    const [loadState, setLoadState] = useState<"loading" | "ready" | "failed">("loading")
    const [clientQuery, setClientQuery] = useState("")
    const [chosen, setChosen] = useState<ConnectedClient | null>(null)
    const recipient: ConnectedClient | null = relationshipId ? { relationshipId, name: customerName ?? "" } : chosen
    const matchingClients = (clients ?? []).filter((c) => matchesQuery(clientQuery, c.name))
    const [isSending, setIsSending] = useState(false)
    const isSendingRef = useRef(false)
    useEffect(() => { isSendingRef.current = isSending }, [isSending])
    const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle')
    const { language } = useLanguage()
    const t = copy[language === "el" ? "el" : "en"]
    const questionsLabel = t.questions // captured here because `t` is shadowed by the template map var below

    useEffect(() => {
        if (!isOpen) return
        setStatus("idle")
        setLoadState("loading")
        getQuestionnaireTemplates()
            .then((loaded) => { setTemplates(loaded); setLoadState("ready") })
            .catch(() => setLoadState("failed"))
    }, [isOpen])

    const handleSend = async () => {
        if (!selectedTemplate || !recipient) return
        setIsSending(true)
        try {
            await sendQuestionnaire(recipient.relationshipId, selectedTemplate)
            setStatus('success')
            // Stays open: the WhatsApp link below is only useful while it shows.
            onSent?.()
        } catch (error) {
            console.error(error)
            setStatus('error')
        } finally {
            setIsSending(false)
        }
    }

    return (
        <>
            {!hideTrigger && (
                <button
                    onClick={() => setIsOpen(true)}
                    className="group flex items-center gap-2 px-3 py-1.5 bg-primary-soft text-primary dark:text-mint rounded-lg text-xs font-semibold hover:bg-primary hover:text-primary-foreground transition-all"
                >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                    </svg>
                    {t.sendRequest}
                </button>
            )}

            {isOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                    <div
                        className="absolute inset-0 bg-black/40 backdrop-blur-sm animate-in fade-in duration-300"
                        onClick={() => !isSending && setIsOpen(false)}
                    />

                    <div ref={qsDialogRef} role="dialog" aria-modal="true" aria-labelledby={qsTitleId} tabIndex={-1} className="relative bg-card rounded-2xl w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden shadow-2xl border border-border animate-in zoom-in-95 slide-in-from-bottom-8 duration-500">
                        <div className="p-5 sm:p-6 overflow-y-auto flex-1 min-h-0">
                            <div className="w-12 h-12 bg-primary-soft rounded-2xl flex items-center justify-center text-primary dark:text-mint mb-6">
                                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
                                </svg>
                            </div>

                            <h3 id={qsTitleId} className="text-title font-semibold text-foreground mb-2">
                                {t.gatherInsights}
                            </h3>
                            <p className="text-muted-foreground text-sm mb-5 leading-relaxed">
                                {recipient ? <>{t.requestInfo} <span className="font-semibold text-foreground">{recipient.name}</span> {t.identifyGaps}</> : t.chooseClientHint}
                            </p>

                            <div className={status === "success" ? "hidden" : "space-y-6"}>
                                {!relationshipId && (
                                    <fieldset>
                                        <legend className="mb-3 block text-caption font-semibold text-muted-foreground">{t.client}</legend>
                                        {(clients ?? []).length === 0 ? (
                                            <p className="text-sm text-muted-foreground">{t.noClients}</p>
                                        ) : (
                                            <>
                                                {(clients ?? []).length > 6 && <ListSearch value={clientQuery} onChange={setClientQuery} label={t.searchClient} className="mb-2" />}
                                                <div className="max-h-56 space-y-1 overflow-y-auto rounded-2xl border border-border p-1">
                                                    {matchingClients.map((client) => (
                                                        <label key={client.relationshipId} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 text-sm text-foreground hover:bg-muted has-[:checked]:bg-primary-tint">
                                                            <input
                                                                type="radio"
                                                                name="questionnaire-client"
                                                                checked={chosen?.relationshipId === client.relationshipId}
                                                                onChange={() => setChosen(client)}
                                                                className="h-4 w-4 shrink-0 accent-primary"
                                                            />
                                                            <span className="min-w-0 [overflow-wrap:anywhere]">{client.name}</span>
                                                        </label>
                                                    ))}
                                                    {matchingClients.length === 0 && <p className="p-3 text-sm text-muted-foreground">{t.noClientMatch}</p>}
                                                </div>
                                            </>
                                        )}
                                    </fieldset>
                                )}
                                <div>
                                    <span id="questionnaire-template-label" className="block text-caption font-semibold text-muted-foreground mb-3">
                                        {t.selectTemplate}
                                    </span>
                                    <div role="group" aria-labelledby="questionnaire-template-label" className="grid grid-cols-1 gap-3">
                                        {loadState === "loading" && <p role="status" className="text-sm text-muted-foreground">{t.loadingTemplates}</p>}
                                        {loadState === "failed" && <Alert variant="error">{t.loadFailed}</Alert>}
                                        {/* Opened on one questionnaire, it shows that one. */}
                                        {templates.filter((tpl) => !initialTemplateId || tpl.id === initialTemplateId).map(t => {
                                            const Icon = getBranchIcon(t.lineOfBusiness)
                                            const questionCount = Array.isArray(t.questions) ? t.questions.length : 0
                                            return (
                                                <button
                                                    key={t.id}
                                                    type="button"
                                                    aria-pressed={selectedTemplate === t.id}
                                                    onClick={() => setSelectedTemplate(t.id)}
                                                    className={`flex items-center gap-3 p-4 rounded-2xl border-2 transition-all text-left ${selectedTemplate === t.id
                                                        ? 'border-primary dark:border-mint bg-primary-tint'
                                                        : 'border-border hover:border-border bg-muted'
                                                        }`}
                                                >
                                                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${selectedTemplate === t.id
                                                        ? 'bg-primary text-primary-foreground'
                                                        : 'bg-muted text-muted-foreground'
                                                        }`}>
                                                        <Icon className="w-4 h-4" />
                                                    </div>
                                                    <div className="flex-1 min-w-0">
                                                        <p className={`font-bold text-sm ${selectedTemplate === t.id ? 'text-primary dark:text-mint' : 'text-foreground'}`}>
                                                            {questionnaireTitle(t, language)}
                                                        </p>
                                                        <p className="text-caption text-muted-foreground mt-0.5">
                                                            {branchLabel(t.lineOfBusiness, language)} · {questionCount} {questionsLabel}
                                                        </p>
                                                    </div>
                                                    {selectedTemplate === t.id && (
                                                        <div className="w-5 h-5 bg-primary rounded-full flex items-center justify-center text-primary-foreground flex-shrink-0">
                                                            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M5 13l4 4L19 7" strokeWidth="3" /></svg>
                                                        </div>
                                                    )}
                                                </button>
                                            )
                                        })}
                                    </div>
                                </div>
                            </div>

                            {status === 'success' && (
                                <div className="mt-6 flex flex-col gap-4 animate-in fade-in slide-in-from-top-2">
                                    <div className="p-4 bg-primary-soft text-status-success rounded-2xl text-sm font-bold flex items-center gap-3">
                                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M5 13l4 4L19 7" strokeWidth="2" /></svg>
                                        {t.requestSent}
                                    </div>
                                    <a
                                        href={`https://wa.me/?text=${encodeURIComponent(t.whatsappMessage.replace('{name}', recipient?.name ?? ''))}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="pw-soft-button"
                                    >
                                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.890-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" /></svg>
                                        {t.followUpWhatsApp}
                                    </a>
                                </div>
                            )}
                            {status === 'error' && (
                                <Alert variant="error" className="mt-6 animate-in fade-in slide-in-from-top-2">{t.sendFailed}</Alert>
                            )}
                        </div>

                        <div className="flex flex-shrink-0 flex-col-reverse gap-3 border-t border-border p-5 sm:flex-row sm:justify-end">
                            <button
                                onClick={() => setIsOpen(false)}
                                disabled={isSending}
                                className="pw-soft-button"
                            >
                                {status === 'success' ? t.close : t.cancel}
                            </button>
                            <button
                                onClick={handleSend}
                                disabled={isSending || !selectedTemplate || !recipient}
                                aria-busy={isSending}
                                className={status === 'success' ? 'hidden' : 'pw-primary-button'}
                            >
                                {isSending ? (
                                    <div className="flex items-center justify-center gap-2">
                                        <svg className="animate-spin h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                        </svg>
                                        {t.sending}
                                    </div>
                                ) : t.sendInsightsRequest}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    )
}
