/**
 * PW-ASSET-01 Stage 1 — three single-source rules, guarded from the filesystem.
 *
 * 1. AN ASSET'S STATUS IS A CALENDAR FACT. The modules that derive, word and
 *    render an asset must not import anything about gaps, severity, scores,
 *    recommendations or risk. The series puts those out of scope, and the
 *    reason is the product's oldest defect: the day a "covered" pill depends on
 *    whether findings exist, a wallet nothing has analysed turns green.
 *
 * 2. THE STATEMENT IS WORDED IN ONE PLACE. Only lib/assets/asset-view.ts may
 *    read `assets.status.*`, `assets.count.*`, `assets.notes.*` or
 *    `assets.cost.*` from a translation bundle. A surface that composed its own
 *    «Σε ισχύ έως …» would drift from the others. Two matchers: the namespace
 *    path, and — because `const copy = t.assets` hides the path — the names of
 *    the statement's own strings, DERIVED from the Greek bundle (every key under
 *    those four groups that exists nowhere else in the bundle).
 *
 * 3. A ROW IS COMPOSED IN ONE PLACE, AT AN INSTANT IT IS HANDED. Only
 *    lib/assets/asset-rows.ts may call `buildAssetView` / `resolveAssetCost` /
 *    `deriveAssets`, and no asset module may read the clock itself — `now` is a
 *    required parameter all the way down. The first version composed the home
 *    page's rows on the server and the wallet's in the browser: one car, two
 *    instants, «σε 12 ημέρες» on one page and «σε 11» on the other
 *    (REVIEW.md M3; CLAUDE.md "Pass the server's values down").
 *
 * WHAT THIS WALKS
 *   rule 1 — every .ts/.tsx file under lib/assets/ and components/assets/,
 *            enumerated from disk, plus the wallet's asset component;
 *   rules 2, 3 — every .ts/.tsx file under app/, components/ and lib/ except
 *            the translation bundles and the one module each rule names; the
 *            clock half of rule 3 walks rule 1's asset modules.
 *
 * WHAT IT CLAIMS: import specifiers (static and dynamic) and property-access
 * text, with comments stripped. It does not follow re-exports: a module outside
 * the asset folders that itself imports gap code, re-exported under an innocent
 * name, would pass rule 1. Keep asset code importing from where things live.
 *
 * Rule 2's name matcher sees a read of `.inForce` whatever object it is read
 * from, so an unrelated property of the same name needs an entry in
 * UNRELATED_NAME with its reason; it does not see a computed key
 * (`copy.status[key]`). Rule 3 matches a CALL by name: a function handed
 * around under another name would pass.
 *
 * Each matcher is proven red on a committed probe and green on a clean one.
 */
import { describe, expect, it } from "vitest"
import { readFileSync, readdirSync, statSync } from "node:fs"
import path from "node:path"
import { el } from "@/lib/i18n/translations/el"

const ROOT = process.cwd()
const PROBES = path.join(ROOT, "tests/fixtures/guard-probes")
const probe = (name: string) => readFileSync(path.join(PROBES, name), "utf8")

function walk(dir: string, out: string[] = []): string[] {
    for (const entry of readdirSync(dir)) {
        if (entry === "node_modules" || entry === ".next" || entry.startsWith(".")) continue
        const full = path.join(dir, entry)
        if (statSync(full).isDirectory()) walk(full, out)
        else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.tsx?$/.test(entry)) out.push(full)
    }
    return out
}
const rel = (file: string) => path.relative(ROOT, file).replace(/\\/g, "/")

const strip = (src: string) =>
    src
        .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
        .replace(/^(\s*)\/\/.*$/gm, "$1")

// ── rule 1 ──────────────────────────────────────────────────────────────────
/** Module specifiers a file imports, statically or dynamically. */
export function importedModules(source: string): string[] {
    const code = strip(source)
    const out: string[] = []
    for (const m of code.matchAll(/\bfrom\s*["']([^"']+)["']/g)) out.push(m[1])
    for (const m of code.matchAll(/\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)) out.push(m[1])
    for (const m of code.matchAll(/\brequire\s*\(\s*["']([^"']+)["']\s*\)/g)) out.push(m[1])
    return out
}

/** Anything that knows about findings, their weight, or a verdict. */
const FORBIDDEN_MODULE = /(^|\/)(gaps?|gap-[a-z-]+|severity[a-z-]*|score[a-z-]*|protection[a-z-]*|recommendations?[a-z-]*|risk[a-z-]*)(\/|$|\.)/i

export const forbiddenImports = (source: string) => importedModules(source).filter((spec) => FORBIDDEN_MODULE.test(spec))

const ASSET_FILES = [
    ...walk(path.join(ROOT, "lib/assets")),
    ...walk(path.join(ROOT, "components/assets")),
    path.join(ROOT, "components/wallet/AssetGroups.tsx"),
].map(rel)

