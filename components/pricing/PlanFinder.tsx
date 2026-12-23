"use client"

import { useState } from "react"
import { ArrowDown, ArrowUp, SlidersHorizontal } from "lucide-react"
import { findPlan, yearDifference, type Need } from "@/lib/pricing/plan-fit"
import type { BillingPeriod, PricingAudience, PublicPricingPlan } from "@/lib/pricing/public-pricing-content"
import { formatPlanPrice } from "@/lib/pricing/format-plan-price"
import { trackJourneyEvent } from "@/lib/journey/funnel"

const field = "min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-normal text-slate-950 dark:border-slate-600 dark:bg-slate-900 dark:text-white"
const positive = (s: string) => /^[1-9]\d{0,6}$/.test(s) ? Number(s) : 0

export function PlanFinder({ audience, plans, language, period, onPeriod, workspace = false, plansAbove = false }: {
    audience: PricingAudience
    plans: PublicPricingPlan[]
    language: "el" | "en"
    period: BillingPeriod
    onPeriod?: (period: BillingPeriod) => void
    workspace?: boolean
    /** The cards sit above this form, so the arrow points up. */
    plansAbove?: boolean
}) {
    const t = (el: string, en: string) => language === "el" ? el : en
    const [count, setCount] = useState("")
    const [seats, setSeats] = useState("1")
    const [goal, setGoal] = useState<Need["goal"]>("organize")
    const agent = audience === "agent"
    const need: Need = agent
        ? { audience: "agent", count: positive(count), seats: positive(seats),
            goal: goal === "automation" || goal === "commissions" ? goal : "organize" }
        : { audience: "policyholder", count: positive(count),
            goal: goal === "analysis" || goal === "reminders" || goal === "household" ? goal : "organize" }
    const match = findPlan(plans, need, period)
    const valid = need.count > 0 && (need.audience !== "agent" || need.seats > 0)
    const delta = match && yearDifference(match.plan)
    const money = (n: number) => formatPlanPrice(n, language)
    const cheaper = delta && delta > 0 ? "annual" : "monthly"
    if (!plans.some(p => p.fit)) return null
    return (
        <div className="mb-7 overflow-hidden rounded-3xl border border-[#29685B]/20 bg-[#f2f8f6] p-5 text-left sm:p-6 dark:bg-slate-900" data-private="" data-sentry-block="">
            <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold">
                <SlidersHorizontal size={19} aria-hidden />
                {t("Ποιο πλάνο καλύπτει τις ανάγκες σας;", "Which plan fits your needs?")}
            </h2>
            <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr] lg:items-center">
                <div className="flex flex-wrap gap-3 text-sm font-semibold">
                    <label className="grid min-w-0 flex-[1_1_8rem] gap-1.5">
                        {agent ? t("Πελάτες", "Clients") : t("Ασφαλιστήρια", "Policies")}
                        <input className={field} inputMode="numeric" maxLength={7} placeholder={t("Πλήθος", "Count")}
                            autoComplete="off" value={count} onChange={e => setCount(e.target.value)} />
                    </label>
                    {agent && <label className="grid min-w-0 flex-[1_1_8rem] gap-1.5">
                        {t("Μέλη ομάδας", "Team members")}
                        <input className={field} inputMode="numeric" maxLength={7} autoComplete="off"
                            value={seats} onChange={e => setSeats(e.target.value)} />
                    </label>}
                    <label className="grid min-w-0 flex-[3_1_15rem] gap-1.5">
                        {t("Προτεραιότητα", "Top priority")}
                        <select className={field} value={need.goal} onChange={e => setGoal(e.target.value as Need["goal"])}>
                            <option value="organize">{agent ? t("Οργάνωση πελατών", "Client records") : t("Οργάνωση ασφαλιστηρίων", "Policy records")}</option>
                            {agent ? <>
                                <option value="automation">{t("Αυτοματισμοί ανανέωσης", "Renewal automation")}</option>
                                <option value="commissions">{t("Παρακολούθηση προμηθειών", "Commission tracking")}</option>
                            </> : <>
                                <option value="reminders">{t("Πολλαπλές υπενθυμίσεις", "Multiple reminders")}</option>
                                <option value="analysis">{t("Αναλυτικός έλεγχος με AI", "Deep AI analysis")}</option>
                                <option value="household">{t("Οικογενειακή επισκόπηση", "Household review")}</option>
                            </>}
                        </select>
                    </label>
                </div>
                <div className="grid gap-1 text-sm leading-relaxed" aria-live="polite" aria-atomic="true">
                    {match ? <>
                        <span>{t("Χαμηλότερη τιμή που καλύπτει τις επιλογές σας", "Lowest listed price for your selection")}</span>
                        <a className="inline-flex min-h-11 items-center gap-2 text-lg font-bold text-primary underline underline-offset-4"
                            href={"#plan-" + (workspace && !agent ? match.plan.checkoutPlanId ?? "ph-free" : match.plan.key)} onClick={() => trackJourneyEvent("plan_selected", {
                                plan: match.plan.key, billing_period: period, trigger_source: workspace ? "workspace_plan_finder" : "plan_finder", locale: language,
                            })}>
                            {match.plan.name[language]} · {money(match.rate)}{match.rate > 0 && match.plan.pricing[period]?.period[language]}
                            {plansAbove ? <ArrowUp size={16} aria-hidden /> : <ArrowDown size={16} aria-hidden />}
                        </a>
                        {match.plan.checkoutUnavailableReason && <span>{t("Οι νέες αγορές είναι σε παύση.", "New purchases are paused.")}</span>}
                        {onPeriod && !!delta && cheaper !== period && <button className="min-h-11 text-left font-semibold underline underline-offset-4" type="button" onClick={() => onPeriod(cheaper)}>
                            {cheaper === "annual" ? t("Ετήσια πληρωμή", "Pay annually") : t("Μηνιαία πληρωμή", "Pay monthly")}
                            {" · "}{money(Math.abs(delta))} {t("λιγότερα σε 12 μήνες", "less over 12 months")}
                        </button>}
                    </> : valid ? t("Κανένα πλάνο αυτοεξυπηρέτησης δεν καλύπτει αυτές τις επιλογές. Δείτε τα όρια στον πίνακα.", "No self-service plan fits. Check the limits in the comparison table.")
                        : count === "" ? t("Συμπληρώστε το πλήθος για να δείτε ποιο πλάνο σας καλύπτει στη χαμηλότερη τιμή.", "Enter a count to see the lowest-priced plan that fits.")
                        : t("Χρησιμοποιήστε θετικούς ακέραιους αριθμούς.", "Use positive whole numbers.")}
                </div>
            </div>
        </div>
    )
}
