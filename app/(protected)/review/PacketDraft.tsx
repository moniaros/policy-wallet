"use client"
import { useState } from "react"
import type { topics } from "@/lib/review/rules"
import { translator } from "@/lib/i18n/review"

type Topic = (typeof topics)[number]

// Keep edits separate when switching topics. Clear the file and consent on
// every change so a previous topic's attachment cannot travel with a new note.
export function PacketDraft({
    lang,
    options,
    defaults,
    style,
    children,
}: {
    lang: "el" | "en"
    options: readonly Topic[]
    defaults: Record<Topic, string>
    style: string
    children: React.ReactNode
}) {
    const t = translator(lang)
    const [topic, setTopic] = useState<Topic>("renewal")
    const [drafts, setDrafts] = useState<Partial<Record<Topic, string>>>({})
    return (
        <>
            <label className="block">
                {t("share")}
                <select
                    className={style}
                    name="topic"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value as Topic)}
                >
                    {options.map((o) => (
                        <option key={o} value={o}>
                            {t(o)}
                        </option>
                    ))}
                </select>
            </label>
            <label className="block">
                {t("previewNote")}
                <textarea
                    name="note"
                    maxLength={800}
                    className={style}
                    rows={7}
                    required
                    value={drafts[topic] ?? defaults[topic]}
                    onChange={(e) => setDrafts({ ...drafts, [topic]: e.target.value })}
                />
            </label>
            <div key={topic} className="space-y-3">
                {children}
            </div>
        </>
    )
}