describe("an asset's status reads dated facts only", () => {
    it("enumerates the asset modules from disk", () => {
        expect(ASSET_FILES).toContain("lib/assets/asset-status.ts")
        expect(ASSET_FILES).toContain("lib/assets/derive-assets.ts")
        expect(ASSET_FILES).toContain("lib/assets/asset-view.ts")
        expect(ASSET_FILES).toContain("components/assets/AssetSummary.tsx")
        expect(ASSET_FILES.length).toBeGreaterThanOrEqual(7)
    })

    it("is proven red on a static and a dynamic import, green on a clean file", () => {
        expect(forbiddenImports(probe("asset-status-gap-import.ts.txt"))).toEqual([
            "@/lib/gaps/gap-rows",
            "@/lib/gaps/severity-display",
        ])
        expect(forbiddenImports(probe("asset-status-dynamic-score-import.ts.txt"))).toEqual(["@/lib/services/gap-engine"])
        expect(forbiddenImports(probe("asset-status-clean.ts.txt"))).toEqual([])
    })

    it("no asset module imports gap, severity, score, recommendation or risk code", () => {
        const offenders = ASSET_FILES
            .map((file) => ({ file, imports: forbiddenImports(readFileSync(path.join(ROOT, file), "utf8")) }))
            .filter((entry) => entry.imports.length > 0)
        expect(offenders).toEqual([])
    })
})

// ── rule 2 ──────────────────────────────────────────────────────────────────
const COMPOSER = "lib/assets/asset-view.ts"
const STATEMENT_READ = /\bassets\s*\??\.\s*(status|count|notes|cost)\b/

export const composesStatement = (source: string) => STATEMENT_READ.test(strip(source))

const UI_FILES = ["app", "components", "lib"]
    .flatMap((dir) => walk(path.join(ROOT, dir)))
    .map(rel)
    .filter((file) => !file.startsWith("lib/i18n/translations/"))

describe("an asset's statement is worded in one place", () => {
    it("enumerates a real universe", () => {
        expect(UI_FILES.length).toBeGreaterThan(400)
        expect(UI_FILES).toContain(COMPOSER)
        expect(UI_FILES).toContain("components/wallet/PolicyWallet.tsx")
        expect(UI_FILES).toContain("app/(protected)/dashboard/PolicyholderHome.tsx")
    })

    it("is proven red on a surface that words the statement itself", () => {
        expect(composesStatement(probe("asset-statement-second-composer.tsx.txt"))).toBe(true)
        // Handing the whole namespace to the composer is not composing.
        expect(composesStatement("buildAssetView(group, members, cost, t.assets, t.status, lang)")).toBe(false)
        expect(composesStatement("<h2>{t.assets.heading}</h2><p>{copy.types[type]}</p>")).toBe(false)
    })

    it("only the composer reads the statement's strings", () => {
        const others = UI_FILES.filter(
            (file) => file !== COMPOSER && composesStatement(readFileSync(path.join(ROOT, file), "utf8"))
        )
        expect(others).toEqual([])
    })
})

// ── rule 2, second matcher: the statement's own string names ────────────────
const STATEMENT_GROUPS = ["status", "count", "notes", "cost"] as const

/**
 * Keys under `assets.{status,count,notes,cost}` that are used as a key NOWHERE
 * else in the bundle — so reading one, from any object, is reading the
 * statement. Derived, not listed: a string added to the statement tomorrow is
 * guarded tomorrow.
 */
function distinctiveStatementNames(bundle: Record<string, any>): string[] {
    const inStatement = new Set<string>(STATEMENT_GROUPS.flatMap((group) => Object.keys(bundle.assets[group])))
    const elsewhere = new Set<string>()
    const visit = (node: unknown, trail: string[]) => {
        if (!node || typeof node !== "object") return
        for (const [key, value] of Object.entries(node)) {
            const isStatementLeaf = trail.length === 2 && trail[0] === "assets" && (STATEMENT_GROUPS as readonly string[]).includes(trail[1])
            if (!isStatementLeaf) elsewhere.add(key)
            visit(value, [...trail, key])
        }
    }
    visit(bundle, [])
    return [...inStatement].filter((name) => !elsewhere.has(name))
}

const STATEMENT_NAMES = distinctiveStatementNames(el)
const STATEMENT_NAME_READ = new RegExp(`(?:\\.|\\?\\.)\\s*(${STATEMENT_NAMES.join("|")})\\b`, "g")

export const statementNamesRead = (source: string): string[] =>
    [...new Set([...strip(source).matchAll(STATEMENT_NAME_READ)].map((m) => m[1]))]

/** A property that merely shares a name with one of the statement's strings. */
const UNRELATED_NAME: Record<string, { names: string[]; why: string }> = {
    "lib/protection/coverage-status.ts": {
        names: ["inForce"],
        why: "a boolean on the protection page's coverage summary — not a translation string, and not an asset",
    },
}

