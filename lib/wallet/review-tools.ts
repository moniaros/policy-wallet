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
    const copy = walletReviewCopy[language]
    const title = "PolicyWallet · " + (kind === "benefit" ? copy.benefit : copy[`${kind}Event`])
    const detail = (kind === "benefit" ? copy.expiry : copy[kind]) + " · " + formatDate(deadline, language)
    return calendarEvent({ now, start: localStart(day, time), title, detail })
}

// The browser's local calendar determines the first day, including December rollover.
// Keep the recurrence finite and free of policy IDs, names, amounts or medical details.
export function monthlyReviewFile(language: Language, now = new Date()) {
    const next = new Date(now.getFullYear(), now.getMonth() + 1, 1)
    const day = [next.getFullYear(), String(next.getMonth() + 1).padStart(2, "0"), "01"].join("-")
    const copy = walletReviewCopy[language]
    return calendarEvent({
        now, start: localStart(day, "09:00"), title: "PolicyWallet · " + copy.monthly,
        detail: copy.reviewLead, monthly: true,
    })
}

function calendarText(value: string) {
    return value.replace(/[\\,;]/g, char => "\\" + char).replace(/\r?\n/g, "\\n")
}

function localStart(day: string, time: string) {
    return day.replaceAll("-", "") + "T" + time.replace(":", "") + "00"
}

function utcStamp(value: Date) {
    return value.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z"
}

// Billing deadlines are instants. Preserve the full 48 hours across DST and travel.
export function trialReviewTime(endsAt: string) {
    return Date.parse(endsAt) - 48 * 3600000
}

export function trialReviewFile(endsAt: string, title: string, detail: string, now = new Date()) {
    const start = new Date(trialReviewTime(endsAt))
    if (!(start > now)) throw new RangeError("Invalid trial reminder")
    return calendarEvent({ now, title, detail, start: utcStamp(start), path: "/account/plan" })
}

/** «Look at this again», some days from now. The caller's text must name no person, amount or event. */
export function lookAgainFile(days: number, title: string, detail: string, path: "/loss-test" | "/en/loss-test", now = new Date()) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days)
    const day = [at.getFullYear(), String(at.getMonth() + 1).padStart(2, "0"), String(at.getDate()).padStart(2, "0")].join("-")
    return calendarEvent({ now, start: localStart(day, "09:00"), title, detail, path })
}

function calendarEvent({ now, start, title, detail, monthly = false, path = "/wallet" }: {
    now: Date; start: string; title: string; detail: string; monthly?: boolean; path?: "/wallet" | "/account/plan" | "/loss-test" | "/en/loss-test"
}) {
    const stamp = utcStamp(now)
    return [
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//PolicyWallet//Reminders//EN",
        "BEGIN:VEVENT", "UID:" + crypto.randomUUID() + "@policywallet.gr", "DTSTAMP:" + stamp,
        "DTSTART:" + start,
        ...(monthly ? ["RRULE:FREQ=MONTHLY;COUNT=12;BYMONTHDAY=1"] : []),
        "DURATION:PT15M", "CLASS:PRIVATE", "TRANSP:TRANSPARENT",
        "SUMMARY:" + calendarText(title), "DESCRIPTION:" + calendarText(detail), "URL:https://www.policywallet.gr" + path + (monthly ? "#monthly-review" : ""),
        "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:PT0S", "DESCRIPTION:" + calendarText(title),
        "END:VALARM", "END:VEVENT", "END:VCALENDAR", "",
    ].map(foldLine).join("\r\n")
}
