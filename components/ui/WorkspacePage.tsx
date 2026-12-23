import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/**
 * The one frame for a policyholder section.
 *
 * Each section used to centre its own column at its own width (680, 768, 896, 900,
 * 1240, 1280 and 1400px), so the page heading jumped sideways with every tap on the
 * menu. The outer edge here is the home's and the wallet's; `measure` only decides
 * how far the content runs from it.
 */
const MEASURE = {
    /** Rows, forms and prose: the default. */
    content: "max-w-4xl",
    /** Lists that use the full page, like the wallet. */
    wide: "max-w-none",
} as const

export function WorkspacePage({
    title,
    lead,
    back,
    actions,
    measure = "content",
    className,
    children,
}: {
    title: ReactNode
    lead?: ReactNode
    /** A link to the page this one belongs to, above the heading. */
    back?: ReactNode
    /** Controls that belong to the whole page, right of the heading. */
    actions?: ReactNode
    measure?: keyof typeof MEASURE
    className?: string
    children: ReactNode
}) {
    return (
        <div className="pw-page-shell">
            <div className="mx-auto max-w-page-wide px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
                <div className={cn("space-y-5", MEASURE[measure], className)}>
                    <header>
                        {back}
                        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
                            <div className="min-w-0 flex-1 basis-64">
                                <h1 className="pw-holder-title">{title}</h1>
                                {lead && <p className="mt-1.5 max-w-prose text-sm leading-relaxed text-muted-foreground">{lead}</p>}
                            </div>
                            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
                        </div>
                    </header>
                    {children}
                </div>
            </div>
        </div>
    )
}
