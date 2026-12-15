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

// Floating local time keeps the alert at 09:00 in the importing calendar.
// Never put an insurer, document identifier or medical detail on a lock screen.
export function reminderFile(day: string, language: Language, now = new Date(), benefit = false) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) ||
        new Date(day).toISOString().slice(0, 10) !== day) throw new RangeError("Invalid date")
    const date = day.replaceAll("-", "")
    const stamp = now.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z"
    const title = benefit ? walletReviewCopy[language].benefitEvent : walletReviewCopy[language].event
    return [
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//PolicyWallet//Reminders//EN",
        "BEGIN:VEVENT", "UID:" + crypto.randomUUID() + "@policywallet.gr", "DTSTAMP:" + stamp,
        "DTSTART:" + date + "T090000", "DURATION:PT15M", "CLASS:PRIVATE", "TRANSP:TRANSPARENT",
        "SUMMARY:" + title, "URL:https://www.policywallet.gr/wallet",
        "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:PT0S", "DESCRIPTION:" + title,
        "END:VALARM", "END:VEVENT", "END:VCALENDAR", "",
    ].join("\r\n")
}
