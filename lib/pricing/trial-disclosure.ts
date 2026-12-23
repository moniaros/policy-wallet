/**
 * The ONE sentence that discloses a plan's free trial, wherever that plan is sold.
 *
 * Owner decision 2026-10-22 (PW-C02-D10): Family keeps its 14-day trial, and every surface
 * that sells it says so — length and price are read from the plan row, never typed:
 *   «Δωρεάν δοκιμή {days} ημερών, μία φορά ανά άτομο. Μετά χρεώνεται {price} τον μήνα, εκτός αν ακυρώσετε πριν λήξει.»
 * The annual variant states the annual price («τον χρόνο»). «Μία φορά ανά άτομο» is the owner's
 * decision of 2026-12-23, enforced by lib/billing/once-per-person.ts at the checkout itself.
 *
 * Guard: tests/unit/trial-disclosure-everywhere.test.ts — a surface that sells Family without
 * importing this module fails.
 */
import { formatPlanPrice } from "@/lib/pricing/format-plan-price"

type Bilingual = { el: string; en: string }
export type TrialPeriod = "monthly" | "annual"

/** null when the plan has no trial: nothing is disclosed that does not exist. */
export function trialDisclosure(trialDays: number, price: number, period: TrialPeriod): Bilingual | null {
    if (!(trialDays > 0)) return null
    const el = formatPlanPrice(price, "el")
    const en = formatPlanPrice(price, "en")
    return period === "annual"
        ? {
              el: `Δωρεάν δοκιμή ${trialDays} ημερών, μία φορά ανά άτομο. Μετά χρεώνεται ${el} τον χρόνο, εκτός αν ακυρώσετε πριν λήξει.`,
              en: `Free ${trialDays}-day trial, once per person. Then ${en} a year is charged, unless you cancel before it ends.`,
          }
        : {
              el: `Δωρεάν δοκιμή ${trialDays} ημερών, μία φορά ανά άτομο. Μετά χρεώνεται ${el} τον μήνα, εκτός αν ακυρώσετε πριν λήξει.`,
              en: `Free ${trialDays}-day trial, once per person. Then ${en} a month is charged, unless you cancel before it ends.`,
          }
}
