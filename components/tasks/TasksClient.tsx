"use client"

import React, { useState, useTransition } from 'react'
import { SeverityCaveat } from "@/components/gaps/SeverityCaveat"
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
    CheckCircle2,
    Check,
    Clock,
    Lightbulb,
    FileText,
    Bell,
    RefreshCw,
    ChevronRight,
    ListChecks,
    Loader2,
    Plus,
    Target
} from 'lucide-react'
import { useLanguage } from '@/contexts/LanguageContext'
import { CardHead } from '@/components/dashboard/home/CardHead'
import { ShowMore, useShowMore } from '@/components/ui/ShowMore'
import { ContactLink } from '@/components/agent/ContactLink'
import { calendarDaysUntil } from '@/lib/policy-status'
import { EmptyState } from '@/components/ui/EmptyState'
import { agentWorkspaceCopy } from '@/lib/i18n/agent-workspace'
import { formatDate } from '@/lib/i18n/format'
import { athensDate } from '@/lib/wellness/nudges'
import { createSelfTask, updateTaskStatus } from '@/app/(protected)/tasks/taskActions'

type TaskType = 'questionnaire' | 'renewal' | 'renewal_review' | 'reminder' | 'request' | 'recommendation' | 'general'

interface ActionItem {
    id: string
    source: 'questionnaire' | 'task'
    type: TaskType
    title: string
    description?: string
    priority: 'low' | 'medium' | 'high'
    createdAt: string
    dueDate?: string
    actionUrl?: string
    phone?: string
}

type FilterType = 'all' | 'renewal' | 'questionnaire' | 'reminder' | 'request' | 'recommendation'
type PriorityFilter = 'all' | 'high' | 'medium' | 'low'
type SortType = 'recent' | 'priority' | 'dueDate'

const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 }
const TYPE_ICONS: Partial<Record<TaskType, React.ElementType>> = {
    renewal: RefreshCw,
    renewal_review: RefreshCw,
    reminder: Bell,
    request: Clock,
    recommendation: Lightbulb,
}

/** A second reader's renewal check belongs under the same tab as the renewal itself. */
const filterOf = (type: TaskType) => (type === 'renewal_review' ? 'renewal' : type)

const byDue = (a: ActionItem, b: ActionItem) =>
    (a.dueDate ? Date.parse(a.dueDate) : Infinity) - (b.dueDate ? Date.parse(b.dueDate) : Infinity) || 0

/**
 * The advisor's task list (the route is agent-only, proxy.ts).
 *
 * Every row can be ticked off: a list whose only control was a link — and for
 * a task with no link, a link to «#» — could never get shorter.
 */
