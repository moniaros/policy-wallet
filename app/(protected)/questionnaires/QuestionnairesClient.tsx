"use client"

import { questionnaireTitle } from "@/lib/questionnaires/presentation"

import { useId, useMemo, useState } from "react"
import { useLanguage } from "@/contexts/LanguageContext"
import { normalizeBranch } from "@/lib/insurance/taxonomy"
import {
    ClipboardList, Plus, Trash2, Pencil, Eye, Send,
    CheckCircle2, Clock, FileQuestion,
    AlertCircle, X
} from "lucide-react"
import type { TemplateData, InstanceData } from "./actions"
import { cleanTemplateInput, newQuestionId, parseOptions, type TemplateQuestion, type QuestionType } from "@/lib/questionnaires/template-input"
import type { ConnectedClient } from "@/lib/agent/connected-clients"
import { QuestionnaireSender } from "@/components/agent/QuestionnaireSender"
import { ListSearch } from "@/components/ui/ListSearch"
import { matchesQuery } from "@/lib/text/fold"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { createTemplate, updateTemplate, deleteTemplate, analyzeQuestionnaireResponse } from "./actions"
import { EmptyState } from "@/components/ui/EmptyState"
import { ConfirmDialog } from "@/components/ui/ConfirmDialog"
import { CardHead } from "@/components/dashboard/home/CardHead"
import { toast } from "sonner"
import { useDialog } from "@/hooks/useDialog"
import { TableShell } from "@/components/ui/TableShell"

