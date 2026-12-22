import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import { globSync } from "../helpers/glob"

/**
 * A table wider than its box scrolls with a finger or a mouse. From a keyboard
 * it scrolls only if the box itself can take focus, and a focusable box needs a
 * role and a name to be announced (axe: scrollable-region-focusable; found on
 * seven admin pages, 2026-12-22).
 *
 * Universe: every horizontal scroll box around a <table> in the admin console,
 * enumerated from the filesystem. The label and tab stop sit on the box.
 *
 * Probe: tests/fixtures/guard-probes/admin-table-not-focusable.tsx.txt.
 */
function unreachableScrollBoxes(source: string): string[] {
    return [...source.matchAll(/<div\b(?:[^>{]|\{[^}]*\}|\{`(?:[^`]|\$\{[^}]*\})*`\})*?overflow-x-auto(?:[^>{]|\{[^}]*\})*>/g)]
        .filter((m) => /<table\b/.test(source.slice(m.index! + m[0].length, m.index! + m[0].length + 700).split(/<\/section>|overflow-x-auto/)[0]))
        .map((m) => m[0])
        .filter((tag) => !(/tabIndex=\{0\}/.test(tag) && /role="region"/.test(tag) && /aria-label=/.test(tag)))
}

describe("admin tables can be scrolled from the keyboard", () => {
    const files = globSync("{app,components}/**/*.tsx").filter((f) => /^(app\/\(protected\)|components)\/admin\//.test(f))

    it("enumerates the console's tables", () => {
        expect(files.length).toBeGreaterThan(30)
        expect(files.filter((f) => /overflow-x-auto/.test(readFileSync(f, "utf8"))).length).toBeGreaterThan(12)
    })

    it("every horizontal scroll box around a table is a named, focusable region", () => {
        const offenders = files.flatMap((f) => unreachableScrollBoxes(readFileSync(f, "utf8")).map((tag) => `${f}: ${tag.slice(0, 90)}`))
        expect(offenders, 'add role="region", an aria-label and tabIndex={0} to the box').toEqual([])
    })

    it("probe: the bare box is flagged and the named one is not", () => {
        const probe = readFileSync("tests/fixtures/guard-probes/admin-table-not-focusable.tsx.txt", "utf8")
        expect(unreachableScrollBoxes(probe)).toEqual(['<div className="p-4 overflow-x-auto">'])
    })
})
