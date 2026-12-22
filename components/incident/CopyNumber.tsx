"use client"

import { useState } from "react"
import { Check, Copy } from "lucide-react"

/** Reading a contract number aloud, digit by digit, is where a claims call goes wrong. */
export function CopyNumber({ value, copy }: { value: string; copy: { copy: string; copied: string } }) {
    const [copied, setCopied] = useState(false)
    async function put() {
        try {
            await navigator.clipboard.writeText(value)
            setCopied(true)
            setTimeout(() => setCopied(false), 2500)
        } catch {
            // Clipboard refused: the number is on the screen and selectable.
        }
    }
    const Icon = copied ? Check : Copy
    return (
        <button type="button" onClick={put} aria-label={`${copy.copy}: ${value}`} className="pw-soft-button shrink-0 gap-1.5">
            <Icon className="h-4 w-4" aria-hidden="true" />
            <span aria-live="polite">{copied ? copy.copied : copy.copy}</span>
        </button>
    )
}
