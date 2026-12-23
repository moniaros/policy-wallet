import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { AUTH_SECTIONS, authSections } from "@/app/auth/dictionary-sections"

/**
 * The auth pages get three sections of the dictionary, not all of it. A
 * component that reads another one would print nothing, or crash, on the page
 * where people sign up. The files are found by following imports from app/auth.
 */
const resolve = (from: string, spec: string) => {
    const base = spec.startsWith("@/") ? spec.slice(2) : spec.startsWith(".") ? path.join(path.dirname(from), spec) : null
    if (!base) return undefined
    return ["", ".tsx", ".ts", "/index.ts", "/index.tsx"].map((ext) => base + ext).find((f) => existsSync(f) && statSync(f).isFile())
}

function reachable(roots: string[]) {
    const seen = new Set<string>()
    const visit = (file: string) => {
        if (seen.has(file)) return
        seen.add(file)
        const source = readFileSync(file, "utf8")
        if (/^['"]use server['"]/m.test(source)) return
        for (const m of source.matchAll(/^(?:import|export)\s+(?!type)[\s\S]*?from\s+['"]([^'"]+)['"]|import\(['"]([^'"]+)['"]\)/gm)) {
            const next = resolve(file, m[1] ?? m[2])
            if (next) visit(next)
        }
    }
    roots.forEach(visit)
    return [...seen]
}

/** Top-level dictionary sections a source reads through useLanguage(). */
function sectionsRead(source: string) {
    const names = [...source.matchAll(/\{([^}]*)\}\s*=\s*useLanguage\(/g)]
        .map((m) => m[1].match(/(?:^|[,\s])t(?:\s*:\s*(\w+))?\s*(?:,|$)/))
        .filter((m) => m !== null)
        .map((m) => m![1] ?? "t")
    return [...new Set(names.flatMap((n) => [...source.matchAll(new RegExp(`(?<![\\w.])${n}\\??\\.(\\w+)`, "g"))].map((m) => m[1])))]
}

const allowed = new Set<string>(AUTH_SECTIONS)

describe("sign-in and sign-up get every dictionary section they read", () => {
    const files = reachable(execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "app/auth"], { encoding: "utf8" })
        .split("\n").filter((f) => /\.tsx?$/.test(f)))

    it("no reachable component reads another section", () => {
        const readers = files.filter((f) => f.endsWith(".tsx")).map((f) => [f, sectionsRead(readFileSync(f, "utf8"))] as const).filter(([, s]) => s.length)
        expect(readers.length).toBeGreaterThanOrEqual(6)
        expect(readers.flatMap(([f, s]) => s.filter((k) => !allowed.has(k)).map((k) => `${f}: ${k}`))).toEqual([])
    })

    it("the whole dictionary is not mounted again", () => {
        expect(files).not.toContain("contexts/TranslationsProvider.tsx")
    })

    it("sends plain data in both languages", () => {
        for (const language of ["el", "en"] as const) {
            const sections = authSections(language)
            expect(JSON.parse(JSON.stringify(sections))).toEqual(sections)
        }
    })

    it("catches the probe", () => {
        const probe = readFileSync("tests/fixtures/guard-probes/auth-foreign-section.tsx.txt", "utf8")
        expect(sectionsRead(probe).filter((k) => !allowed.has(k))).toEqual(["wallet", "dashboard"])
    })
})
