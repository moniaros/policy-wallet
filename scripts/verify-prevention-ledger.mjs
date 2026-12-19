// Run from the repository root. Rendering never changes acceptance decisions.
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync, existsSync } from "node:fs"
import assert from "node:assert/strict"

const json = "docs/product-completion-ledger.json"
const markdown = "PRODUCT_COMPLETION_LEDGER.md"
const data = JSON.parse(readFileSync(json, "utf8"))
const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z", "--",
    "app", "components", "contexts", "hooks", "lib", "prisma", "public", "tests", "types",
    "next.config.ts", "proxy.ts", "package.json", "package-lock.json", "playwright.config.ts",
    "tsconfig.json", "vercel.json", "vitest.config.ts", ".nvmrc",
], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }).split("\0").filter(Boolean)
const digest = createHash("sha256")
for (const path of [...new Set([...files, data.source])].sort()) {
    digest.update(path + "\0").update(createHash("sha256").update(readFileSync(path)).digest())
}
const revision = "tree-" + digest.digest("hex").slice(0, 20)
if (process.argv.includes("--revision")) {
    console.log(revision)
    process.exit(0)
}

const statuses = new Set(["UNASSESSED", "MISSING", "INCOMPLETE", "BROKEN", "IMPLEMENTED_UNVERIFIED", "VERIFIED", "EXTERNALLY_BLOCKED"])
const ids = new Set()
const fields = ["id", "objective", "outcome", "priority", "implementation", "routesAndComponents", "status",
    "deficiency", "acceptance", "changes", "automated", "browser", "visual", "dependencies", "lastVerified"]
const covered = new Set()
const stale = []
for (const r of data.requirements) {
    assert(r.id && !ids.has(r.id), "Duplicate " + r.id)
    ids.add(r.id)
    for (const key of fields) assert(Object.hasOwn(r, key), r.id + " missing " + key)
    assert(statuses.has(r.status), r.id)
    for (let n = r.lines[0]; n <= r.lines[1]; n++) covered.add(n)
    if (r.status !== "VERIFIED") continue
    for (const key of ["automated", "browser", "visual", "changes", "acceptance", "implementation"])
        assert(r[key].length, r.id + " missing proof in " + key)
    for (const path of r.visual) assert(existsSync(path), "Missing evidence " + path)
    if (r.lastVerified !== revision) stale.push(r)
}
const source = readFileSync(data.source, "utf8").split("\n")
source.forEach((s, i) => {
    if (/^(- |\d+\. )/.test(s)) assert(covered.has(i + 1), "Missing objective line " + (i + 1))
})
if (stale.length && process.argv.includes("--reopen")) {
    for (const row of stale) {
        row.status = "IMPLEMENTED_UNVERIFIED"
        row.dependencies = ["Repeat checks for " + revision]
    }
    data.summary = "Source changed. Resume with P0. The evidence below describes the previous revision."
    writeFileSync(json, JSON.stringify(data, null, 2) + "\n")
} else assert(!stale.length, "Source changed. Run with --reopen and repeat affected checks.")
const cell = value => String(value).replaceAll("|", " / ").replaceAll("\n", " ")
const output = [
    "# PolicyWallet implementation ledger", "", data.summary, "",
    "Use this [objective](docs/audits/prevention-objective.md), the [verification record](docs/audits/prevention-assistant.md) and the [machine-readable ledger](" + json + "). The previous [nine-module release](PRODUCT_ACCEPTANCE_REPORT.md) is historical. Its ledger is available via `git show 3b055a60:PRODUCT_COMPLETION_LEDGER.md`.", "",
    "At continuation run `node scripts/verify-prevention-ledger.mjs`. Reopen stale evidence with `--reopen`. Review the highest priority unfinished item first. Edit the JSON and run with `--render` after verification. A pass here checks traceability, never UX or release readiness.", "",
    "| ID | Priority | Status | Objective | Acceptance |", "|---|---|---|---|---|",
]
const rows = [...data.requirements].sort((a,b) => a.priority.localeCompare(b.priority))
for (const r of rows) output.push("| " + [r.id, r.priority, r.status, r.objective, r.acceptance].map(cell).join(" | ") + " |")
output.push("", "## Evidence by requirement", "")
for (const r of rows) {
    output.push("<details>", "<summary>" + r.id + " · lines " + r.lines.join("–") + "</summary>", "")
    for (const [label, key] of Object.entries({ Outcome: "outcome", Implementation: "implementation",
        Surfaces: "routesAndComponents", Deficiency: "deficiency", Changes: "changes", Automation: "automated",
        Browser: "browser", Visual: "visual", Dependencies: "dependencies", Revision: "lastVerified" })) {
        const value = key === "visual" ? r.visual.map(p => "[" + p.split("/").pop() + "](" + p + ")") : r[key]
        output.push("- **" + label + "**  " + (Array.isArray(value) ? value.join(" · ") || "None for local acceptance" : value || "Pending"))
    }
    output.push("", "</details>", "")
}
const text = output.join("\n")
if (process.argv.includes("--render") || process.argv.includes("--reopen")) writeFileSync(markdown, text)
else assert(readFileSync(markdown, "utf8") === text, "Run with --render after updating the JSON")
console.log(revision, ids.size, "requirements", rows.filter(r => r.status === "VERIFIED").length, "verified")
