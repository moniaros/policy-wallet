import type editionData from "./edition.json"

export type MarketEdition = typeof editionData
export type Locale = "el" | "en"
export type Series = keyof MarketEdition["lines"]
export type Ranking = keyof MarketEdition["ranks"]
type Pair = [string, string]
export const names: Record<Series, Pair> = {
    total: ["Σύνολο αγοράς", "Whole market"],
    life: ["Ζωή", "Life"],
    nonlife: ["Ζημιές", "Non-life"],
    I: ["Ασφαλίσεις ζωής", "Life insurance"],
    II: ["Γάμος και γέννηση", "Marriage and birth"],
    III: ["Ζωή συνδεδεμένη με επενδύσεις", "Unit-linked life"],
    IV: ["Διαρκής ασφάλιση υγείας", "Permanent health"],
    V: ["Τοντίνες", "Tontines"],
    VI: ["Κεφαλαιοποίηση", "Capital redemption"],
    VII: ["Ομαδικά συνταξιοδοτικά", "Group pensions"],
    1: ["Ατυχήματα", "Accident"],
    2: ["Ασθένειες", "Sickness"],
    3: ["Χερσαία οχήματα", "Land vehicles"],
    4: ["Σιδηροδρομικά οχήματα", "Railway rolling stock"],
    5: ["Αεροσκάφη", "Aircraft"],
    6: ["Πλοία", "Ships"],
    7: ["Μεταφερόμενα εμπορεύματα", "Goods in transit"],
    8: ["Πυρκαγιά και φυσικά στοιχεία", "Fire and natural forces"],
    9: ["Λοιπές ζημιές αγαθών", "Other damage to property"],
    10: ["Αστική ευθύνη αυτοκινήτου", "Motor vehicle liability"],
    11: ["Αστική ευθύνη αεροσκαφών", "Aircraft liability"],
    12: ["Αστική ευθύνη πλοίων", "Liability for ships"],
    13: ["Γενική αστική ευθύνη", "General liability"],
    14: ["Πιστώσεις", "Credit"],
    15: ["Εγγυήσεις", "Suretyship"],
    16: ["Διάφορες χρηματικές απώλειες", "Miscellaneous financial loss"],
    17: ["Νομική προστασία", "Legal expenses"],
    18: ["Βοήθεια", "Assistance"],
}
export const sectors: Series[] = ["total", "life", "nonlife"]
export const classes = (Object.keys(names) as Series[]).filter((key) => !sectors.includes(key))
export const rankLines: Record<Ranking, Series> = {
    T1: "total",
    T2: "life",
    T3: "I",
    T4: "III",
    T5: "VII",
    "25N1": "nonlife",
    "25N2": "1",
    "25N3": "2",
    "25N4": "3",
    "25N5": "6",
    "25N6": "7",
    "25N7": "8",
    "25N8": "9",
    "25N9": "10",
    "25N10": "12",
    "25N11": "13",
    "25N12": "15",
    "25N13": "16",
    "25N14": "17",
    "25N15": "18",
}
export const deals = "https://www.piraeusgroup.gr/en/press-office/news-announcements/press-release-27-11-2025"
export const sum = (items: number[]) => items.reduce((a, b) => a + b, 0)
export function growth(value: number, prior: number | null) {
    return prior !== null && prior > 0 ? (value / prior - 1) * 100 : null
}

