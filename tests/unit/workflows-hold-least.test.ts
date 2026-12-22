import { existsSync, readdirSync, readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

/**
 * The GitHub workflows hold the production deploy token, the database address
 * and three provider keys. Found by the security scan of 2026-12-22: the deploy
 * ran whichever Vercel CLI had been published last (one was eleven hours old),
 * it accepted any CI run whose branch was NAMED NEW-UI, a pull request's
 * included, and the eval pasted its inputs into a shell script.
 */
const DIR = ".github/workflows"

/** The text of every `run:` step, with the block's own lines. */
function scripts(source: string): string[] {
    const lines = source.split("\n")
    const found: string[] = []
    lines.forEach((line, i) => {
        const run = /^(\s*(?:- )?)run:\s*(.*)$/.exec(line)
        if (!run) return
        if (!/^[|>]/.test(run[2])) return void found.push(run[2])
        const body: string[] = []
        for (const next of lines.slice(i + 1)) {
            if (next.trim() && next.search(/\S/) <= run[1].length) break
            body.push(next)
        }
        found.push(body.filter((l) => !l.trim().startsWith("#")).join("\n"))
    })
    return found
}

function problems(source: string): string[] {
    const out: string[] = []
    if (!/^permissions:/m.test(source)) out.push("no top-level permissions")
    if (/^\s+workflow_run:/m.test(source)) {
        if (!source.includes("github.event.workflow_run.event == 'push'")) out.push("workflow_run accepts a run that no push started")
        if (!source.includes("github.event.workflow_run.head_repository.full_name == github.repository")) out.push("workflow_run accepts another repository")
    }
    for (const script of scripts(source)) {
        if (script.includes("${{")) out.push("an expression is pasted into a script; pass it through env")
        // In CI npx downloads whatever the lockfile did not install, asked or not.
        for (const [, name] of script.matchAll(/\bnpx\s+(?:-\S+\s+)*(\S+)/g)) {
            if (!/@\d+\.\d+\.\d+$/.test(name) && !existsSync(`node_modules/.bin/${name}`)) out.push(`downloads ${name} without an exact version`)
        }
    }
    return out
}

describe("GitHub workflows", () => {
    const files = readdirSync(DIR).filter((f) => /\.ya?ml$/.test(f))

    it("reads every workflow, and finds the scripts in them", () => {
        expect(files).toContain("deploy.yml")
        for (const f of files) expect(scripts(readFileSync(`${DIR}/${f}`, "utf8")).length, f).toBeGreaterThan(0)
    })

    it.each(files)("%s holds the least it can", (file) => {
        expect(problems(readFileSync(`${DIR}/${file}`, "utf8"))).toEqual([])
    })

    it("catches each mistake in the probe", () => {
        expect(problems(readFileSync("tests/fixtures/guard-probes/workflow-unsafe.yml.txt", "utf8"))).toEqual([
            "no top-level permissions",
            "workflow_run accepts a run that no push started",
            "workflow_run accepts another repository",
            "an expression is pasted into a script; pass it through env",
            "downloads vercel@latest without an exact version",
            "downloads vercel without an exact version",
            "downloads vercel without an exact version",
        ])
    })
})
