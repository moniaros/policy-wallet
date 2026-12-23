/**
 * PW-ASSET-01 Stage 1 — the asset rows a page shows, end to end.
 *
 * asset-status.test.ts and asset-view.test.ts pin the rules and the words on
 * hand-made member lists. This file starts one step earlier, from POLICIES as
 * the database holds them, through the real `buildAssetRows` and the real Greek
 * bundle, and on into the rendered DOM — because every defect the adversarial
 * review found (docs/series/PW-ASSET-01/REVIEW.md) lived in a seam between two
 * pieces that each passed their own test:
 *
 *   C1  a policy whose extraction failed made its car green;
 *   M1  a status door (`/wallet?status=expired`) landed on grouped rows;
 *   M3  the home page and the wallet resolved the same row at two instants;
 *   M6  the home page lost the policies that belong to no asset.
 *
 * WHAT IT CLAIMS: for the households built below. The live pages are measured
 * on a seeded household by tests/measure/dashboard-assets.spec.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, within } from "@testing-library/react"
import Link from "next/link"
import { LanguageProvider } from "@/contexts/LanguageContext"
import { TranslationsProvider } from "@/contexts/TranslationsProvider"
import { AssetSummary } from "@/components/assets/AssetSummary"
import { HOME_ASSET_ROWS, HomeAssetsSection } from "@/components/assets/HomeAssetsSection"
import { AssetGroups } from "@/components/wallet/AssetGroups"
import { PolicyWallet } from "@/components/wallet/PolicyWallet"
import type { Policy } from "@/components/wallet/types"
import { buildAssetRows, type AssetRowPolicy } from "@/lib/assets/asset-rows"
import { compareAssetViews, type AssetView } from "@/lib/assets/asset-view"
import { el } from "@/lib/i18n/translations/el"
import { getPolicyStatusView } from "@/lib/wallet/policy-status-view"

const DAY = 86_400_000
const NOW = new Date("2026-11-24T10:00:00Z")
const day = (days: number) => new Date(Date.UTC(2026, 10, 24) + days * DAY)
const ymd = (days: number) => day(days).toISOString().slice(0, 10)

type Row = AssetRowPolicy & { id: string; lineOfBusiness: string }

/** A policy as the database holds it. `end` is days from NOW. */
function stored(id: string, lineOfBusiness: string, subject: Record<string, unknown>, end: number | null, over: Partial<Row> = {}): Row {
    return {
        id,
        policyNumber: `N-${id}`,
        insurerName: "Interamerican",
        lineOfBusiness,
        status: "active",
        startDate: end === null ? day(-100) : day(end - 365),
        endDate: end === null ? null : day(end),
        premiumAmount: 300,
        premiumCurrency: "EUR",
        lastAnalyzedAt: day(-10),
        ownerKey: "me",
        acordData: { ...subject, policy: end === null ? {} : { expirationDate: ymd(end) } },
        ...over,
    }
}

const YARIS = { vehicle: { make: "Toyota", model: "Yaris", plateNumber: "ΙΚΧ-1234" } }
const HOME = { property: { address: "Λεωφόρος Κηφισίας 123, Αθήνα 115 23" } }

const rowsFor = (policies: Row[], now: Date = NOW) => buildAssetRows(policies, el, "el", now)
const only = (policies: Row[], now: Date = NOW) => {
    const built = rowsFor(policies, now)
    expect(built.rows).toHaveLength(1)
    return built.rows[0]
}

