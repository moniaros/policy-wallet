"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"
import { useRouter } from "next/navigation"
import { useLanguage } from "@/contexts/LanguageContext"
import { workflowCopy } from "@/lib/i18n/review-workflow"
import { formatDate } from "@/lib/i18n/format"
import type { ReviewTask } from "@/lib/agent/review-tasks"
import { readComparison, saveReview } from "./actions"

export type Workflow = { canRead?: boolean; tasks: ReviewTask[]; reviewers: { id: string; name: string }[]; report: boolean }
type Props = { workflow: Workflow; id: string; expiry: string | null; pair: boolean }

export function ReviewControls(props: Props) {
    const { language } = useLanguage()
    const t = workflowCopy[language]
    const { workflow, id, pair } = props
    const tasks = workflow.tasks.length ? workflow.tasks : [undefined]
    return <div className="space-y-3 border-t pt-3">
        <p className="text-xs text-muted-foreground">{t.private}</p>
        {workflow.canRead && <ReadTerms id={id} />}
        {tasks.map(task => <TaskForm key={task ? task.id + task.version : "new"} {...props} task={task} />)}
        {workflow.report && (pair ? <a href={`/renewals/review/${id}/report`} target="_blank" rel="noopener noreferrer"
            className="pw-soft-button">{t.preview}</a> : <p className="text-xs text-muted-foreground">{t.noPair}</p>)}
    </div>
}

function TaskForm({ id, expiry, workflow, task }: Props & { task?: ReviewTask }) {
    const { language } = useLanguage()
    const t = workflowCopy[language]
    const [busy, start] = useTransition()
    const [decision, setDecision] = useState<"verified" | "discuss" | "documents" | "">("")
    const [error, setError] = useState(false)
    const router = useRouter()
    function submit(action: "schedule" | "complete" | "reopen", form?: FormData) {
        setError(false)
        start(async () => {
            try {
                const ok = await saveReview({ policyId: id, expiry, taskId: task?.id, version: task?.version,
                    action, decision: action === "complete" && decision || undefined, due: form?.get("due")?.toString(), reviewer: form?.get("reviewer")?.toString() || undefined })
                if (!ok) setError(true)
                else { toast.success(t.saved); router.refresh() }
            } catch { setError(true) }
        })
    }
    return <form onSubmit={event => { event.preventDefault(); submit("schedule", new FormData(event.currentTarget)) }}>
        {task && <p className="mb-2 font-semibold">{task.done ? t.reviewed : t.pending} · {task.assignedToMe ? t.me : task.name || t.teammate}
            {task.due && !task.done && " · " + formatDate(task.due, language)}</p>}
        {task?.done && <p className="mb-2">{[task.decision, task.completedAt && formatDate(task.completedAt, language)].filter(Boolean).join(" · ")}</p>}
        <fieldset disabled={busy} className="flex min-w-0 flex-wrap items-end gap-3">
            {!task?.done && <>
                <label className="grid gap-1">{t.follow}
                    <input type="date" required name="due" defaultValue={task?.due ?? ""} className="pw-input" />
                </label>
                {(!task || task.mine) && (workflow.reviewers.length > 0 || task?.assignedToMe === false) &&
                    <label className="grid max-w-full gap-1">{t.team}
                        <select name="reviewer" className="pw-input">
                            {task && !task.assignedToMe && <option value="">{task.name || t.teammate}</option>}
                            <option value="self">{t.me}</option>
                            {workflow.reviewers.map(member => <option value={member.id} key={member.id}>{member.name || t.teammate}</option>)}
                        </select>
                    </label>}
                <button type="submit" className="pw-soft-button">{t.schedule}</button>
            </>}
        </fieldset>
        <fieldset disabled={busy} className="mt-3 flex min-w-0 flex-wrap items-end gap-3">
            {!task?.done && <label className="grid min-w-0 max-w-full gap-1">{t.decision}
                <select className="pw-input" value={decision} onChange={e => setDecision(e.target.value as typeof decision)}>
                    <option value="">—</option>
                    {(["verified", "discuss", "documents"] as const).map(key => <option key={key} value={key}>{t[key]}</option>)}
                </select>
            </label>}
            <button type="button" disabled={!task?.done && !decision} className="pw-primary-button" onClick={() => submit(task?.done ? "reopen" : "complete")}>
                {task?.done ? t.reopen : t.complete}
            </button>
        </fieldset>
        {error && <p role="alert">{t.saveError}</p>}
    </form>
}

function ReadTerms({ id }: { id: string }) {
    const { language } = useLanguage()
    const t = workflowCopy[language]
    const [busy, start] = useTransition()
    const [error, setError] = useState("")
    const router = useRouter()
    return <div>
        <button type="button" className="pw-soft-button" disabled={busy} onClick={() => start(async () => {
            setError("")
            try {
                const result = await readComparison(id)
                if (result !== "completed") setError(result === "consent" ? t.consent : t.readError)
                router.refresh()
            } catch { setError(t.readError) }
        })}>{busy ? t.reading : t.read}</button>
        {error && <p role="alert">{error}</p>}
    </div>
}
