import { formatDate } from "@/lib/i18n/format"
import { walletReviewCopy } from "@/lib/i18n/wallet-review"
import type { Language } from "@/lib/i18n/types"

export const coverageNameKey = (name: string) => name.normalize("NFC").toLowerCase().replace(/\s+/g, " ")

export function premiumChange(current: number, previous: string) {
    if (!/^\d{1,10}([.,]\d{1,2})?$/.test(previous.trim())) return null
    const before = Math.round(Number(previous.replace(",", ".")) * 100)
    if (!before) return null
    const difference = Math.round(current * 100) - before
    return { difference: difference / 100, percent: Math.abs(difference / before) }
}

export type ReminderKind = "benefit" | "expiry" | "renewal" | "combined"

export function suggestedTime(day: string, now = new Date()) {
    const morning = new Date(day + "T09:00")
    if (morning > now) return "09:00"
    const later = new Date(now.getTime() + 10 * 60000)
    if (later.toDateString() !== morning.toDateString()) return ""
    return later.toTimeString().slice(0, 5)
}

function validDay(day: string) {
    return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) &&
        new Date(day).toISOString().slice(0, 10) === day
}

// RFC 5545 counts bytes, including the space that starts a continuation.
function foldLine(line: string) {
    const encoder = new TextEncoder()
    let bytes = 0
    let result = ""
    for (const char of line) {
        const size = encoder.encode(char).length
        if (bytes + size > 75) {
            result += "\r\n "
            bytes = 1
        }
        result += char
        bytes += size
    }
    return result
}

// Floating local time in the importing calendar. Keep identities and medical details private.
export function reminderFile(day: string, language: Language, now = new Date(),
    kind: ReminderKind = "expiry", deadline = day, time = "09:00") {
    const start = new Date(day + "T" + time)
    if (!validDay(day) || !validDay(deadline) || day > deadline || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
        start <= now || start.toTimeString().slice(0, 5) !== time) throw new RangeError("Invalid reminder")
    const stamp = now.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z"
    const copy = walletReviewCopy[language]
    const title = "PolicyWallet · " + (kind === "benefit" ? copy.benefit : copy[`${kind}Event`])
    const detail = (kind === "benefit" ? copy.expiry : copy[kind]) + " · " + formatDate(deadline, language)
    return [
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//PolicyWallet//Reminders//EN",
        "BEGIN:VEVENT", "UID:" + crypto.randomUUID() + "@policywallet.gr", "DTSTAMP:" + stamp,
        "DTSTART:" + day.replaceAll("-", "") + "T" + time.replace(":", "") + "00",
        "DURATION:PT15M", "CLASS:PRIVATE", "TRANSP:TRANSPARENT",
        "SUMMARY:" + title, "DESCRIPTION:" + detail, "URL:https://www.policywallet.gr/wallet",
        "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:PT0S", "DESCRIPTION:" + title,
        "END:VALARM", "END:VEVENT", "END:VCALENDAR", "",
    ].map(foldLine).join("\r\n")
}