import { SortableColumn, MobileSortControl, useTableSort, applySort } from "@/components/ui/SortableColumn"
import { resolveLocale } from "@/lib/i18n/format"
const copy = {
    en: {
        title: "Questionnaire Manager",
        subtitle: "Pick a questionnaire, send it to a client and read the answers here.",
        templates: "Templates",
        sent: "Sent Questionnaires",
        createNew: "Create Template",
        system: "Ready-made",
        custom: "Your own",
        questions: "questions",
        sentCount: "sent by you",
        editTemplate: "Edit",
        moreQuestions: "+{n} more",
        namePlaceholder: "e.g. Annual coverage check",
        errorNameRequired: "Give the template a name",
        errorAddQuestion: "Add at least one question",
        errorQuestionText: "Every question needs its text",
        deleteTemplate: "Delete",
        deleteTemplateTitle: "Delete this template?",
        deleteTemplateBody: "The template is removed from your library. Questionnaires already sent keep their answers.",
        deleteTemplateFailed: "The template could not be deleted. Please try again.",
        saveTemplateFailed: "The template could not be saved. Please try again.",
        templateName: "Template Name",
        lob: "Line of Business",
        addQuestion: "Add Question",
        questionLabel: "Question text (EN)",
        questionLabelEl: "Question text (EL)",
        questionType: "Type",
        removeQuestion: "Remove question",
        markRequired: "Required question",
        required: "Required",
        optional: "Optional",
        options: "Options EN (comma-separated)",
        optionsEl: "Options EL (comma-separated)",
        save: "Save Template",
        cancel: "Cancel",
        customer: "Customer",
        sortLabel: "Sort",
        defaultOrder: "Default order",
        template: "Template",
        status: "Status",
        sentAt: "Sent",
        pending: "Pending",
        completed: "Completed",
        viewAnswers: "View answers",
        openFailed: "The answers could not be opened. Please try again.",
        send: "Send",
        search: "Search client or questionnaire…",
        noMatch: "No questionnaire matches your search.",
        noMatchHint: "Search by the client's name or the questionnaire's title.",
        clearSearch: "Clear search",
        close: "Close",
        planNone: "Your own templates need the Starter plan or higher. The ready-made ones can be sent now.",
        planLimit: "Your plan includes {n} templates of your own and you have used them all.",
        seePlans: "See plans",
        errorOptions: "A list question needs at least two options",
        savedTemplate: "Template saved",
        discardTitle: "Discard your changes?",
        discardBody: "What you have written in this template has not been saved.",
        discard: "Discard",
        keepEditing: "Keep editing",
        oneLanguage: "One language is enough: the other falls back to it.",
        notAnswered: "Not answered",
        noTemplates: "No templates yet",
        noTemplatesDesc: "Build a reusable questionnaire to capture client needs and detect coverage gaps faster.",
        noInstances: "No sent questionnaires yet",
        noInstancesDesc: "Choose a questionnaire and send it to a client. The answers appear here.",
        chooseQuestionnaire: "Choose a questionnaire",
        flagsTitle: "Answered «Yes» on",
        flags: { claims: "Previous claims", preexisting: "Pre-existing conditions", earthquake: "Earthquake", flood: "Flood" },
        linesTitle: "Lines with no policy you can see",
        linesNote: "The client may hold policies they have not shared with you.",
        answers: "Answers",
        text: "Text",
        number: "Number",
        boolean: "Yes/No",
        select: "Dropdown",
    },
    el: {
        title: "Διαχείριση ερωτηματολογίων",
        subtitle: "Διαλέξτε ερωτηματολόγιο, στείλτε το σε πελάτη και διαβάστε εδώ τις απαντήσεις.",
        templates: "Πρότυπα",
        sent: "Απεσταλμένα",
        createNew: "Νέο πρότυπο",
        system: "Έτοιμο",
        custom: "Δικό σας",
        questions: "ερωτήσεις",
        sentCount: "αποστολές σας",
        editTemplate: "Επεξεργασία",
        moreQuestions: "+{n} ακόμη",
        namePlaceholder: "π.χ. Ετήσιος έλεγχος κάλυψης",
        errorNameRequired: "Δώστε ένα όνομα στο πρότυπο",
        errorAddQuestion: "Προσθέστε τουλάχιστον μία ερώτηση",
        errorQuestionText: "Κάθε ερώτηση χρειάζεται κείμενο",
        deleteTemplate: "Διαγραφή",
        deleteTemplateTitle: "Διαγραφή του προτύπου;",
        deleteTemplateBody: "Το πρότυπο αφαιρείται από τη βιβλιοθήκη σας. Τα ερωτηματολόγια που έχουν ήδη σταλεί διατηρούν τις απαντήσεις τους.",
        deleteTemplateFailed: "Το πρότυπο δεν διαγράφηκε. Δοκιμάστε ξανά.",
        saveTemplateFailed: "Το πρότυπο δεν αποθηκεύτηκε. Δοκιμάστε ξανά.",
        templateName: "Όνομα προτύπου",
        lob: "Κλάδος ασφάλισης",
        addQuestion: "Προσθήκη ερώτησης",
        questionLabel: "Κείμενο ερώτησης (EN)",
        questionLabelEl: "Κείμενο ερώτησης (EL)",
        questionType: "Τύπος",
        removeQuestion: "Αφαίρεση ερώτησης",
        markRequired: "Υποχρεωτική ερώτηση",
        required: "Υποχρεωτικό",
        optional: "Προαιρετικό",
        options: "Επιλογές EN (χωρισμένες με κόμμα)",
        optionsEl: "Επιλογές EL (χωρισμένες με κόμμα)",
        save: "Αποθήκευση",
        cancel: "Ακύρωση",
        customer: "Πελάτης",
        sortLabel: "Ταξινόμηση",
        defaultOrder: "Προεπιλεγμένη σειρά",
        template: "Πρότυπο",
        status: "Κατάσταση",
        sentAt: "Αποστολή",
        pending: "Αναμονή",
        completed: "Ολοκληρωμένο",
        viewAnswers: "Προβολή απαντήσεων",
        openFailed: "Οι απαντήσεις δεν άνοιξαν. Δοκιμάστε ξανά.",
        send: "Αποστολή",
        search: "Αναζήτηση πελάτη ή ερωτηματολογίου…",
        noMatch: "Κανένα ερωτηματολόγιο δεν ταιριάζει με την αναζήτησή σας.",
        noMatchHint: "Αναζητήστε με το όνομα του πελάτη ή τον τίτλο του ερωτηματολογίου.",
        clearSearch: "Καθαρισμός αναζήτησης",
        close: "Κλείσιμο",
        planNone: "Τα δικά σας πρότυπα χρειάζονται το πρόγραμμα Starter ή ανώτερο. Τα έτοιμα στέλνονται από τώρα.",
        planLimit: "Το πρόγραμμά σας περιλαμβάνει {n} δικά σας πρότυπα και τα έχετε χρησιμοποιήσει όλα.",
        seePlans: "Δείτε τα προγράμματα",
        errorOptions: "Η ερώτηση με λίστα χρειάζεται τουλάχιστον δύο επιλογές",
        savedTemplate: "Το πρότυπο αποθηκεύτηκε",
        discardTitle: "Απόρριψη αλλαγών;",
        discardBody: "Όσα γράψατε σε αυτό το πρότυπο δεν έχουν αποθηκευτεί.",
        discard: "Απόρριψη",
        keepEditing: "Συνέχεια επεξεργασίας",
        oneLanguage: "Αρκεί η μία γλώσσα: η άλλη δείχνει το ίδιο κείμενο.",
        notAnswered: "Δεν απαντήθηκε",
        noTemplates: "Δεν υπάρχουν πρότυπα",
        noTemplatesDesc: "Δημιουργήστε ένα επαναχρησιμοποιήσιμο ερωτηματολόγιο για να καταγράφετε ανάγκες πελατών και να εντοπίζετε κενά κάλυψης πιο γρήγορα.",
        noInstances: "Δεν υπάρχουν απεσταλμένα ερωτηματολόγια",
        noInstancesDesc: "Διαλέξτε ένα ερωτηματολόγιο και στείλτε το σε πελάτη. Οι απαντήσεις εμφανίζονται εδώ.",
        chooseQuestionnaire: "Επιλογή ερωτηματολογίου",
        flagsTitle: "Θετική απάντηση για",
        flags: { claims: "Προηγούμενες ζημιές", preexisting: "Προϋπάρχουσες παθήσεις", earthquake: "Σεισμό", flood: "Πλημμύρα" },
        linesTitle: "Κλάδοι χωρίς ασφαλιστήριο που να βλέπετε",
        linesNote: "Ο πελάτης μπορεί να έχει ασφαλιστήρια που δεν έχει κοινοποιήσει σε εσάς.",
        answers: "Απαντήσεις",
        text: "Κείμενο",
        number: "Αριθμός",
        boolean: "Ναι/Όχι",
        select: "Λίστα",
    },
}

