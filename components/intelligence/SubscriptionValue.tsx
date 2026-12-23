"use client"

import { useState } from "react"
import { Clock3 } from "lucide-react"
import { breakEvenMinutes } from "@/lib/intelligence/renewal-value"
import { monthlyAmount } from "@/lib/intelligence/plan"
import s from "./market.module.css"

export function SubscriptionValue({ language }: { language: "el" | "en" }) {
    const t = (el: string, en: string) => language === "el" ? el : en
    const [hourly, setHourly] = useState("")
    const minutes = breakEvenMinutes(hourly)
    return (
        <section className={s.value} data-private="" data-sentry-block="">
            <div>
                <p className={s.kicker}>{t("Κόστος και χρόνος", "Cost and time")}</p>
                <h2>{t("Πόσο χρόνο πρέπει να κερδίσετε τον μήνα;", "How much time would cover the fee?")}</h2>
                <p>{t("Σκεφτείτε τον χρόνο που αφιερώνετε στη συλλογή στοιχείων, στις συγκρίσεις και στην προετοιμασία της συνάντησης του γραφείου σας.",
                    "Think of the time you spend collecting figures, comparing insurers and preparing your monthly agency review.")}</p>
            </div>
            <div>
                <label>{t("Αξία μιας ώρας εργασίας (€)", "Value of one working hour (€)")}
                    <input type="text" autoComplete="off" inputMode="decimal" maxLength={8} placeholder={t("π.χ. 35", "e.g. 35")}
                        value={hourly} onChange={event => setHourly(event.target.value)} />
                </label>
                <div role="status">
                    {minutes ? <strong><Clock3 size={20} aria-hidden />
                        {minutes} {minutes === 1 ? t("λεπτό", "minute") : t("λεπτά", "minutes")} {t("τον μήνα", "a month")}
                    </strong> : hourly && <span>{t("Δώστε ποσό από 0,01 έως 10000 χωρίς διαχωριστικό χιλιάδων.", "Enter 0.01 to 10000 without a thousands separator.")}</span>}
                    <p data-fact="intelligence.price">{monthlyAmount(language)} {t("διά της ωριαίας αξίας σας, σε λεπτά. Ο χρόνος που θα κερδίσετε εξαρτάται από τον τρόπο εργασίας σας.",
                        "divided by your hourly value, rounded up to whole minutes. Actual time saved depends on your workflow.")}</p>
                </div>
            </div>
        </section>
    )
}
