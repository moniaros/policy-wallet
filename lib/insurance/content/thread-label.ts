import { POLICY_SHARED_THREAD } from "./agent-requests"
import { documentLabel } from "@/components/collaboration/types"

/** Render known automation text in the reader's language, including old inbox entries. */
export function threadLabel(text: string, language: "el" | "en"): string {
    const { subject, message } = POLICY_SHARED_THREAD
    if (text === subject.el || text === subject.en) return subject[language]
    for (const template of [message.el, message.en]) {
        if (text.endsWith(template)) return text.slice(0, -template.length) + message[language]
    }
    const doc = /^(Document Request|Document requested|Document uploaded): ([a-z_]+)$/.exec(text)
    if (!doc) return text
    const label = documentLabel(doc[2], language)
    if (label === doc[2]) return text
    const title = language === "en" ? doc[1] : doc[1] === "Document uploaded" ? "Ανέβηκε" : "Αίτημα εγγράφου"
    return `${title} · ${label}`
}