const LOB_OPTIONS = [
    { value: "motor", label: "Motor", labelEl: "Αυτοκίνητο" },
    { value: "home", label: "Home", labelEl: "Κατοικία" },
    { value: "health", label: "Health", labelEl: "Υγεία" },
    { value: "life", label: "Life", labelEl: "Ζωή" },
    { value: "pet", label: "Pet", labelEl: "Κατοικίδιο" },
    { value: "travel", label: "Travel", labelEl: "Ταξίδι" },
    { value: "liability", label: "Liability", labelEl: "Ευθύνη" },
    { value: "other", label: "Other", labelEl: "Άλλο" },
]

interface Props {
    templates: TemplateData[]
    instances: InstanceData[]
    /** Clients who can receive one. */
    clients: ConnectedClient[]
    /** How many templates of their own this plan allows; null is no limit. */
    ownTemplateLimit: number | null
}

type QSortKey = "customer" | "template" | "status" | "sentAt"

// State pills on the status TOKENS, the state as a word: no palette literals,
// no CSS uppercase (Greek capitals drop the tonos).
const pill = "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-caption font-semibold"

export function QuestionnairesClient({ templates, instances, clients, ownTemplateLimit }: Props) {
    const { language } = useLanguage()
    const t = copy[language === "el" ? "el" : "en"]
    const [tab, setTab] = useState<"templates" | "sent">("templates")
    const [showBuilder, setShowBuilder] = useState(false)
    const [editingId, setEditingId] = useState<string | null>(null)
    const [sending, setSending] = useState<string | null>(null)
    const router = useRouter()
    const ownCount = templates.filter((tp) => !tp.isSystem).length
    const canCreate = ownTemplateLimit === null || ownCount < ownTemplateLimit


    return (
        <div className="pw-page-shell">
            <div className="mx-auto max-w-page-wide space-y-4 px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8">
                {/* Header — what the screen is, with its ONE primary action to the
                    right. The «ΕΡΩΤΗΜΑΤΟΛΟΓΙΑ» eyebrow is gone: the heading carries
                    its own weight, and CSS uppercase strips the tonos off Greek. */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                        <h1 className="text-h3 font-semibold tracking-tight text-foreground">{t.title}</h1>
                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t.subtitle}</p>
                    </div>
                    <button
                        type="button"
                        onClick={() => { setShowBuilder(true); setEditingId(null) }}
                        disabled={!canCreate}
                        className="pw-soft-button w-full sm:w-auto"
                    >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        {t.createNew}
                    </button>
                </div>
                {/* Said before the form is filled in, not after it is refused. */}
                {!canCreate && (
                    <p className="text-caption text-muted-foreground">
                        {ownTemplateLimit === 0 ? t.planNone : t.planLimit.replace("{n}", String(ownTemplateLimit))}{" "}
                        <Link href="/agent/pricing" className="inline-flex min-h-6 items-center font-semibold text-primary underline underline-offset-4 dark:text-mint">{t.seePlans}</Link>
                    </p>
                )}

                {/* View switch on the segmented recipe — aria-pressed drives the
                    active look, so the visual cannot disagree with what assistive
                    tech is told. A view is switched with a segment; an action is a
                    pill. */}
                <div className="pw-segmented pw-scroll-strip">
                    <button
                        type="button"
                        onClick={() => setTab("templates")}
                        aria-pressed={tab === "templates"}
                        className="pw-segment"
                    >
                        <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                        {t.templates}
                        <span className="tabular-nums font-medium">{templates.length}</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setTab("sent")}
                        aria-pressed={tab === "sent"}
                        className="pw-segment"
                    >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        {t.sent}
                        <span className="tabular-nums font-medium">{instances.length}</span>
                    </button>
                </div>

                {/* Builder modal */}
                {showBuilder && (
                    <TemplateBuilder
                        t={t}
                        language={language}
                        editingTemplate={editingId ? templates.find((tp) => tp.id === editingId) : undefined}
                        onClose={() => { setShowBuilder(false); setEditingId(null) }}
                    />
                )}

                {/* Templates tab */}
                {tab === "templates" && (
                    <TemplatesGrid
                        templates={templates}
                        t={t}
                        language={language}
                        onEdit={(id) => { setEditingId(id); setShowBuilder(true) }}
                        onSend={setSending}
                    />
                )}

                {/* Sent tab */}
                {tab === "sent" && (
                    <SentList instances={instances} t={t} language={language} onChoose={() => setTab("templates")} />
                )}
                <QuestionnaireSender
                    key={sending ?? "closed"}
                    clients={clients}
                    initialTemplateId={sending ?? undefined}
                    open={sending !== null}
                    onOpenChange={(open) => { if (!open) setSending(null) }}
                    onSent={() => router.refresh()}
                    hideTrigger
                />
            </div>
        </div>
    )
}