// ── C1 ──────────────────────────────────────────────────────────────────────
describe("a policy whose document was not properly read never turns its asset green", () => {
    const failures: Array<[string, Partial<Row>]> = [
        ["stored action_needed (every failure path of the analysis writes it)", { status: "action_needed" }],
        ["stored incomplete", { status: "incomplete" }],
        ["a placeholder policy number", { policyNumber: "PENDING-7f3a" }],
        ["a placeholder insurer", { insurerName: "__PENDING_EXTRACTION__" }],
        ["no policy number at all", { policyNumber: "" }],
    ]

    it.each(failures)("%s, end date 200 days out: amber «Λείπουν στοιχεία», not «Σε ισχύ έως»", (_name, over) => {
        const row = only([stored("p1", "motor", YARIS, 200, over)])
        expect(row.view.statusText).toBe("Λείπουν στοιχεία")
        expect(row.view.tone).toBe("warning")
        expect(row.view.statusKey).toBe("needs_review")
        // …and it is what the policy's own pill says.
        expect(row.members).toEqual([{ policyId: "p1", tone: "warning", label: "Απαιτείται ενέργεια" }])
    })

    it("beside an expired policy it is still not cover in force", () => {
        const row = only([
            stored("p1", "motor", YARIS, 100, { status: "action_needed" }),
            stored("p2", "motor", YARIS, -10),
        ])
        expect(row.view.statusText).toBe("Λείπουν στοιχεία")
        expect(row.view.countText).toBe("1 από 2 ασφαλιστήρια")
    })

    it("beside a readable policy, the row is green on THAT policy's date and counts the other out", () => {
        const row = only([
            stored("ok", "motor", YARIS, 210),
            stored("failed", "motor", YARIS, 340, { status: "action_needed" }),
        ])
        expect(row.view.statusText).toBe("Σε ισχύ έως 22/06/2027")
        expect(row.view.countText).toBe("1 από 2 ασφαλιστήρια")
        expect(row.view.notes).toEqual(["1 με στοιχεία που λείπουν"])
    })

    // ── REVIEW-2 M-A: the shape the upload path actually writes ─────────────
    it("an upload nobody could read — action_needed, premium 0, never analysed — states no cost", () => {
        const row = only([stored("up", "motor", YARIS, 365, { status: "action_needed", premiumAmount: 0, lastAnalyzedAt: null })])
        expect(row.view.statusText).toBe("Λείπουν στοιχεία")
        expect(row.view.cost).toEqual({ text: "Δεν διαβάστηκε το ασφάλιστρο", unread: true })
        const priced = only([stored("a", "motor", YARIS, 300, { premiumAmount: 340 }), stored("b", "motor", YARIS, 301, { premiumAmount: 0 })])
        expect(text({ textContent: priced.view.cost!.text } as Element)).toBe("340 €/έτος")
        expect(priced.view.costExclusions).toHaveLength(1)
    })

    it("keeps premium cents and recognises a basic extraction without a deep run", () => {
        const row = only([stored("basic", "motor", { ...YARIS, extraction: { analysisRunId: null } }, 210, { premiumAmount: 412.50, lastAnalyzedAt: null })])
        expect(row.view.notes).toEqual([])
        expect(row.view.cost?.text).toContain("412,50")
    })

    it("a policy typed in by hand and never analysed is said beside the statement", () => {
        const row = only([stored("typed", "motor", YARIS, 210, { lastAnalyzedAt: null })])
        expect(row.view.statusText).toBe("Σε ισχύ έως 22/06/2027")
        expect(row.view.notes).toEqual(["1 δεν έχει αναλυθεί"])
    })
})