describe("an asset's statement is worded in one place — however the namespace is reached", () => {
    it("derives the statement's own names from the bundle", () => {
        expect(STATEMENT_NAMES).toEqual(expect.arrayContaining(["inForce", "expiringMany", "expiredNoDate", "endingSoonerOne", "notAnalysedOne", "forTerm", "duplicateOne"]))
        // Names shared with other namespaces cannot be told apart by name, and are left to the path matcher.
        expect(STATEMENT_NAMES).not.toContain("expired")
        expect(STATEMENT_NAMES).not.toContain("unknown")
        expect(STATEMENT_NAMES.length).toBeGreaterThanOrEqual(18)
    })

    it("is proven red on an aliased second composer the path matcher cannot see", () => {
        const aliased = probe("asset-statement-aliased-composer.tsx.txt")
        expect(composesStatement(aliased)).toBe(false)
        expect(statementNamesRead(aliased).sort()).toEqual(["endingSoonOne", "expiringMany", "inForce"])
        expect(statementNamesRead("<h2>{t.assets.heading}</h2><p>{copy.types[type]}</p>")).toEqual([])
    })

    it("only the composer reads them", () => {
        const others = UI_FILES
            .filter((file) => file !== COMPOSER)
            .map((file) => ({
                file,
                names: statementNamesRead(readFileSync(path.join(ROOT, file), "utf8")).filter(
                    (name) => !UNRELATED_NAME[file]?.names.includes(name)
                ),
            }))
            .filter((entry) => entry.names.length > 0)
        expect(others).toEqual([])
    })

    it("every exemption still exists and still needs its entry", () => {
        for (const [file, { names }] of Object.entries(UNRELATED_NAME)) {
            const read = statementNamesRead(readFileSync(path.join(ROOT, file), "utf8"))
            for (const name of names) expect(read, `${file} no longer reads .${name}; drop the exemption`).toContain(name)
        }
    })
})

// ── rule 3 ──────────────────────────────────────────────────────────────────
/** Who may CALL each composing function. Its own module defines it; the row builder calls it. */
const COMPOSING_CALLS: Record<string, string[]> = {
    deriveAssets: ["lib/assets/derive-assets.ts", "lib/assets/asset-rows.ts"],
    resolveAssetCost: ["lib/assets/asset-cost.ts", "lib/assets/asset-rows.ts"],
    buildAssetView: ["lib/assets/asset-view.ts", "lib/assets/asset-rows.ts"],
    resolveAssetStatus: ["lib/assets/asset-status.ts", "lib/assets/asset-view.ts"],
}

export const composingCalls = (source: string): string[] => {
    const code = strip(source)
    return Object.keys(COMPOSING_CALLS).filter((name) => new RegExp(`\\b${name}\\s*(?:<[^>()]*>)?\\s*\\(`).test(code))
}

/** `new Date()` with no argument, or `Date.now()`: the module's own idea of when it is. */
const OWN_CLOCK = /\bnew\s+Date\s*\(\s*\)|\bDate\s*\.\s*now\s*\(/g
export const ownClockReads = (source: string): number => [...strip(source).matchAll(OWN_CLOCK)].length

describe("an asset row is composed in one place, at an instant it is handed", () => {
    it("is proven red on a surface that composes its own rows", () => {
        expect(composingCalls(probe("asset-row-second-composition.tsx.txt")).sort()).toEqual([
            "buildAssetView", "deriveAssets", "resolveAssetCost",
        ])
        // Importing a TYPE, or naming the function in prose, is not calling it.
        expect(composingCalls('import type { AssetView } from "@/lib/assets/asset-view"\n// buildAssetView( is the composer')).toEqual([])
    })

    it("only the row builder calls the composing functions", () => {
        const offenders: string[] = []
        for (const file of UI_FILES) {
            for (const name of composingCalls(readFileSync(path.join(ROOT, file), "utf8"))) {
                if (!COMPOSING_CALLS[name].includes(file)) offenders.push(`${file} calls ${name}()`)
            }
        }
        expect(offenders).toEqual([])
    })

    it("the row builder has exactly the two callers that are server pages", () => {
        const callers = UI_FILES.filter(
            (file) => file !== "lib/assets/asset-rows.ts" && /\bbuildAssetRows\s*\(/.test(strip(readFileSync(path.join(ROOT, file), "utf8")))
        )
        expect(callers.sort()).toEqual(["app/(protected)/dashboard/PolicyholderHome.tsx", "app/(protected)/wallet/page.tsx"])
        for (const file of callers) {
            expect(readFileSync(path.join(ROOT, file), "utf8"), `${file} must be a server module`).not.toMatch(/^\s*["']use client["']/m)
        }
    })

    it("is proven red on a module that reads the clock itself, three ways", () => {
        expect(ownClockReads(probe("asset-reads-own-clock.ts.txt"))).toBe(3)
        // Building a Date FROM a value is not reading the clock.
        expect(ownClockReads("const end = new Date(policy.endDate); const start = new Date(value)")).toBe(0)
    })

    it("no asset module reads the clock: `now` is a parameter all the way down", () => {
        const offenders = ASSET_FILES
            .map((file) => ({ file, reads: ownClockReads(readFileSync(path.join(ROOT, file), "utf8")) }))
            .filter((entry) => entry.reads > 0)
        expect(offenders).toEqual([])
    })
})