// ── Templates Grid ──

function TemplatesGrid({ templates, t, language, onEdit, onSend }: {
    templates: TemplateData[]
    t: typeof copy.en
    language: string
    onEdit: (id: string) => void
    onSend: (id: string) => void
}) {
    // Deleting a template used to be a single unconfirmed click with no pending
    // state and no error surface — irreversible and silent on failure. Routed
    // through the shared ConfirmDialog, which owns the pending state and blocks
    // a double-fire while the action is in flight.
    const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)

    const handleDelete = async (id: string) => {
        try {
            // deleteTemplate RETURNS { error } for a refused delete (system
            // template, or one owned by another advisor) rather than throwing.
            // Only the throw was handled, so a refusal looked like success: the
            // dialog closed and the template stayed in the list unexplained.
            const result = await deleteTemplate(id)
            if (result && "error" in result && result.error) {
                toast.error(t.deleteTemplateFailed)
                return
            }
            setPendingDeleteId(null)
        } catch {
            toast.error(t.deleteTemplateFailed)
        }
    }

    if (templates.length === 0) {
        return (
            <EmptyState
                icon={FileQuestion}
                headline={t.noTemplates}
                description={t.noTemplatesDesc}
            />
        )
    }

    return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {templates.map((tpl) => (
                /* One white card per template: the template as the card head with
                   its kind as the meta pill, facts as a caption, the first
                   questions as a list, and — for a custom template — the row
                   actions as ALWAYS-VISIBLE soft pills. They used to appear only
                   on hover, which a touch user never gets and a keyboard user
                   reached blind. */
                <div key={tpl.id} className="pw-card pw-pad flex flex-col">
                    <CardHead
                        icon={ClipboardList}
                        title={questionnaireTitle(tpl, language)}
                    />
                    <p className="mt-2 text-caption text-muted-foreground">
                        {tpl.isSystem ? t.system : t.custom} · {normalizeBranch(tpl.lineOfBusiness).label[language === 'el' ? 'el' : 'en']} · {tpl.questions.length} {t.questions}{tpl.instanceCount > 0 && ` · ${t.sentCount}: ${tpl.instanceCount}`}
                    </p>

                    {/* Question preview */}
                    <div className="mt-3 flex-1">
                        <ol className="space-y-1.5">
                            {tpl.questions.slice(0, 3).map((q, i) => (
                                <li key={i} className="flex items-center gap-2 text-caption text-muted-foreground">
                                    <span className="grid h-5 w-5 flex-shrink-0 place-items-center rounded-md bg-muted text-caption font-semibold tabular-nums text-foreground" aria-hidden="true">
                                        {i + 1}
                                    </span>
                                    <span className="truncate">{language === "el" && q.labelEl ? q.labelEl : q.label}</span>
                                </li>
                            ))}
                        </ol>
                        {tpl.questions.length > 3 && (
                            <p className="mt-1.5 pl-7 text-caption text-muted-foreground">{t.moreQuestions.replace("{n}", String(tpl.questions.length - 3))}</p>
                        )}
                    </div>

                    <div className="mt-4 flex gap-2 border-t border-border pt-3">
                        <button
                            type="button"
                            onClick={() => onSend(tpl.id)}
                            aria-label={`${t.send}: ${questionnaireTitle(tpl, language)}`}
                            className="pw-primary-button flex-1"
                        >
                            <Send className="h-4 w-4" aria-hidden="true" />
                            {t.send}
                        </button>
                        {!tpl.isSystem && (
                            <>
                                <button
                                    type="button"
                                    onClick={() => onEdit(tpl.id)}
                                    aria-label={`${t.editTemplate}: ${questionnaireTitle(tpl, language)}`}
                                    className="pw-soft-button h-11 w-11 px-0"
                                >
                                    <Pencil className="h-4 w-4" aria-hidden="true" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setPendingDeleteId(tpl.id)}
                                    aria-label={`${t.deleteTemplate}: ${questionnaireTitle(tpl, language)}`}
                                    className="pw-soft-button h-11 w-11 px-0 text-status-danger"
                                >
                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </button>
                            </>
                        )}
                    </div>
                </div>
            ))}
            <ConfirmDialog
                open={pendingDeleteId !== null}
                onOpenChange={(open) => { if (!open) setPendingDeleteId(null) }}
                title={t.deleteTemplateTitle}
                description={t.deleteTemplateBody}
                confirmLabel={t.deleteTemplate}
                destructive
                onConfirm={() => handleDelete(pendingDeleteId!)}
            />
        </div>
    )
}