describe("the row is resolved together with the policies inside it", () => {
    /** Every stored shape that changes what a policy's own pill says. */
    const SHAPES: Array<(id: string) => Row> = [
        (id) => stored(id, "motor", YARIS, 210),
        (id) => stored(id, "motor", YARIS, 12),
        (id) => stored(id, "motor", YARIS, 0),
        (id) => stored(id, "motor", YARIS, -40),
        (id) => stored(id, "motor", YARIS, 150, { status: "cancelled" }),
        (id) => stored(id, "motor", YARIS, null, { acordData: { ...YARIS, policy: { expirationDate: "δεν αναγράφεται" } } }),
        (id) => stored(id, "motor", YARIS, 300, { status: "analyzing" }),
        (id) => stored(id, "motor", YARIS, 200, { status: "action_needed" }),
        (id) => stored(id, "motor", YARIS, 200, { status: "incomplete" }),
        (id) => stored(id, "motor", YARIS, 200, { policyNumber: "PENDING-1" }),
        (id) => stored(id, "motor", YARIS, 250, { lastAnalyzedAt: null }),
    ]

    // The status RULES are walked exhaustively, to four policies, in
    // asset-status.test.ts. This walks the seam: stored policy → its own pill →
    // the row. Singles and pairs reach every pairing of two states.
    it("for every shape and every pair of shapes on one car: never greener than its policies, and each member is its own pill", () => {
        let walked = 0
        const check = (policies: Row[]) => {
            const row = only(policies)
            const own = policies.map((policy) => getPolicyStatusView(policy, el, NOW))
            expect(row.members).toEqual(policies.map((policy, i) => ({ policyId: policy.id, tone: own[i].tone, label: own[i].label })))
            const name = policies.map((policy, i) => `${own[i].key}`).join(" + ")
            // Green needs a green policy; «Λήγει σε…» needs a policy that says so.
            if (row.view.tone === "positive") expect(own.some((status) => status.tone === "positive"), name).toBe(true)
            if (row.view.statusKey === "expiring") expect(own.some((status) => status.key === "expiring_soon"), name).toBe(true)
            // The denominator is every policy, and the numerator never exceeds it.
            expect(row.view.policyCount, name).toBe(policies.length)
            expect(row.view.countText.startsWith(`${policies.length} `) || row.view.countText.includes(` ${policies.length} `), name).toBe(true)
            walked++
        }
        SHAPES.forEach((a) => check([a("a")]))
        SHAPES.forEach((a) => SHAPES.forEach((b) => check([a("a"), b("b")])))
        expect(walked).toBe(11 + 121)
    })
})

// ── M3 ──────────────────────────────────────────────────────────────────────
describe("one instant, one composition, on both pages", () => {
    const household = [
        stored("y1", "motor", YARIS, 210),
        stored("y2", "motor", YARIS, 20),
        stored("y3", "motor", YARIS, -40),
        stored("h1", "home", HOME, 30),
        stored("health", "health", {}, 90),
    ]

    /** The wallet page hands over ISO strings and a scrubbed identity; the home page hands over rows. */
    const asTheWalletSendsIt = (policy: Row): Row => ({
        ...policy,
        startDate: (policy.startDate as Date).toISOString(),
        endDate: policy.endDate ? (policy.endDate as Date).toISOString() : null,
        lastAnalyzedAt: policy.lastAnalyzedAt ? (policy.lastAnalyzedAt as Date).toISOString() : null,
    })

    it("the same policies at the same instant give the same rows, whichever page asked", () => {
        const home = rowsFor(household)
        const wallet = rowsFor(household.map(asTheWalletSendsIt))
        expect(wallet.rows.map((row) => row.view)).toEqual(home.rows.map((row) => row.view))
        expect(wallet.rows.map((row) => row.view.id)).toEqual(home.rows.map((row) => row.view.id))
        expect(wallet.ungroupedIds).toEqual(["health"])
    })

    it("the clock is a parameter, and the only thing that moves the statement", () => {
        const home = [stored("h1", "home", HOME, 31)]
        expect(only(home, NOW).view.statusText).toBe("Σε ισχύ έως 25/12/2026")
        expect(only(home, new Date(NOW.getTime() + DAY)).view.statusText).toBe("Λήγει σε 30 ημέρες")
        // Same instant, asked twice: the same answer.
        expect(only(home, NOW).view).toEqual(only(home, NOW).view)
    })

    it("a relative's car on your plate is another row, and says whose it is", () => {
        const built = rowsFor([
            stored("mine", "motor", YARIS, 210),
            stored("theirs", "motor", YARIS, 100, { ownerKey: "relative", ownerNote: "Από Μαρία" }),
        ])
        expect(built.rows.map((row) => [row.members.map((m) => m.policyId), row.ownerNote])).toEqual([
            [["mine"], null],
            [["theirs"], "Από Μαρία"],
        ])
    })

    it("an irregular policy fails LOUDLY, naming the policies, so the page can fall back to its plain list", () => {
        const odd = stored("odd-1", "motor", YARIS, 210)
        Object.defineProperty(odd, "premiumAmount", { get() { throw new TypeError("not a number") } })
        expect(() => rowsFor([odd, stored("odd-2", "motor", YARIS, 100)])).toThrow(
            "asset row for policies [odd-1, odd-2]: not a number"
        )
    })
})