export function TasksClient({ actionItems }: { actionItems: ActionItem[] }) {
    const { language, t } = useLanguage()
    const copy = agentWorkspaceCopy[language]
    const router = useRouter()
    const [filter, setFilter] = useState<FilterType>('all')
    const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('all')
    const [sort, setSort] = useState<SortType>('dueDate')
    const [busyId, setBusyId] = useState<string | null>(null)
    const [, startTransition] = useTransition()

    const sortedTasks = actionItems
        .filter((task) => filter === 'all' || filterOf(task.type) === filter)
        .filter((task) => priorityFilter === 'all' || task.priority === priorityFilter)
        .sort((a, b) => {
            if (sort === 'dueDate') return byDue(a, b)
            if (sort === 'recent') return Date.parse(b.createdAt) - Date.parse(a.createdAt)
            return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || byDue(a, b)
        })

    const { visible, more } = useShowMore(sortedTasks, 25, [filter, priorityFilter, sort].join('|'))

    const setStatus = async (id: string, status: 'completed' | 'pending') => {
        setBusyId(id)
        const result = await updateTaskStatus(id, status).catch(() => null)
        setBusyId(null)
        if (!result?.success) {
            toast.error(copy.taskFailed)
            return
        }
        if (status === 'completed') {
            toast.success(copy.taskDone, { action: { label: copy.undo, onClick: () => void setStatus(id, 'pending') } })
        }
        startTransition(() => router.refresh())
    }

    const priorityCounts = {
        high: actionItems.filter(t => t.priority === 'high').length,
        medium: actionItems.filter(t => t.priority === 'medium').length,
        low: actionItems.filter(t => t.priority === 'low').length
    }

    const typeLabel = (type: TaskType): string | null => {
        const key = filterOf(type)
        if (key === 'renewal') return copy.renewalType
        return t.tasks.taskTypes[key as keyof typeof t.tasks.taskTypes] ?? null
    }

    const priorityLabel = (p: ActionItem['priority']): string =>
        t.tasks.priorities[p] || p

    // An Athens calendar date, compared with today's: a renewal that ends today is due, not overdue.
    const today = athensDate(new Date())
    const dueLine = (due: string) => {
        const late = athensDate(new Date(due)) < today
        return {
            late,
            text: (late ? copy.overdueSince : copy.due).replace('{date}', formatDate(due, language)),
        }
    }

    // By date, the list is read as «what is late, what is today, what is this week».
    const now = new Date()
    const groupOf = (task: ActionItem): string => {
        if (!task.dueDate) return copy.noDeadline
        const days = calendarDaysUntil(new Date(task.dueDate), now)
        return days < 0 ? copy.groupOverdue : days === 0 ? copy.groupToday : days <= 7 ? copy.groupWeek : copy.groupLater
    }
    // Counted over the whole list, so a heading never shrinks to the rows on screen.
    const groupCounts = new Map<string, number>()
    for (const task of sortedTasks) groupCounts.set(groupOf(task), (groupCounts.get(groupOf(task)) ?? 0) + 1)
    const groups: { heading: string | null; tasks: ActionItem[] }[] = []
    for (const task of visible) {
        const heading = sort === 'dueDate' ? groupOf(task) : null
        const last = groups.at(-1)
        if (last && last.heading === heading) last.tasks.push(task)
        else groups.push({ heading, tasks: [task] })
    }

    // Priority colours follow the app's urgency ramp (critical=danger,
    // high=warning, medium=info, low=grey), now on the status TOKENS rather
    // than palette literals. Tasks top out at "high", so high = the warning
    // (amber) pair. The old ramp coloured HIGH with the brand green (a
    // success/positive colour) while MEDIUM was amber, so the most urgent task
    // looked reassuring and the medium one looked alarming — an inverted risk
    // signal. task-priority-colors-urgency guards it.
    const priorityPill = (p: ActionItem['priority']): string => {
        switch (p) {
            case 'high':
                return 'bg-status-warning-tint text-status-warning'
            case 'medium':
                return 'bg-status-info-tint text-status-info'
            default:
                return 'bg-muted text-muted-foreground'
        }
    }

    const types: { key: Exclude<FilterType, 'all'>; label: string; icon: React.ElementType }[] = [
        { key: 'renewal', label: copy.renewalType, icon: RefreshCw },
        { key: 'questionnaire', label: t.tasks.taskTypes.questionnaire, icon: FileText },
        { key: 'reminder', label: t.tasks.taskTypes.reminder, icon: Bell },
        { key: 'request', label: t.tasks.taskTypes.request, icon: Clock },
        { key: 'recommendation', label: t.tasks.taskTypes.recommendation, icon: Lightbulb },
    ]
    // Only the kinds there are: four empty tabs were four dead ends.
    const typeFilters = [
        { key: 'all' as FilterType, label: t.common.all, icon: Target as React.ElementType, count: actionItems.length },
        ...types
            .map((type) => ({ ...type, count: actionItems.filter((task) => filterOf(task.type) === type.key).length }))
            .filter((type) => type.count > 0),
    ]

    const priorityFilters: PriorityFilter[] = ['all', 'high', 'medium', 'low']
    const sortOptions: { key: SortType; label: string }[] = [
        { key: 'dueDate', label: t.common.dueDate },
        { key: 'priority', label: t.common.priority },
        { key: 'recent', label: t.common.recent },
    ]

    const summary: { key: 'high' | 'medium' | 'low'; count: number }[] = [
        { key: 'high', count: priorityCounts.high },
        { key: 'medium', count: priorityCounts.medium },
        { key: 'low', count: priorityCounts.low },
    ]

    return (
        <div className="space-y-4">
            <NewReminder />
            {/* Priority summary — a row of fact cells in ONE card, not three
                floating tiles. The high count keeps the urgency colour: amber
                means «look here», and the brand green would read as
                reassurance (task-priority-colors-urgency). */}
            {actionItems.length > 0 && (
                <section className="pw-card pw-pad max-sm:hidden" aria-label={t.common.priority}>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 sm:gap-x-0 sm:[&>*+*]:border-l sm:[&>*+*]:border-border sm:[&>*+*]:pl-4 sm:[&>*]:pr-4 sm:[&>*:last-child]:pr-0">
                        {summary.map(({ key, count }) => (
                            <div key={key} className="flex min-w-0 flex-col gap-1">
                                <p className="text-caption leading-snug text-muted-foreground">{t.tasks.priorities[key]}</p>
                                <p className={`text-title font-semibold leading-none tracking-tight tabular-nums ${key === 'high' ? 'text-status-warning' : 'text-foreground'}`}>
                                    {count}
                                </p>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {/* Filters — view switches on the segmented recipe, never green
                pills; the type strip scrolls rather than wraps on a phone. */}
            {actionItems.length > 0 && <div className="space-y-3">
                <div className="pw-segmented pw-scroll-strip">
                    {typeFilters.map(({ key, label, icon: Icon, count }) => (
                        <button
                            key={key}
                            type="button"
                            onClick={() => setFilter(key)}
                            aria-pressed={filter === key}
                            className="pw-segment"
                        >
                            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                            {label}
                            {count > 0 && <span className="tabular-nums font-medium">{count}</span>}
                        </button>
                    ))}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="flex min-w-0 max-w-full items-center gap-2" role="group" aria-label={t.common.priority}>
                        <span className="shrink-0 text-caption font-medium text-muted-foreground">{t.common.priority}</span>
                        <div className="pw-segmented pw-scroll-strip min-w-0">
                            {priorityFilters.map((p) => (
                                <button
                                    key={p}
                                    type="button"
                                    onClick={() => setPriorityFilter(p)}
                                    aria-pressed={priorityFilter === p}
                                    className="pw-segment"
                                >
                                    {p === 'all' ? t.common.all : priorityLabel(p)}
                                    {/* On a phone the summary card above is not drawn; its counts are here. */}
                                    {p !== 'all' && priorityCounts[p] > 0 && <span className="tabular-nums font-medium sm:hidden">{priorityCounts[p]}</span>}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="flex min-w-0 max-w-full items-center gap-2" role="group" aria-label={t.common.sort}>
                        <span className="shrink-0 text-caption font-medium text-muted-foreground">{t.common.sort}</span>
                        <div className="pw-segmented pw-scroll-strip min-w-0">
                            {sortOptions.map(({ key, label }) => (
                                <button
                                    key={key}
                                    type="button"
                                    onClick={() => setSort(key)}
                                    aria-pressed={sort === key}
                                    className="pw-segment"
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </div>}

            {/* The list — one card of sub-card rows: chip · title/description ·
                priority pill · chevron. */}
            <section className="pw-card pw-pad" aria-labelledby="tasks-list-heading">
                <CardHead
                    icon={ListChecks}
                    title={t.tasks.actionRequired}
                    id="tasks-list-heading"
                    meta={sortedTasks.length > 0 ? <span className="tabular-nums">{sortedTasks.length}</span> : undefined}
                />
                {sortedTasks.length === 0 ? (
                    <EmptyState
                        icon={CheckCircle2}
                        headline={actionItems.length === 0 ? copy.tasksEmptyTitle : copy.noTaskMatch}
                        description={actionItems.length === 0 ? copy.tasksEmpty : copy.noTaskMatchHint}
                        cta={actionItems.length === 0 ? undefined : { label: t.emptyStates.clearFilters, onClick: () => { setFilter('all'); setPriorityFilter('all') } }}
                        ctaVariant="soft"
                        className="!border-0 !bg-transparent px-0 py-6 !shadow-none"
                    />
                ) : (
                    <>
                        {groups.map(({ heading, tasks }) => (
                        <div key={heading ?? 'all'} className="mt-4">
                        {heading && (
                            <h3 className="mb-2 flex items-center gap-2 px-1 text-caption font-semibold text-foreground">
                                {heading}
                                <span className="font-normal tabular-nums text-muted-foreground">{groupCounts.get(heading)}</span>
                            </h3>
                        )}
                        <ul className="space-y-2">
                            {tasks.map((task) => {
                                const Icon = TYPE_ICONS[task.type] ?? FileText
                                const due = task.dueDate ? dueLine(task.dueDate) : null
                                const detail = task.description || typeLabel(task.type)
                                const body = (
                                    <>
                                        <span className="pw-card-chip" aria-hidden="true">
                                            <Icon className="h-4 w-4" strokeWidth={1.75} />
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-sm font-semibold text-foreground [overflow-wrap:anywhere]">{task.title}</span>
                                            {detail && <span className="block text-caption text-muted-foreground [overflow-wrap:anywhere]">{detail}</span>}
                                            {due && task.type !== 'renewal' && (
                                                <span className={`block text-caption ${due.late ? 'font-semibold text-status-danger' : 'text-muted-foreground'}`}>{due.text}</span>
                                            )}
                                        </span>
                                        <span className={`hidden shrink-0 rounded-full px-2.5 py-1 text-caption font-semibold sm:inline-block ${priorityPill(task.priority)}`}>
                                            {priorityLabel(task.priority)}
                                        </span>
                                    </>
                                )
                                return (
                                    <li key={task.id} className="pw-subcard flex flex-wrap items-center justify-end gap-2 p-3 sm:flex-nowrap">
                                        {task.actionUrl ? (
                                            <Link href={task.actionUrl} className="flex min-h-11 min-w-0 basis-full items-center gap-3 sm:flex-1 sm:basis-0">
                                                {body}
                                                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                                            </Link>
                                        ) : (
                                            <div className="flex min-h-11 min-w-0 flex-1 items-center gap-3">{body}</div>
                                        )}
                                        <ContactLink name={task.title} phone={task.phone} className="!bg-card" />
                                        {task.source === 'task' && (
                                            <button
                                                type="button"
                                                disabled={busyId === task.id}
                                                onClick={() => void setStatus(task.id, 'completed')}
                                                aria-label={copy.markDone.replace('{title}', task.title)}
                                                title={t.tasks.markAsDone}
                                                className="pw-soft-button h-11 w-11 shrink-0 !bg-card px-0"
                                            >
                                                {busyId === task.id
                                                    ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                                    : <Check className="h-4 w-4" aria-hidden="true" />}
                                            </button>
                                        )}
                                    </li>
                                )
                            })}
                        </ul>
                        </div>
                        ))}
                        <ShowMore {...more} className="pt-4" />
                        {/* Task rows carry a priority pill, and some titles were written
                            into the database as the English string "Critical coverage
                            gap". Either way a person reads a severity verdict here. */}
                        {sortedTasks.some((task) => task.type === 'recommendation') && <SeverityCaveat />}
                    </>
                )}
            </section>
        </div>
    )
}

/** The advisor's own reminder: a title and, if it matters, a day. */
function NewReminder() {
    const { language, t } = useLanguage()
    const copy = agentWorkspaceCopy[language]
    const router = useRouter()
    const [open, setOpen] = useState(false)
    const [title, setTitle] = useState('')
    const [dueDate, setDueDate] = useState('')
    const [saving, setSaving] = useState(false)

    const save = async (event: React.FormEvent) => {
        event.preventDefault()
        if (!title.trim() || saving) return
        setSaving(true)
        const result = await createSelfTask({ title: title.trim(), type: 'reminder', dueDate: dueDate || undefined }).catch(() => null)
        setSaving(false)
        if (!result?.success) {
            toast.error(copy.taskFailed)
            return
        }
        setTitle('')
        setDueDate('')
        setOpen(false)
        router.refresh()
    }

    if (!open) {
        return (
            <button type="button" onClick={() => setOpen(true)} className="pw-primary-button">
                <Plus className="h-4 w-4" aria-hidden="true" />
                {copy.newReminder}
            </button>
        )
    }
    return (
        <form onSubmit={save} className="pw-card pw-pad space-y-3">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
                <label className="block text-sm font-medium text-foreground">
                    {copy.reminderTitle}
                    <input autoFocus required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} className="pw-input mt-1.5" />
                </label>
                <label className="block text-sm font-medium text-foreground">
                    {copy.reminderDate}
                    <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="pw-input mt-1.5" />
                </label>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
                <button type="button" onClick={() => setOpen(false)} className="pw-soft-button">{t.common.cancel}</button>
                <button type="submit" disabled={saving || !title.trim()} className="pw-primary-button">{t.common.save}</button>
            </div>
        </form>
    )
}
