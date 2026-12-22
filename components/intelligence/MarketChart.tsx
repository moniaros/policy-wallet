import { createMarket, type MarketEdition, type Locale, type Series } from "@/lib/intelligence/market"
import styles from "./market.module.css"

export function MarketChart({
    edition,
    language,
    line,
    months,
    shift = 0,
}: {
    edition: MarketEdition
    language: Locale
    line: Series
    months: number
    shift?: number
}) {
    const { marketFormat, measures } = createMarket(edition)
    const { amount, t, month, title } = marketFormat(language)
    const series = edition.lines[line]
    const { annual, scenario } = measures(line, months, shift)
    const projected = [...series.current, ...series.estimate.map((n) => n * (1 + shift / 100))]
    const cumulative = (values: number[]) => {
        let total = 0
        return values.map((v) => (total += v))
    }
    const prior = cumulative(series.prior),
        current = cumulative(projected)
    const ceiling = Math.max(...prior, ...current, annual, scenario, 1)
    const floor = Math.min(0, ...prior, ...current)
    const y = (n: number) => 183 - ((n - floor) / (ceiling - floor)) * 154
    const x = (i: number) => 16 + 39 * i
    const path = (values: number[], first = 0) => values.map((n, i) => x(i + first) + "," + y(n)).join(" ")
    const last = edition.through - 1
    return (
        <figure className={styles.chart}>
            <figcaption>
                {title(line)} · {t("Σωρευτικά ασφάλιστρα", "Cumulative premiums")}
            </figcaption>
            <svg
                viewBox="0 0 464 215"
                role="img"
                aria-label={
                    title(line) +
                    " · 2025 " +
                    amount(annual) +
                    " · " +
                    t("Εκτίμηση", "Estimate") +
                    " 2026 " +
                    amount(scenario)
                }
            >
                {[0, 1, 2, 3].map((i) => (
                    <path
                        key={i}
                        d={"M16 " + (29 + 51 * i) + "h429"}
                        stroke="currentColor"
                        opacity=".14"
                        strokeDasharray="3 4"
                    />
                ))}
                <path d={"M" + x(months - 1) + " 21V183"} stroke="currentColor" opacity=".35" />
                <polyline points={path(prior)} stroke="#90a5bb" strokeWidth="2.6" fill="none" />
                <polyline
                    points={path(current.slice(0, last + 1))}
                    stroke="var(--plot)"
                    strokeWidth="3.6"
                    fill="none"
                    strokeLinejoin="round"
                />
                <polyline
                    points={path(current.slice(last), last)}
                    stroke="var(--project)"
                    strokeWidth="3.2"
                    fill="none"
                    strokeDasharray="6 5"
                />
                {current.map((n, i) => (
                    <circle
                        cx={x(i)}
                        cy={y(n)}
                        r={months === i + 1 ? 6 : 3.7}
                        key={i}
                        fill={i > last ? "var(--project)" : "var(--plot)"}
                        stroke="var(--plot-bg)"
                        strokeWidth={2}
                    >
                        <title>{month(i + 1) + " · " + amount(n)}</title>
                    </circle>
                ))}
                {[0, 2, 5, 8, 11].map((i) => (
                    <text key={i} x={x(i)} y="206" fill="currentColor" fontSize="13" textAnchor="middle">
                        {month(i + 1)}
                    </text>
                ))}
            </svg>
            <div className={styles.legend}>
                <span>2025</span>
                <span>2026</span>
                <span>{t("Εκτίμηση", "Estimate")}</span>
            </div>
        </figure>
    )
}
