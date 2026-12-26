import Link from "next/link"
import {
    CalendarClock,
    CalendarX2,
    ChevronRight,
    ClipboardList,
    FileWarning,
    HeartPulse,
    ListTodo,
    PencilLine,
    ShieldAlert,
    type LucideIcon,
} from "lucide-react"
import type { Translations } from "@/contexts/LanguageContext"
import type { TodoItem, TodoKind } from "@/lib/todo/build"
import { TodoDone } from "./TodoDone"

const ICONS: Record<TodoKind, LucideIcon> = {
    ended: CalendarX2,
    ending: CalendarClock,
    document: FileWarning,
    details: PencilLine,
    request: ClipboardList,
    reminder: ListTodo,
    plan: HeartPulse,
    findings: ShieldAlert,
}

/** The rows of the to-do list, the same on the home and on «Ενέργειες». */
export function TodoRows({ items, copy }: { items: readonly TodoItem[]; copy: Translations["todo"] }) {
    return (
        <ul className="divide-y divide-border">
            {items.map((item) => {
                const Icon = ICONS[item.kind]
                const body = (
                    <>
                        <Icon
                            className={`mt-0.5 h-5 w-5 shrink-0 ${item.when?.overdue ? "text-status-danger" : "text-primary dark:text-mint"}`}
                            strokeWidth={1.75}
                            aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                            <span className="block text-sm font-semibold leading-snug text-foreground">{item.title}</span>
                            {item.context && <span className="mt-0.5 block text-sm leading-snug text-muted-foreground">{item.context}</span>}
                            {item.when && (
                                <span className={`mt-0.5 block text-caption ${item.when.overdue ? "font-semibold text-status-danger" : "text-muted-foreground"}`}>
                                    <time dateTime={item.when.day}>{item.when.label}</time>
                                </span>
                            )}
                        </span>
                    </>
                )
                return (
                    <li key={item.id} data-todo={item.kind} className="flex flex-wrap items-center gap-x-2">
                        {item.href ? (
                            <Link
                                href={item.href}
                                prefetch={false}
                                className="flex min-h-14 min-w-0 flex-1 basis-60 items-start gap-3 rounded-lg py-3 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                                {body}
                                <ChevronRight className="h-4 w-4 shrink-0 self-center text-muted-foreground" aria-hidden="true" />
                            </Link>
                        ) : (
                            <div className="flex min-h-14 min-w-0 flex-1 basis-60 items-start gap-3 py-3">{body}</div>
                        )}
                        {/* On a phone the button drops under the title it would squeeze to one word a line. */}
                        {item.taskId && (
                            <div className="mb-3 ml-8 sm:mb-0 sm:ml-0">
                                <TodoDone
                                    taskId={item.taskId}
                                    copy={{ label: copy.done, aria: copy.doneAria.replace("{title}", item.title), failed: copy.doneFailed }}
                                />
                            </div>
                        )}
                    </li>
                )
            })}
        </ul>
    )
}