// Only the authorized server page supplies an edition. Client bundles contain calculations, never the dataset.
export function createMarket(edition: MarketEdition) {
    function measures(line: Series, months = edition.through, shift = 0) {
        if (
            !Number.isInteger(months) ||
            months < 1 ||
            months > edition.through ||
            !Number.isFinite(shift) ||
            Math.abs(shift) > 25
        )
            throw new RangeError("Invalid comparison")
        const { prior, current, estimate } = edition.lines[line]
        const before = sum(prior.slice(0, months)),
            actual = sum(current.slice(0, months))
        const reported = sum(current),
            balance = sum(estimate),
            annual = sum(prior)
        const base = reported + balance
        const scenario = base + (balance * shift) / 100
        return {
            before,
            actual,
            delta: actual - before,
            growth: growth(actual, before),
            reported,
            balance,
            annual,
            base,
            scenario,
            change: growth(scenario, annual),
        }
    }
    function compareBook(key: Series, months: number, previous: number, current: number) {
        if (![previous, current].every((n) => Number.isFinite(n) && n >= 0 && n <= 1e12) || !previous) return null
        const market = measures(key, months)
        if (market.growth === null) return null
        const own = growth(current, previous)!
        return {
            own,
            market: market.growth,
            gap: own - market.growth,
            target: (previous * market.actual) / market.before,
        }
    }
    function marketFormat(language: Locale) {
        const t = (el: string, en: string) => (language === "el" ? el : en)
        const locale = t("el-GR", "en-GB")
        const number = (n: number, d = 1) =>
            n.toLocaleString(locale, { minimumFractionDigits: d, maximumFractionDigits: d })
        // A nonzero share or movement must never be shown as zero. Some classes
        // are below 0.001% of the survey and the annual tables include 0.001%.
        const share = (value: number, precision = 2) => {
            let digits = precision
            while (value !== 0 && digits < 5 && Math.abs(value) < 10 ** -digits) digits++
            if (value !== 0 && Math.abs(value) < 1e-5) return (value < 0 ? ">−" : "<") + number(1e-5, 5) + "%"
            return number(value, digits) + "%"
        }
        const pct = (n: number | null, d = 1) => (n === null ? "—" : (n > 0 && n >= 1e-5 ? "+" : "") + share(n, d))
        const money = (text: string) => t(text + " €", "€" + text)
        const eur = (n: number) => money(number(n, 0))
        const amount = (n: number) =>
            Math.abs(n) >= 1e9
                ? money(number(n / 1e9, 2) + t(" δισ.", "bn"))
                : Math.abs(n) >= 100000
                  ? money(number(n / 1e6, 2) + t(" εκατ.", "m"))
                  : eur(n)
        const title = (key: Series) => names[key][language === "el" ? 0 : 1]
        const month = (m: number) =>
            new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(
                Date.UTC(edition.year, m - 1, 1),
            )
        const period = (m: number, y = edition.year) => (m > 1 ? month(1) + " – " : "") + month(m) + " " + y
        return { t, number, pct, share, eur, amount, title, month, period }
    }

    function insurerLines(identity: string) {
        return (Object.keys(rankLines) as Ranking[])
            .flatMap((id) => {
                if (["total", "life", "nonlife"].includes(rankLines[id])) return []
                const r = edition.ranks[id].rows.find((item) => item.identity === identity)
                if (!r) return []
                return [{ id, r, delta: r.prior === null ? null : r.value - r.prior }]
            })
            .sort((a, b) => Math.abs(b.delta ?? 0) - Math.abs(a.delta ?? 0))
    }

    function exportRows(
        key: Series,
        months: number,
        table: Ranking,
        shift: number,
        language: Locale,
        included?: readonly string[],
    ) {
        const { t, title, period, month } = marketFormat(language)
        const m = measures(key, months, shift)
        const fy = edition.year
        const model =
            t("Μοντέλο PolicyWallet με στοιχεία ΕΑΕΕ", "PolicyWallet model using EAEE data") + " · " + edition.csv
        const rows = [
            [
                t("Κλάδος", "Business line"),
                t("Περίοδος", "Period"),
                t("Ασφάλιστρα (€)", "Premiums (€)"),
                t("Πηγή", "Source"),
            ],
            [title(key), period(months, fy - 1), m.before.toFixed(2), edition.csv],
            [title(key), period(months), m.actual.toFixed(2), edition.csv],
            [title(key), "FY " + (fy - 1), m.annual.toFixed(2), edition.csv],
            ...(months === edition.through
                ? []
                : [[title(key), period(edition.through), m.reported.toFixed(2), edition.csv]]),
            [title(key), t("Ετήσια εκτίμηση ", "Annual estimate ") + fy, m.base.toFixed(2), model],
            [
                title(key),
                t("Σενάριο υπολοίπου ", "Remaining-period scenario ") + fy + " (" + shift + "%)",
                m.scenario.toFixed(2),
                model,
            ],
            [],
            [
                title(key),
                t("Μήνας", "Month"),
                String(fy - 1) + " (€)",
                String(fy) + " (€)",
                t("Διαφορά (€)", "Change (€)"),
                t("Μεταβολή (%)", "Growth (%)"),
                t("Πηγή", "Source"),
            ],
            ...edition.lines[key].current.slice(0, months).map((current, i) => {
                const prior = edition.lines[key].prior[i]
                return [
                    title(key),
                    month(i + 1),
                    prior.toFixed(2),
                    current.toFixed(2),
                    (current - prior).toFixed(2),
                    growth(current, prior)?.toFixed(3) ?? "",
                    edition.csv,
                ]
            }),
            [
                title(key),
                period(months),
                m.before.toFixed(2),
                m.actual.toFixed(2),
                m.delta.toFixed(2),
                m.growth?.toFixed(3) ?? "",
                edition.csv,
            ],
            [],
            [
                title(rankLines[table]),
                t("Κατάταξη", "Rank"),
                "FY 2024 (€)",
                "FY 2025 (€)",
                t("Μεταβολή (%)", "Growth (%)"),
                t("Μερίδιο (%)", "Share (%)"),
                t("Διαφορά μεριδίου (μ.β.)", "Share change (bp)"),
                t("Εκτίμηση 2026 (€)", "2026 estimate (€)"),
                t("Μέθοδος", "Method"),
                t("Έλεγχοι", "Checks"),
                "WAPE (%)",
                t("Ιστορικές πηγές", "Historical sources"),
                t("Πηγή", "Source"),
            ],
            ...edition.ranks[table].rows
                .filter((r) => !included || included.includes(r.name))
                .map((r) => [
                    r.name,
                    String(r.rank),
                    r.prior?.toFixed(2) ?? "",
                    r.value.toFixed(2),
                    growth(r.value, r.prior)?.toFixed(3) ?? "",
                    (r.share * 100).toFixed(3),
                    r.bp?.toFixed(3) ?? "",
                    r.outlook?.toFixed(2) ?? "",
                    r.outlook === null ? "" : r.trend ? t("Μισή μεταβολή", "Half change") : t("Σταθερό", "Flat"),
                    String(r.checks),
                    r.wape === null ? "" : (100 * r.wape).toFixed(3),
                    r.sources.join(" | "),
                    edition.ranks[table].url,
                ]),
            [],
            [
                title(key),
                t("Έλεγχοι ενός μήνα", "One-month checks"),
                "MAE (€)",
                t("Μέσο σφάλμα (€)", "Mean signed error (€)"),
                "WAPE (%)",
                t("Πηγή", "Source"),
            ],
            [
                "EAEE",
                String(edition.lines[key].checks.months),
                edition.lines[key].checks.mae.model.toFixed(2),
                edition.lines[key].checks.bias.toFixed(2),
                edition.lines[key].checks.wape === null
                    ? ""
                    : (Number(edition.lines[key].checks.wape) * 100).toFixed(3),
                edition.csv,
            ],
            [
                title(key),
                t("Εκτίμηση (€)", "Estimate (€)"),
                t("Πραγματικό (€)", "Actual (€)"),
                t("Αναθεώρηση εννεαμήνου (€)", "9M revision (€)"),
                t("Πηγές", "Sources"),
            ],
            [
                "Q4 2025",
                edition.lines[key].archive.prediction.toFixed(2),
                edition.lines[key].archive.actual.toFixed(2),
                edition.lines[key].archive.revision.toFixed(2),
                ...edition.vintages,
            ],
        ]
        return (
            "\uFEFF" +
            rows.map((row) => row.map((cell) => '"' + cell.replaceAll('"', '""') + '"').join(",")).join("\r\n")
        )
    }

    // Bookmarks contain published insurer names only. Revalidate names against the
    // current edition so a change in rank cannot silently select another company.
    function readWatchlist(ranking?: string, watch?: string): { table: Ranking; picked: string[] } {
        const table = ranking && Object.hasOwn(rankLines, ranking) ? (ranking as Ranking) : "T1"
        if (!watch || ranking !== table || watch.length > 1024) return { table, picked: [] }
        const requested = new Set(watch.split("|"))
        const picked = edition.ranks[table].rows.filter((r) => requested.has(r.name)).map((r) => r.name)
        return { table, picked: picked.length >= 2 ? picked : [] }
    }
    function watchlistLink(table: Ranking, names: string[]) {
        const verified = readWatchlist(table, names.join("|"))
        return "/market-desk?" + new URLSearchParams({ ranking: table, watch: verified.picked.join("|") }) + "#rankings"
    }
    return { measures, compareBook, marketFormat, insurerLines, exportRows, readWatchlist, watchlistLink }
}
