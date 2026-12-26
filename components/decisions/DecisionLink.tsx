import Link from "next/link"
import { CalendarDays, Calculator, ChevronRight, Gauge, Scale } from "lucide-react"
import { cn } from "@/lib/utils"

const ICON = { renewal: Scale, claim: Calculator, year: CalendarDays, test: Gauge } as const

/** One door to a decision page. `inset` when it stands inside a card. */
export function DecisionLink({ href, title, lead, icon, inset }: { href: string; title: string; lead?: string; icon: keyof typeof ICON; inset?: boolean }) {
    const Icon = ICON[icon]
    return (
        <Link
            href={href}
            prefetch={false}
            className={cn("group flex min-h-16 items-center gap-3 px-4 py-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary", inset ? "pw-subcard" : "pw-card hover:border-primary")}
        >
            <span className="pw-card-chip shrink-0" aria-hidden="true"><Icon className="size-4" strokeWidth={1.75} /></span>
            <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold leading-snug text-foreground group-hover:underline">{title}</span>
                {lead && <span className="mt-0.5 block text-caption leading-snug text-muted-foreground">{lead}</span>}
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Link>
    )
}
