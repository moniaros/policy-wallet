"use client"

import { Search } from "lucide-react"

/** The one search field a list carries. Pair it with `matchesQuery` so Greek typed without accents still matches. */
export function ListSearch({ value, onChange, label, className = "" }: { value: string; onChange: (value: string) => void; label: string; className?: string }) {
    return (
        <div className={`relative ${className}`}>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
                type="search"
                aria-label={label}
                placeholder={label}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                className="pw-input pw-input-sm pl-10 pr-4"
            />
        </div>
    )
}
