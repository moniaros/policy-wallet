import { describe, expect, it } from "vitest"
import { readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"

/**
 * A server action never EXECUTES an analysis run inside its own request
 * (journeys audit 2026-11-25, B13).
 *
 * `triggerOnboardingAnalysis` ran `createAndExecuteRun` inline: the whole AI
 * pipeline inside a server action on a route with no explicit time budget. A
 * platform cut left the run `running` with a dead executor, the client turned
 * the cut into «queued», and nothing but /wallet and a daily cron reaped it.
 * `runPolicyAnalysis` already had the right shape: create the run (every gate
 * is the orchestrator's), hand it to the durable queue, and only without one
 * defer execution to `after()` — after the response, so the action returns.
 *
 * THE UNIVERSE: every .ts/.tsx file under app/, lib/ and components/ whose
 * first statement is the "use server" directive — each export is a public
 * endpoint — enumerated from the filesystem. Comments and string literals are
 * stripped before matching, so prose naming a method neither trips nor
 * satisfies the scan.
 *
 * THE RULE, in code:
 *   • `.createAndExecuteRun(` and `.retryMissing(` (create AND execute in one
 *     call) never appear in a "use server" file;
 *   • `.executeRun(` appears only inside an `after(…)` callback.
 *
 * NOT IN SCOPE, stated so silence is not read as coverage: lib services that
 * execute runs (PolicyService.runBackgroundAnalysis) are not server actions;
 * their callers wrap them in `after()`, and API routes have their own
 * `maxDuration` in vercel.json.
 *
 * PROBE: tests/fixtures/guard-probes/server-action-inline-analysis.ts.txt is
 * the old onboarding shape; the detector must flag it.
 */

const ROOT = process.cwd()

function walk(dir: string, out: string[] = []): string[] {
    for (const entry of readdirSync(dir)) {
        if (entry === "node_modules" || entry === ".next") continue
        const full = path.join(dir, entry)
        if (statSync(full).isDirectory()) walk(full, out)
        else if (/\.(ts|tsx)$/.test(entry)) out.push(full)
    }
    return out
}

/** Comments and string contents removed; template interpolations kept (they are code). */
function codeOnly(source: string): string {
    let out = ""
    let i = 0
    const n = source.length
    while (i < n) {
        const c = source[i]
        const next = source[i + 1]
        if (c === "/" && next === "/") {
            while (i < n && source[i] !== "\n") i++
            continue
        }
        if (c === "/" && next === "*") {
            i += 2
            while (i < n && !(source[i] === "*" && source[i + 1] === "/")) i++
            i += 2
            continue
        }
        if (c === '"' || c === "'" || c === "`") {
            const quote = c
            i++
            while (i < n) {
                if (source[i] === "\\") {
                    i += 2
                    continue
                }
                if (quote === "`" && source[i] === "$" && source[i + 1] === "{") {
                    let depth = 1
                    i += 2
                    const start = i
                    while (i < n && depth > 0) {
                        if (source[i] === "{") depth++
                        else if (source[i] === "}") depth--
                        if (depth > 0) i++
                    }
                    out += source.slice(start, i)
                    i++
                    continue
                }
                if (source[i] === quote) {
                    i++
                    break
                }
                i++
            }
            out += '""'
            continue
        }
        out += c
        i++
    }
    return out
}

function isServerActionFile(source: string): boolean {
    return /^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*\s*["']use server["']/.test(source)
}

/** [start, end) spans of every `after( … )` call. */
function afterSpans(code: string): Array<[number, number]> {
    const spans: Array<[number, number]> = []
    const re = /\bafter\s*\(/g
    let m: RegExpExecArray | null
    while ((m = re.exec(code))) {
        const open = re.lastIndex - 1
        let depth = 0
        for (let i = open; i < code.length; i++) {
            if (code[i] === "(") depth++
            else if (code[i] === ")") {
                depth--
                if (depth === 0) {
                    spans.push([open, i + 1])
                    break
                }
            }
        }
    }
    return spans
}

/** Every inline execution in one server-action source, as `line: call`. */
export function inlineExecutions(source: string): string[] {
    const code = codeOnly(source)
    const lineOf = (at: number) => code.slice(0, at).split("\n").length
    const found: string[] = []
    for (const m of code.matchAll(/\.\s*(createAndExecuteRun|retryMissing)\s*\(/g)) {
        found.push(`${lineOf(m.index!)}: ${m[1]}`)
    }
    const deferred = afterSpans(code)
    for (const m of code.matchAll(/\.\s*executeRun\s*\(/g)) {
        const at = m.index!
        if (!deferred.some(([start, end]) => at > start && at < end)) found.push(`${lineOf(at)}: executeRun`)
    }
    return found
}

const serverActionFiles = ["app", "lib", "components"]
    .flatMap((root) => walk(path.join(ROOT, root)))
    .map((file) => path.relative(ROOT, file).split(path.sep).join("/"))
    .filter((file) => isServerActionFile(readFileSync(path.join(ROOT, file), "utf8")))

describe("no server action executes an analysis run in its own request", () => {
    it("finds the server-action surface (the walker is not vacuous)", () => {
        expect(serverActionFiles.length).toBeGreaterThan(20)
        expect(serverActionFiles).toContain("app/onboarding/actions.ts")
        expect(serverActionFiles).toContain("app/(protected)/wallet/actions.ts")
    })

    it("every run is enqueued or deferred to after(), never executed inline", () => {
        const offenders = serverActionFiles.flatMap((file) =>
            inlineExecutions(readFileSync(path.join(ROOT, file), "utf8")).map((hit) => `${file}:${hit}`)
        )
        expect(
            offenders,
            "A server action runs an analysis inside its own request. Create the run, hand it to " +
                "enqueueAnalysisRun, and only when that returns false call executeRun inside after() — " +
                `the runPolicyAnalysis shape:\n  ${offenders.join("\n  ")}`
        ).toEqual([])
    })

    it("the deferred executeRun in runPolicyAnalysis is seen and accepted (the after() scan is live)", () => {
        const wallet = codeOnly(readFileSync(path.join(ROOT, "app/(protected)/wallet/actions.ts"), "utf8"))
        expect(/\.\s*executeRun\s*\(/.test(wallet)).toBe(true)
        expect(afterSpans(wallet).length).toBeGreaterThan(0)
    })
})

describe("the detector (probe)", () => {
    const probe = readFileSync(
        path.join(ROOT, "tests/fixtures/guard-probes/server-action-inline-analysis.ts.txt"),
        "utf8"
    )

    it("the probe is a server action and its inline run is flagged", () => {
        expect(isServerActionFile(probe)).toBe(true)
        expect(inlineExecutions(probe)).toEqual([expect.stringMatching(/createAndExecuteRun$/), expect.stringMatching(/executeRun$/)])
    })

    it("the compliant shape — enqueue, else executeRun inside after() — is not flagged", () => {
        const compliant = `"use server"
export async function start(policyId: string) {
    const run = await orchestrator.createRun(policyId, userId)
    const queued = await enqueueAnalysisRun(run.id, language)
    if (!queued) {
        after(async () => {
            try { await orchestrator.executeRun(run.id, language) } catch {}
        })
    }
}`
        expect(inlineExecutions(compliant)).toEqual([])
    })

    it("reads code, not prose: a comment or a string naming the call is not an execution", () => {
        const prose = `"use server"
// it used to call orchestrator.createAndExecuteRun(policyId) here
const note = "orchestrator.executeRun(run.id) is deferred"`
        expect(inlineExecutions(prose)).toEqual([])
    })
})