// ── Template Builder ──

/** A question as it is being typed: the option lists stay raw text until saved. */
type DraftQuestion = TemplateQuestion & { optionsEn: string; optionsEl: string }
const toDraft = (q: TemplateQuestion): DraftQuestion => ({
    ...q,
    optionsEn: q.options?.map((o) => o.label).join(", ") ?? "",
    optionsEl: q.options?.map((o) => o.labelEl || o.label).join(", ") ?? "",
})

function TemplateBuilder({ t, language, editingTemplate, onClose }: {
    t: typeof copy.en
    language: string
    editingTemplate?: TemplateData
    onClose: () => void
}) {
    const { t: gt } = useLanguage()
    const [name, setName] = useState(editingTemplate?.name || "")
    // Mounted only while open, so the trap is unconditional here.
    const [dirty, setDirty] = useState(false)
    const [confirmDiscard, setConfirmDiscard] = useState(false)
    // A stray tap outside the form used to throw away a half-written template.
    const requestClose = () => (dirty ? setConfirmDiscard(true) : onClose())
    const builderDialogRef = useDialog<HTMLDivElement>(requestClose, !confirmDiscard)
    const builderTitleId = useId()
    const [lob, setLob] = useState(editingTemplate?.lineOfBusiness || "motor")
    const [questions, setQuestions] = useState<DraftQuestion[]>(() =>
        editingTemplate ? editingTemplate.questions.map(toDraft) : [toDraft({ id: newQuestionId(), type: "text", label: "", labelEl: "", required: false })]
    )
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState("")

    const addQuestion = () => {
        setDirty(true)
        setQuestions([...questions, toDraft({ id: newQuestionId(), type: "text", label: "", labelEl: "", required: false })])
    }

    const updateQuestion = (index: number, change: Partial<DraftQuestion>) => {
        setDirty(true)
        setQuestions(questions.map((q, i) => (i === index ? { ...q, ...change } : q)))
    }

    const removeQuestion = (index: number) => {
        setDirty(true)
        setQuestions(questions.filter((_, i) => i !== index))
    }

    const reasons: Record<string, string> = {
        NAME: t.errorNameRequired,
        QUESTIONS: t.errorAddQuestion,
        QUESTION_TEXT: t.errorQuestionText,
        OPTIONS: t.errorOptions,
        PLAN_NONE: t.planNone,
    }

    const handleSave = async () => {
        const parsed = cleanTemplateInput({
            name,
            lineOfBusiness: lob,
            questions: questions.map(({ optionsEn, optionsEl, ...q }) => ({
                ...q,
                options: q.type === "select" ? parseOptions(optionsEn, optionsEl, q.options) : undefined,
            })),
        })
        if (!parsed.ok) return setError(reasons[parsed.error] ?? t.saveTemplateFailed)

        setSaving(true)
        setError("")

        try {
            const result = editingTemplate
                ? await updateTemplate(editingTemplate.id, parsed.data)
                : await createTemplate(parsed.data)

            if (result.error) {
                setError("limit" in result ? t.planLimit.replace("{n}", String(result.limit)) : reasons[result.error] ?? t.saveTemplateFailed)
                return
            }
            toast.success(t.savedTemplate)
            onClose()
        } catch {
            // setSaving(false) used to sit after a bare await, so a transport
            // failure pinned the builder on "Saving…" with the advisor's whole
            // template still unsaved in the form.
            setError(t.saveTemplateFailed)
        } finally {
            setSaving(false)
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4 pt-16">
            <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" onClick={requestClose} />
            <div
                ref={builderDialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={builderTitleId}
                tabIndex={-1}
                className="pw-card relative mb-16 w-full max-w-2xl shadow-xl"
            >
                <div className="pw-pad">
                    <div className="flex items-center justify-between gap-3">
                        <h2 id={builderTitleId} className="text-title font-semibold text-foreground">
                            {editingTemplate ? t.editTemplate : t.createNew}
                        </h2>
                        <button type="button" onClick={requestClose} aria-label={t.close} className="pw-soft-button h-11 w-11 shrink-0 px-0">
                            <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                    </div>

                    {/* Meta */}
                    <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                            <label htmlFor="qtpl-name" className="mb-1.5 block text-caption font-medium text-muted-foreground">{t.templateName}</label>
                            <input
                                id="qtpl-name"
                                type="text"
                                value={name}
                                maxLength={120}
                                onChange={(e) => { setName(e.target.value); setDirty(true) }}
                                className="pw-input"
                                placeholder={t.namePlaceholder}
                            />
                        </div>
                        <div>
                            <label htmlFor="qtpl-lob" className="mb-1.5 block text-caption font-medium text-muted-foreground">{t.lob}</label>
                            <select
                                id="qtpl-lob"
                                value={lob}
                                onChange={(e) => { setLob(e.target.value); setDirty(true) }}
                                className="pw-input"
                            >
                                {LOB_OPTIONS.map((o) => (
                                    <option key={o.value} value={o.value}>
                                        {language === "el" ? o.labelEl : o.label}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>

                    {/* Questions — each one a sub-card inside the dialog card. */}
                    <p className="mt-6 text-caption text-muted-foreground">{t.oneLanguage}</p>
                    <div className="mt-3 space-y-3">
                        {questions.map((q, i) => (
                            <div key={q.id} className="pw-subcard p-3 sm:p-4">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-caption font-semibold text-muted-foreground">
                                        {i + 1}.
                                    </span>
                                    <div className="flex-1" />
                                    <select
                                        aria-label={`${t.questionType} ${i + 1}`}
                                        value={q.type}
                                        onChange={(e) => updateQuestion(i, { type: e.target.value as QuestionType })}
                                        className="pw-input pw-input-sm w-auto"
                                    >
                                        <option value="text">{t.text}</option>
                                        <option value="number">{t.number}</option>
                                        <option value="boolean">{t.boolean}</option>
                                        <option value="select">{t.select}</option>
                                    </select>
                                    {/* A toggle, not a status: the pressed state is the
                                        ink pill, and the word changes with it, so the
                                        state never rests on colour alone. */}
                                    <button
                                        type="button"
                                        aria-pressed={q.required}
                                        aria-label={`${t.markRequired} ${i + 1}`}
                                        onClick={() => updateQuestion(i, { required: !q.required })}
                                        className={`pw-soft-button ${q.required ? "bg-foreground text-background" : ""}`}
                                    >
                                        {q.required ? t.required : t.optional}
                                    </button>
                                    <button
                                        type="button"
                                        aria-label={`${t.removeQuestion} ${i + 1}`}
                                        onClick={() => removeQuestion(i)}
                                        className="pw-soft-button h-11 w-11 px-0 text-status-danger"
                                    >
                                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                </div>

                                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    {(language === "el" ? (["labelEl", "label"] as const) : (["label", "labelEl"] as const)).map((field) => {
                                        const label = field === "label" ? t.questionLabel : t.questionLabelEl
                                        return (
                                            <input
                                                key={field}
                                                type="text"
                                                value={q[field] || ""}
                                                maxLength={500}
                                                aria-label={`${label} ${i + 1}`}
                                                onChange={(e) => updateQuestion(i, { [field]: e.target.value })}
                                                placeholder={label}
                                                className="pw-input pw-input-sm"
                                            />
                                        )
                                    })}
                                </div>

                                {q.type === "select" && (
                                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        {(language === "el" ? (["optionsEl", "optionsEn"] as const) : (["optionsEn", "optionsEl"] as const)).map((field) => {
                                            const label = field === "optionsEn" ? t.options : t.optionsEl
                                            return (
                                                <input
                                                    key={field}
                                                    type="text"
                                                    value={q[field]}
                                                    aria-label={`${label} ${i + 1}`}
                                                    onChange={(e) => updateQuestion(i, { [field]: e.target.value })}
                                                    placeholder={label}
                                                    className="pw-input pw-input-sm"
                                                />
                                            )
                                        })}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>

                    <button
                        type="button"
                        onClick={addQuestion}
                        className="pw-soft-button mt-4 w-full"
                    >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        {t.addQuestion}
                    </button>

                    {error && (
                        <p role="alert" className="mt-4 flex items-center gap-1 text-caption font-semibold text-status-danger">
                            <AlertCircle className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" /> {error}
                        </p>
                    )}
                </div>

                <div className="flex gap-3 border-t border-border px-4 py-4 sm:px-6">
                    <button type="button" onClick={requestClose} className="pw-soft-button flex-1">
                        {t.cancel}
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={saving}
                        aria-busy={saving}
                        className="pw-primary-button flex-[2]"
                    >
                        {saving ? gt.common.loading : t.save}
                    </button>
                </div>
            </div>
            <ConfirmDialog
                open={confirmDiscard}
                onOpenChange={setConfirmDiscard}
                title={t.discardTitle}
                description={t.discardBody}
                confirmLabel={t.discard}
                cancelLabel={t.keepEditing}
                destructive
                onConfirm={onClose}
            />
        </div>
    )
}

// ── Sent Questionnaires List ──

function SentList({ instances, t, language, onChoose }: {
    instances: InstanceData[]
    t: typeof copy.en
    language: string
    onChoose: () => void
}) {
    const { t: gt } = useLanguage()
    const lang = language === "el" ? "el" : "en"
    const [query, setQuery] = useState("")
    const { sort, toggle, setSort } = useTableSort<QSortKey>()
    const sortedInstances = useMemo(
        () => applySort<InstanceData, QSortKey>(instances.filter((r) => matchesQuery(query, r.customerName, r.templateName)), sort, {
        customer: (r) => r.customerName,
            template: (r) => r.templateName,
            status: (r) => r.status,
            sentAt: (r) => (r.sentAt ? new Date(r.sentAt) : null),
        }),
        [instances, sort, query]
    )
    const [analysisData, setAnalysisData] = useState<Exclude<Awaited<ReturnType<typeof analyzeQuestionnaireResponse>>, { error: string }> | null>(null)
    const analysisDialogRef = useDialog<HTMLDivElement>(() => setAnalysisData(null), Boolean(analysisData))
    const analysisTitleId = useId()
    const [analyzingId, setAnalyzingId] = useState<string | null>(null)

    const handleAnalyze = async (instanceId: string) => {
        setAnalyzingId(instanceId)
        try {
            const result = await analyzeQuestionnaireResponse(instanceId)
            if ("error" in result) toast.error(t.openFailed)
            else setAnalysisData(result)
        } catch {
            toast.error(t.openFailed)
        } finally {
            setAnalyzingId(null)
        }
    }

    if (instances.length === 0) {
        return (
            <EmptyState
                icon={Send}
                headline={t.noInstances}
                description={t.noInstancesDesc}
                cta={{ label: t.chooseQuestionnaire, onClick: onChoose }}
            />
        )
    }

    return (
        <>
            <ListSearch value={query} onChange={setQuery} label={t.search} className="w-full sm:max-w-md" />
            {sortedInstances.length === 0 ? (
                <EmptyState icon={Send} headline={t.noMatch} description={t.noMatchHint} cta={{ label: t.clearSearch, onClick: () => setQuery("") }} ctaVariant="soft" />
            ) : (
            <div className="pw-card overflow-hidden">
                <div className="pw-pad pb-0">
                    <CardHead
                        icon={Send}
                        title={t.sent}
                        meta={<span className="tabular-nums">{sortedInstances.length}</span>}
                    />
                    {/* thead is sr-only below lg, so the column headers cannot be used
                        on a phone — this drives the same sort state. */}
                    <MobileSortControl
                        sort={sort}
                        onSort={toggle}
                        onClear={() => setSort(null)}
                        columns={[{ key: "customer", label: t.customer }, { key: "template", label: t.template }, { key: "status", label: t.status }, { key: "sentAt", label: t.sentAt }]}
                        label={t.sortLabel}
                        defaultLabel={t.defaultOrder}
                        className="mt-3"
                    />
                </div>
                <TableShell label={t.sent}>
                <table className="pw-stacked-table w-full text-sm">
                    <thead>
                        <tr className="border-b border-border">
                            <SortableColumn columnKey="customer" sort={sort} onSort={toggle} label={t.customer} align="left" />
                            <SortableColumn columnKey="template" sort={sort} onSort={toggle} label={t.template} align="left" />
                            <SortableColumn columnKey="status" sort={sort} onSort={toggle} label={t.status} align="left" />
                            <SortableColumn columnKey="sentAt" sort={sort} onSort={toggle} label={t.sentAt} align="left" />
                            <th className="px-4 py-3 text-right text-caption font-semibold text-muted-foreground">
                                <span className="sr-only">{gt.common.actions}</span>
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {sortedInstances.map((inst) => (
                            <tr key={inst.id} className="border-b border-border/60 transition-colors hover:bg-muted/40">
                                <td data-label={t.customer} className="px-4 py-3 font-semibold text-foreground"><Link href={`/customers/${inst.customerId}`} className="inline-flex min-h-6 items-center hover:underline [overflow-wrap:anywhere]">{inst.customerName}</Link></td>
                                <td data-label={t.template} className="px-4 py-3 text-muted-foreground">{inst.templateName}</td>
                                <td data-label={t.status} className="px-4 py-3">
                                    {inst.status === "completed" ? (
                                        <span className={`${pill} bg-status-success-tint text-status-success`}>
                                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> {t.completed}
                                        </span>
                                    ) : (
                                        <span className={`${pill} bg-status-warning-tint text-status-warning`}>
                                            <Clock className="h-3 w-3" aria-hidden="true" /> {t.pending}
                                        </span>
                                    )}
                                </td>
                                <td data-label={t.sentAt} className="px-4 py-3 text-caption text-muted-foreground">
                                    {new Date(inst.sentAt).toLocaleDateString(resolveLocale(language))}
                                </td>
                                <td className="px-4 py-3 text-right">
                                    {inst.status === "completed" && inst.responseCount > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => handleAnalyze(inst.id)}
                                            disabled={analyzingId === inst.id}
                                            aria-busy={analyzingId === inst.id}
                                            className="pw-soft-button disabled:pointer-events-none disabled:opacity-60"
                                        >
                                            <Eye className="h-4 w-4" aria-hidden="true" />
                                            {analyzingId === inst.id ? gt.common.loading : t.viewAnswers}
                                        </button>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                </TableShell>
            </div>
            )}

            {/* Analysis modal */}
            {analysisData && (
                <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4 pt-16">
                    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setAnalysisData(null)} />
                    <div
                        ref={analysisDialogRef}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby={analysisTitleId}
                        tabIndex={-1}
                        className="pw-card relative mb-16 w-full max-w-2xl shadow-xl"
                    >
                        <div className="pw-pad">
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                    <CardHead icon={ClipboardList} title={t.answers} id={analysisTitleId} />
                                    <p className="mt-1 pl-12 text-caption text-muted-foreground">{analysisData.customerName} · {analysisData.templateName}</p>
                                </div>
                                <button type="button" aria-label={t.close} onClick={() => setAnalysisData(null)} className="pw-soft-button h-11 w-11 shrink-0 px-0">
                                    <X className="h-4 w-4" aria-hidden="true" />
                                </button>
                            </div>

                            {analysisData.flags.length > 0 && (
                                <section className="mt-6">
                                    <h3 className="text-caption font-semibold text-muted-foreground">{t.flagsTitle}</h3>
                                    <ul className="mt-3 flex flex-wrap gap-2">
                                        {analysisData.flags.map((flag) => (
                                            <li key={flag} className={`${pill} bg-status-warning-tint text-status-warning`}>
                                                <AlertCircle className="h-3 w-3" aria-hidden="true" /> {t.flags[flag]}
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            )}

                            <dl className="mt-6 space-y-2">
                                {analysisData.answers.map((a, i) => (
                                    <div key={i} className="pw-subcard p-3 sm:flex sm:items-start sm:justify-between sm:gap-4">
                                        <dt className="text-caption text-muted-foreground">{a.question[lang]}</dt>
                                        <dd className={`mt-1 text-sm sm:mt-0 sm:max-w-[50%] sm:text-right [overflow-wrap:anywhere] ${a.answer ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
                                            {a.answer ? a.answer[lang] : t.notAnswered}
                                        </dd>
                                    </div>
                                ))}
                            </dl>

                            {analysisData.linesWithoutPolicy.length > 0 && (
                                <section className="mt-6">
                                    <h3 className="text-caption font-semibold text-muted-foreground">{t.linesTitle}</h3>
                                    <ul className="mt-3 flex flex-wrap gap-2">
                                        {analysisData.linesWithoutPolicy.map((line) => (
                                            <li key={line.en} className={`${pill} bg-muted text-foreground`}>{line[lang]}</li>
                                        ))}
                                    </ul>
                                    <p className="mt-2 text-caption text-muted-foreground">{t.linesNote}</p>
                                </section>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </>
    )
}