// ── rendering ───────────────────────────────────────────────────────────────
const withProviders = (ui: React.ReactElement) =>
    render(<LanguageProvider><TranslationsProvider>{ui}</TranslationsProvider></LanguageProvider>)

const NBSP = String.fromCharCode(160)
/** Text as a person reads it: Intl's no-break space as a space, runs of whitespace as one. */
const text = (node: Element | null) => (node?.textContent ?? "").split(NBSP).join(" ").replace(/\s+/g, " ").trim()

describe("AssetSummary renders what the composer said, and nothing else", () => {
    const row = only([
        stored("y1", "motor", YARIS, 210),
        stored("y2", "motor", YARIS, 20, { premiumAmount: null }),
        stored("y3", "motor", YARIS, -40),
    ])

    it("label, statement in the composer's pill classes, denominator, notes, cost", () => {
        const { container } = render(<AssetSummary view={row.view} ownerNote="Από Μαρία" />)
        expect(text(container.querySelector('[data-fact="asset.label"]'))).toBe("Toyota Yaris")
        const pill = container.querySelector('[data-fact="asset.status"]')!
        expect(text(pill)).toBe("Σε ισχύ έως 22/06/2027")
        for (const cls of row.view.pillClass.split(" ")) expect(pill.classList.contains(cls)).toBe(true)
        expect(text(container)).toContain("ΙΚΧ-1234 · Από Μαρία")
        expect(text(container)).toContain("2 από 3 ασφαλιστήρια")
        expect(text(container)).toContain("1 λήγει σύντομα")
        expect(text(container.querySelector('[data-fact="asset.cost"]'))).toBe("300 €/έτος")
    })

    it("marks the DENOMINATOR alone as the count, so a scan reads 3 and not 2", () => {
        const { container } = render(<AssetSummary view={row.view} />)
        const counts = container.querySelectorAll('[data-count="asset.policyCount"]')
        expect(counts).toHaveLength(1)
        expect(text(counts[0])).toBe("3")
        expect(counts[0].getAttribute("data-count-subject")).toBe(row.view.id)
    })

    it("an amber row is rendered amber", () => {
        const failed = only([stored("p1", "motor", YARIS, 200, { status: "action_needed" })])
        const { container } = render(<AssetSummary view={failed.view} />)
        const pill = container.querySelector('[data-fact="asset.status"]')!
        expect(text(pill)).toBe("Λείπουν στοιχεία")
        expect(pill.className).toBe(`inline-flex rounded-full px-2 py-1 text-caption font-semibold ${failed.view.pillClass}`)
        expect(failed.view.pillClass).not.toBe(row.view.pillClass)
    })
})

