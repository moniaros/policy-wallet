"use client"

import { useState } from "react"
import { ChevronDown, ChevronUp } from "lucide-react"

import type { GapCoverageArea } from "@/lib/wallet/gap-report"
import { AREA_CHIP_KEY } from "./chips"

interface GapGroupSectionProps {
    area: GapCoverageArea
    count: number
    copy: { areas: Record<string, string> }
    /** One group has nothing to fold away from: its heading is then only a heading. */
    collapsible?: boolean
    children: React.ReactNode
}

/** Coverage-area group, expanded by default; folds when the list has several. */
export function GapGroupSection({ area, count, copy, collapsible = true, children }: GapGroupSectionProps) {
    const [open, setOpen] = useState(true)
    const label = copy.areas[AREA_CHIP_KEY[area]]

    if (!collapsible) {
        return (
            <div>
                <p className="mb-2 text-caption font-semibold text-muted-foreground">{label} ({count})</p>
                <div className="space-y-2.5">{children}</div>
            </div>
        )
    }

    return (
        <div>
            <button
                type="button"
                onClick={() => setOpen(!open)}
                aria-expanded={open}
                className="mb-1 flex min-h-11 w-full items-center justify-between text-left"
            >
                <span className="text-caption font-semibold text-muted-foreground">
                    {label} ({count})
                </span>
                {open ? (
                    <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
                ) : (
                    <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                )}
            </button>
            {open && <div className="space-y-2.5">{children}</div>}
        </div>
    )
}
