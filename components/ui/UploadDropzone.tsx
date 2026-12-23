"use client"

import { useState } from "react"
import { FileText } from "lucide-react"

import { cn } from "@/lib/utils"

/**
 * Drag-and-drop file dropzone (extracted from AddPolicyClient /
 * BatchUploadModal). Renders the dropzone box only — file lists and
 * submission stay with the caller. Copy arrives pre-resolved.
 */
export function UploadDropzone({
    onFiles,
    accept,
    multiple = true,
    inputId,
    inputName,
    inputTestId,
    title,
    hint,
    className,
    disabled = false,
    compact = false,
}: {
    onFiles: (files: File[]) => void
    accept: string
    multiple?: boolean
    /** id for the hidden input — the whole box is its label. */
    inputId: string
    inputName?: string
    inputTestId?: string
    title: string
    hint: string
    className?: string
    /**
     * A precondition the caller has not met yet (an attestation the agent
     * must tick before a document may be scanned). The input is disabled,
     * drops are ignored and the box says so — nothing can reach `onFiles`.
     */
    disabled?: boolean
    /** One slim row, for when a file is already chosen and this only adds another. */
    compact?: boolean
}) {
    const [dragActive, setDragActive] = useState(false)

    const handleDrag = (e: React.DragEvent) => {
        e.preventDefault()
        e.stopPropagation()
        if (disabled) return
        setDragActive(e.type === "dragenter" || e.type === "dragover")
    }

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault()
        e.stopPropagation()
        setDragActive(false)
        if (disabled) return
        if (e.dataTransfer.files?.length) {
            onFiles(Array.from(e.dataTransfer.files))
        }
    }

    return (
        <div
            className={cn(
                "rounded-2xl border-2 border-dashed text-center transition-colors focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2",
                disabled
                    ? "cursor-not-allowed border-border opacity-60"
                    : dragActive
                        ? "cursor-pointer border-primary bg-primary-tint"
                        : "cursor-pointer border-border hover:border-primary/60 hover:bg-muted",
                className
            )}
            aria-disabled={disabled || undefined}
            onDragEnter={handleDrag}
            onDragLeave={handleDrag}
            onDragOver={handleDrag}
            onDrop={handleDrop}
        >
            <input
                type="file"
                id={inputId}
                name={inputName}
                data-testid={inputTestId}
                multiple={multiple}
                accept={accept}
                disabled={disabled}
                className="sr-only"
                aria-labelledby={`${inputId}-title`}
                aria-describedby={`${inputId}-hint`}
                onChange={(e) => {
                    if (disabled) return
                    if (e.target.files?.length) onFiles(Array.from(e.target.files))
                }}
            />
            <label htmlFor={inputId} className={cn(compact ? "flex min-h-11 items-center justify-center px-4 py-2" : "block p-8", disabled ? "cursor-not-allowed" : "cursor-pointer")}>
                <span className={cn("mx-auto mb-4 h-14 w-14 place-items-center rounded-full bg-muted text-primary dark:text-mint", compact ? "hidden" : "grid")}>
                    <FileText className="h-7 w-7" aria-hidden="true" />
                </span>
                <span id={`${inputId}-title`} className={cn("block font-semibold text-foreground", compact ? "text-sm" : "mb-1 text-base")}>{title}</span>
                <span id={`${inputId}-hint`} className={cn("text-caption text-muted-foreground", compact ? "sr-only" : "block")}>{hint}</span>
            </label>
        </div>
    )
}