describe("the home page's card", () => {
    const plates = ["ΑΑΑ-1001", "ΑΑΑ-1002", "ΑΑΑ-1003", "ΑΑΑ-1004", "ΑΑΑ-1005", "ΑΑΑ-1006", "ΑΑΑ-1007"]
    const viewsOf = (ends: number[]): AssetView[] =>
        rowsFor(ends.map((end, i) => stored(`c${i}`, "motor", { vehicle: { plateNumber: plates[i] } }, end)))
            .rows.map((row) => row.view)
            .sort(compareAssetViews)

    const card = (views: AssetView[], hasMorePolicies = false, children?: React.ReactNode) =>
        render(
            <HomeAssetsSection views={views} hasMorePolicies={hasMorePolicies} copy={el.assets} allPoliciesLabel="Όλα τα ασφαλιστήρια" addLabel="Προσθήκη">
                {children}
            </HomeAssetsSection>
        ).container

    it("orders by the calendar — ending soon, needs action, ended, unread, in force — never by a finding", () => {
        const mixed = rowsFor([
            stored("green", "motor", { vehicle: { plateNumber: plates[0] } }, 210),
            stored("unread", "motor", { vehicle: { plateNumber: plates[1] } }, null, { acordData: { vehicle: { plateNumber: plates[1] }, policy: { expirationDate: "—" } } }),
            stored("ended", "motor", { vehicle: { plateNumber: plates[2] } }, -5),
            stored("failed", "motor", { vehicle: { plateNumber: plates[3] } }, 200, { status: "action_needed" }),
            stored("soon", "motor", { vehicle: { plateNumber: plates[4] } }, 9),
        ]).rows.map((row) => row.view).sort(compareAssetViews)
        expect(mixed.map((view) => view.statusKey)).toEqual(["expiring", "needs_review", "expired", "unknown", "in_force"])
        const shown = [...card(mixed).querySelectorAll('[data-testid="home-asset-row"] [data-fact="asset.status"]')].map(text)
        expect(shown).toEqual(["Λήγει σε 9 ημέρες", "Λείπουν στοιχεία", "Έληξε στις 19/11/2026", "Δεν διαβάστηκε η λήξη", "Σε ισχύ έως 22/06/2027"])
    })

    it("within a status, the cover that ends next comes first — whatever order the documents arrived in", () => {
        const views = rowsFor([
            stored("late", "motor", { vehicle: { plateNumber: plates[0] } }, 300),
            stored("in12", "motor", { vehicle: { plateNumber: plates[1] } }, 12),
            // One car, two policies: its row says «σε 25 ημέρες», and one ends in 5.
            stored("in25", "motor", { vehicle: { plateNumber: plates[2] } }, 25),
            stored("in5", "motor", { vehicle: { plateNumber: plates[2] } }, 5),
            stored("early", "motor", { vehicle: { plateNumber: plates[3] } }, 90),
        ]).rows.map((row) => row.view).sort(compareAssetViews)
        expect(views.map((view) => view.statusText)).toEqual([
            "Λήγει σε 25 ημέρες", // its other policy ends in 5 — the next cover to end on the page
            "Λήγει σε 12 ημέρες",
            "Σε ισχύ έως 22/02/2027",
            "Σε ισχύ έως 20/09/2027",
        ])
        expect(views[0].notes).toEqual(["1 λήγει νωρίτερα"])
    })

    it("shows at most five rows, each a door to that asset in the wallet, and says when there are more", () => {
        const views = viewsOf([210, 211, 212, 213, 214, 215, 216])
        const container = card(views)
        const links = [...container.querySelectorAll('[data-testid="home-asset-row"] a')].map((a) => a.getAttribute("href"))
        expect(links).toEqual(views.slice(0, HOME_ASSET_ROWS).map((view) => `/wallet#asset-${view.id}`))
        expect(text(container.querySelector('[data-testid="home-assets-more"]'))).toBe(el.assets.home.remainderNote)
    })

    it("says nothing about 'more' when everything is on the page", () => {
        const container = card(viewsOf([210, 211]))
        expect(container.querySelector('[data-testid="home-assets-more"]')).toBeNull()
        expect(container.textContent).not.toContain(el.assets.remainder)
    })

    it("policies that belong to no asset keep their own rows, under their own heading", () => {
        const container = card(viewsOf([210]), false, <ul><li><Link href="/wallet/health-1">Υγεία</Link></li></ul>)
        const heading = [...container.querySelectorAll("h3")].map(text)
        expect(heading).toEqual([el.assets.remainder])
        expect(container.querySelector('a[href="/wallet/health-1"]')).not.toBeNull()
        expect(container.querySelector('[data-testid="home-assets-more"]')).toBeNull()
        // More ungrouped policies than rows: the sentence appears.
        expect(card(viewsOf([210]), true, <ul />).querySelector('[data-testid="home-assets-more"]')).not.toBeNull()
    })

    it("prints no total of its own", () => {
        const container = card(viewsOf([210, 211]))
        expect(container.querySelector('[data-count="asset.count"]')).toBeNull()
    })
})

// ── the wallet ──────────────────────────────────────────────────────────────
const HOUSEHOLD: Row[] = [
    stored("y1", "motor", YARIS, 210),
    stored("y2", "motor", YARIS, 20),
    stored("y3", "motor", YARIS, -40, { policyNumber: "N-expired-yaris" }),
    stored("h1", "home", HOME, 300, { lastAnalyzedAt: null }),
    stored("health", "health", {}, 90),
    stored("life", "life", {}, -15),
]

const toWalletPolicy = (row: Row): Policy => ({
    id: row.id,
    policyNumber: row.policyNumber ?? "",
    insurerName: row.insurerName ?? "",
    insurerLogo: null,
    lineOfBusiness: row.lineOfBusiness as Policy["lineOfBusiness"],
    status: row.status as Policy["status"],
    startDate: (row.startDate as Date).toISOString(),
    endDate: (row.endDate as Date).toISOString(),
    lastAnalyzedAt: row.lastAnalyzedAt ? (row.lastAnalyzedAt as Date).toISOString() : null,
    lastUpdated: "2026-11-01",
    sharedWithAgents: [],
    coverageHighlights: [],
    documents: [],
    acordData: row.acordData,
    premiumAmount: 300,
    premiumCurrency: "EUR",
})

describe("the wallet lays out the server's rows and decides nothing about them", () => {
    // The browser's lifecycle must see the same instant as the server fixture.
    beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW) })
    afterEach(() => { vi.useRealTimers() })

    const serverRows = rowsFor(HOUSEHOLD).rows
    const policies = HOUSEHOLD.map(toWalletPolicy)
    const wallet = (props: Partial<React.ComponentProps<typeof PolicyWallet>> = {}) =>
        withProviders(<PolicyWallet policies={policies} assetRows={serverRows} onViewPolicy={() => {}} {...props} />).container

    const assetRowsIn = (container: HTMLElement) => [...container.querySelectorAll('[data-testid="asset-row"]')]
    const statements = (container: HTMLElement) =>
        assetRowsIn(container).map((row) => `${text(row.querySelector('[data-fact="asset.label"]'))}: ${text(row.querySelector('[data-fact="asset.status"]'))}`)
    const switchIn = (container: HTMLElement) => container.querySelector(`[role="group"][aria-label="${el.assets.arrangementLabel}"]`)

    it("by default: one row per asset, with the server's words, and the rest as policy cards", () => {
        const container = wallet()
        expect(statements(container)).toEqual([
            "Toyota Yaris: Σε ισχύ έως 22/06/2027",
            "Λεωφόρος Κηφισίας 123: Σε ισχύ έως 20/09/2027",
        ])
        // The heading states no number of things: uncertain matches are never merged.
        expect(text(container.querySelector("#wallet-assets-heading"))).toBe(el.assets.heading)
        expect(container.querySelector('[data-count="asset.count"]')).toBeNull()
        expect(text(container.querySelector('[data-count="portfolio.ungroupedPolicyCount"]'))).toBe("(2)")
        // The never-analysed home says so on its row.
        expect(text(assetRowsIn(container)[1])).toContain("1 δεν έχει αναλυθεί")
        expect(switchIn(container)).not.toBeNull()
    })

    it("every policy of an asset is inside its row, with its own link and the server's pill", () => {
        const yaris = assetRowsIn(wallet())[0]
        const members = [...yaris.querySelectorAll('[data-testid="asset-member"]')]
        expect(members.map((a) => a.getAttribute("href"))).toEqual(["/wallet/y1", "/wallet/y2", "/wallet/y3"])
        expect(members.map((a) => a.querySelector('[data-fact="policy.rowStatus"]')!.getAttribute("data-fact-value"))).toEqual(
            serverRows[0].members.map((member) => member.label)
        )
        expect(yaris.id).toBe(`asset-${serverRows[0].view.id}`)
    })

    // ── M1 ──────────────────────────────────────────────────────────────────
    it.each(["expired", "unanalysed", "failed"])(
        "the «%s» door lands on POLICIES — no grouped row, no switch to group them",
        (status) => {
            const container = wallet({ initialStatusFilter: status })
            expect(assetRowsIn(container)).toHaveLength(0)
            expect(container.querySelector('[data-testid="wallet-assets"]')).toBeNull()
            expect(switchIn(container)).toBeNull()
        }
    )

    it("the expired door shows the expired policies that were counted, the car's among them", () => {
        const container = wallet({ initialStatusFilter: "expired" })
        // The flat list mounts each policy twice — as a card, and as a row of
        // the table a wide screen shows instead — under one test id.
        const listed = [...container.querySelectorAll('[data-testid="policy-card"]')].map(text)
        expect(listed).toHaveLength(2 * 2)
        for (const entry of listed) expect(entry).toContain("Ληγμένο")
        // The car's expired policy is there as a policy, by its plate…
        expect(listed.filter((entry) => entry.includes("ΙΚΧ-1234") && entry.includes("15/10/2026"))).toHaveLength(2)
        // …and so is the expired life policy.
        expect(listed.filter((entry) => entry.includes("N-life"))).toHaveLength(2)
        // Nothing on the page calls the car's cover «Σε ισχύ».
        expect(text(container)).not.toContain("Σε ισχύ έως")
    })

    it("a search narrows which rows appear; a row that appears still describes the whole asset", () => {
        const container = wallet()
        fireEvent.change(container.querySelector(`input[placeholder="${el.wallet.searchPlaceholder}"]`)!, { target: { value: "yaris" } })
        expect(statements(container)).toEqual(["Toyota Yaris: Σε ισχύ έως 22/06/2027"])
        expect(text(assetRowsIn(container)[0])).toContain("2 από 3 ασφαλιστήρια")
        expect(container.querySelector('[data-count="portfolio.ungroupedPolicyCount"]')).toBeNull()
    })

    it("a search finds a home by the line that tells it apart — its locality", () => {
        const container = wallet()
        fireEvent.change(container.querySelector(`input[placeholder="${el.wallet.searchPlaceholder}"]`)!, { target: { value: "115 23" } })
        expect(statements(container)).toEqual(["Λεωφόρος Κηφισίας 123: Σε ισχύ έως 20/09/2027"])
    })

    it("«Χωριστά» shows every policy as a card, and «Ομαδοποιημένα» brings the rows back", () => {
        const container = wallet()
        const [things, separately] = [...switchIn(container)!.querySelectorAll("button")]
        expect([text(things), text(separately)]).toEqual([el.assets.arrangementThings, el.assets.arrangementPolicies])
        fireEvent.click(separately)
        expect(assetRowsIn(container)).toHaveLength(0)
        expect(separately.getAttribute("aria-pressed")).toBe("true")
        fireEvent.click(things)
        expect(assetRowsIn(container)).toHaveLength(2)
    })

    it("the switch buttons are full-height touch targets", () => {
        for (const button of switchIn(wallet())!.querySelectorAll("button")) {
            expect(button.classList.contains("min-h-11")).toBe(true)
        }
    })

    it("`?view=policies` opens on the flat list", () => {
        const container = wallet({ preferPolicyList: true })
        expect(assetRowsIn(container)).toHaveLength(0)
        expect(switchIn(container)).not.toBeNull()
    })

    it("a row whose policies this page does not all list is not shown — its count would overstate", () => {
        const container = wallet({ policies: policies.filter((policy) => policy.id !== "y3") })
        expect(statements(container)).toEqual(["Λεωφόρος Κηφισίας 123: Σε ισχύ έως 20/09/2027"])
        // The two Yaris policies that ARE listed stay reachable, as cards.
        expect(text(container.querySelector('[data-count="portfolio.ungroupedPolicyCount"]'))).toBe("(4)")
    })

    it("with the flag off the wallet is the list it always was", () => {
        const container = wallet({ assetRows: undefined })
        expect(assetRowsIn(container)).toHaveLength(0)
        expect(switchIn(container)).toBeNull()
        expect(container.querySelector('[data-testid="wallet-assets"]')).toBeNull()
    })

    it("AssetGroups keeps type order and never invents a row", () => {
        const rows = serverRows.map((row) => ({
            view: row.view,
            ownerNote: row.ownerNote,
            members: row.members.map((member) => ({ policy: policies.find((p) => p.id === member.policyId)!, tone: member.tone, label: member.label })),
        }))
        const { container } = withProviders(
            <AssetGroups rows={[...rows].reverse()} copy={el.assets} language="el" policyFallbackLabel="Ασφαλιστήριο" />
        )
        expect([...container.querySelectorAll("h3")].map(text)).toEqual([el.assets.types.vehicle, el.assets.types.property])
        expect(container.querySelectorAll('[data-testid="asset-row"]')).toHaveLength(2)
        const list = within(container).getByLabelText("Ασφαλιστήρια: Toyota Yaris")
        expect(list.querySelectorAll("li")).toHaveLength(3)
    })
})
