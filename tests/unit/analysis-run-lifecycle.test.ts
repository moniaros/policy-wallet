/**
 * Which analysis runs may execute, and which are lost.
 *
 * Two ends of the same column. A run that ENDED must never execute again: the
 * queue redelivers for hours, and a delivery that found a `failed` run — no
 * lease, so "nobody holds it" — ran the whole AI pipeline a second time on the
 * customer's quota and replaced the findings of the retry made since. A run
 * that never STARTED must not wait for ever: it has no lease to expire, so the
 * reaper did not see it and the wallet said «αναλύεται» with no way out.
 *
 * The database double evaluates the `where` it is given against real rows, so
 * these assert which rows a query touches, not how the query is written.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"
import { readFileSync } from "node:fs"

type Row = Record<string, any>
const store = vi.hoisted(() => ({ runs: [] as Record<string, any>[], policy: {} as Record<string, any>, policyUpdates: [] as any[] }))

function matches(where: Row, row: Row): boolean {
    return Object.entries(where).every(([key, want]) => {
        if (key === "OR") return (want as Row[]).some((arm) => matches(arm, row))
        const have = row[key] ?? null
        if (want === null || typeof want !== "object" || want instanceof Date) return have === want
        if ("in" in want) return want.in.includes(have)
        if ("not" in want) return have !== want.not
        // SQL: a comparison with NULL is never true.
        if ("lt" in want) return have !== null && have < want.lt
        if ("gt" in want) return have !== null && have > want.gt
        throw new Error(`matcher does not know ${key}: ${JSON.stringify(want)}`)
    })
}

vi.mock("@/lib/db", () => {
    const policyAnalysisRun = {
        findUnique: vi.fn(async ({ where }: any) => {
            const run = store.runs.find((r) => r.id === where.id)
            return run ? { ...run, policy: store.policy } : null
        }),
        findFirst: vi.fn(async ({ where }: any) => store.runs.find((r) => matches(where, r)) ?? null),
        findMany: vi.fn(async ({ where }: any) => store.runs.filter((r) => matches(where, r)).map((r) => ({ ...r }))),
        updateMany: vi.fn(async ({ where, data }: any) => {
            const hit = store.runs.filter((r) => matches(where, r))
            for (const r of hit) Object.assign(r, data)
            return { count: hit.length }
        }),
    }
    const policy = {
        findUnique: vi.fn(async () => store.policy),
        update: vi.fn(async (args: any) => { store.policyUpdates.push(args); return {} }),
    }
    const policyDocument = { updateMany: vi.fn(async () => ({ count: 0 })) }
    const db = { policyAnalysisRun, policy, policyDocument, $transaction: async (fn: any) => fn(db) }
    return { db }
})
vi.mock("@/lib/env", () => ({ env: { GEMINI_MODEL_CLARITY_ANALYSIS: "test", GEMINI_MODEL_FALLBACK: "test" } }))
vi.mock("@/lib/logger", () => ({ logger: vi.fn() }))
vi.mock("@/lib/services/ai", () => ({ getAIService: vi.fn(() => ({ isAvailable: () => false })) }))
vi.mock("@/lib/services/policy-discard", () => ({ discardFailedPolicy: vi.fn(async () => ({ discarded: false })) }))

import { db } from "@/lib/db"
import { discardFailedPolicy } from "@/lib/services/policy-discard"
import {
    NEVER_STARTED_QUEUED_GRACE_MS,
    NEVER_STARTED_RUN_GRACE_MS,
    OrchestrationError,
    PolicyAnalysisOrchestratorService,
} from "@/lib/services/analysis/policy-analysis-orchestrator.service"

const ago = (ms: number) => new Date(Date.now() - ms)
const MIN = 60_000

function run(id: string, over: Row = {}): Row {
    return {
        id, policyId: "p1", userId: "u1", provider: "gemini", status: "queued", runAttempt: 1,
        executionLeaseId: null, executionLeaseExpiresAt: null, createdAt: ago(MIN), ...over,
    }
}

const service = new PolicyAnalysisOrchestratorService()
let pipeline: ReturnType<typeof vi.fn>

beforeEach(() => {
    vi.clearAllMocks()
    store.runs = []
    store.policyUpdates = []
    store.policy = { status: "analyzing", acordData: {}, owner: { aiProcessingConsentVersion: "v" } }
    pipeline = vi.fn(async (id: string) => {
        store.runs.find((r) => r.id === id)!.status = "completed"
        return { status: "completed" }
    })
    ;(service as any).executePipelineAttempt = pipeline
})

describe("a run executes once, while it is queued or running", () => {
    it.each(["queued", "running"])("a %s run nobody holds is executed", async (status) => {
        store.runs = [run("r1", { status })]
        await service.executeRun("r1", "el", { throwOnLeaseHeld: true })
        expect(pipeline).toHaveBeenCalledTimes(1)
    })

    it.each(["failed", "blocked", "completed", "completed_with_warnings"])(
        "a late delivery of a %s run does nothing",
        async (status) => {
            store.runs = [run("r1", { status })]
            const result = await service.executeRun("r1", "el", { throwOnLeaseHeld: true })
            expect(result?.status).toBe(status)
            expect(pipeline).not.toHaveBeenCalled()
            expect(store.runs[0].executionLeaseId).toBeNull()
        }
    )

    it("a run that ends between the read and the claim is not executed, and the queue is not asked to retry", async () => {
        store.runs = [run("r1")]
        vi.mocked(db.policy.findUnique).mockImplementationOnce((async () => {
            store.runs[0].status = "failed" // the reaper, in between
            return store.policy
        }) as any)
        const result = await service.executeRun("r1", "el", { throwOnLeaseHeld: true })
        expect(result?.status).toBe("failed")
        expect(pipeline).not.toHaveBeenCalled()
    })

    it("a live executor's lease still sends the delivery back to the queue", async () => {
        store.runs = [run("r1", { status: "running", executionLeaseId: "other", executionLeaseExpiresAt: new Date(Date.now() + MIN) })]
        await expect(service.executeRun("r1", "el", { throwOnLeaseHeld: true })).rejects.toBeInstanceOf(OrchestrationError)
        expect(pipeline).not.toHaveBeenCalled()
    })

    it("persisting starts by re-claiming the lease inside the transaction, before the policy is written", () => {
        const source = readFileSync("lib/services/analysis/policy-analysis-orchestrator.service.ts", "utf8")
        const body = source.slice(source.indexOf("private async persistAnalysisArtifacts("), source.indexOf("private async failRun("))
        const tx = body.slice(body.indexOf("$transaction("))
        const claim = tx.indexOf('where: { id: runId, executionLeaseId: leaseId, status: "running" }')
        expect(claim).toBeGreaterThan(0)
        expect(claim).toBeLessThan(tx.indexOf("tx.policy.update("))
    })
})

describe("an outdated run's failure stays on the run", () => {
    const error = new OrchestrationError("late", { code: "PIPELINE_ERROR" })

    it("does not mark the policy failed when a newer run exists", async () => {
        store.runs = [run("old", { status: "running", createdAt: ago(60 * MIN) }), run("new", { status: "completed" })]
        await (service as any).failRun("old", "failed", error)
        expect(store.runs[0].status).toBe("failed")
        expect(store.policyUpdates).toEqual([])
    })

    it("does when it is the newest", async () => {
        store.runs = [run("old", { status: "completed", createdAt: ago(60 * MIN) }), run("new", { status: "running" })]
        await (service as any).failRun("new", "failed", error)
        expect(store.policyUpdates).toHaveLength(1)
    })
})

describe("the reaper finds a run that never started", () => {
    it("fails a queued run nobody picked up, frees the policy, and leaves a fresh or held one alone", async () => {
        store.runs = [
            run("lost", { createdAt: ago(NEVER_STARTED_RUN_GRACE_MS + MIN) }),
            run("died-before-running", { createdAt: ago(40 * MIN), executionLeaseId: "x", executionLeaseExpiresAt: ago(20 * MIN) }),
            run("fresh", { createdAt: ago(NEVER_STARTED_RUN_GRACE_MS - MIN) }),
            run("starting", { createdAt: ago(40 * MIN), executionLeaseId: "x", executionLeaseExpiresAt: new Date(Date.now() + MIN) }),
            run("finished", { status: "completed", createdAt: ago(40 * MIN) }),
        ]
        const summary = await service.reapStaleRuns()
        expect(summary.reaped).toBe(2)
        expect(Object.fromEntries(store.runs.map((r) => [r.id, r.status]))).toEqual({
            lost: "failed", "died-before-running": "failed", fresh: "queued", starting: "queued", finished: "completed",
        })
        expect(store.policyUpdates[0].data.status).toBe("action_needed")
        expect(store.policyUpdates[0].data.acordData.processingError.retryable).toBe(true)
        // Never opened, so never thrown away: the upload stays for the retry.
        expect(discardFailedPolicy).not.toHaveBeenCalled()
    })

    it("keeps an unopened upload when the queue itself reports the run lost", async () => {
        // The queue's failure callback names its runs; that used to delete the upload.
        store.runs = [run("named", { createdAt: ago(NEVER_STARTED_QUEUED_GRACE_MS + MIN) })]
        await service.reapStaleRuns({ runIds: ["named"] })
        expect(store.runs[0].status).toBe("failed")
        expect(discardFailedPolicy).not.toHaveBeenCalled()
    })

    it("waits a day when a queue may still hold the run", async () => {
        vi.stubEnv("QSTASH_TOKEN", "test")
        vi.stubEnv("QSTASH_CALLBACK_BASE_URL", "https://example.test")
        store.runs = [
            run("waiting", { createdAt: ago(NEVER_STARTED_QUEUED_GRACE_MS - MIN) }),
            run("lost", { createdAt: ago(NEVER_STARTED_QUEUED_GRACE_MS + MIN) }),
        ]
        await service.reapStaleRuns()
        vi.unstubAllEnvs()
        expect(store.runs.map((r) => r.status)).toEqual(["queued", "failed"])
    })

    it("fails a running run that was let go and never picked up again", async () => {
        store.runs = [
            run("let-go", { status: "running", leaseHeartbeatAt: ago(NEVER_STARTED_RUN_GRACE_MS + MIN) }),
            run("just-let-go", { status: "running", leaseHeartbeatAt: ago(MIN) }),
        ]
        await service.reapStaleRuns()
        expect(store.runs.map((r) => r.status)).toEqual(["failed", "running"])
    })

    it("still fails a running run whose lease expired, and only that", async () => {
        store.runs = [
            run("dead", { status: "running", executionLeaseId: "x", executionLeaseExpiresAt: ago(20 * MIN) }),
            run("alive", { status: "running", executionLeaseId: "x", executionLeaseExpiresAt: ago(MIN) }),
        ]
        await service.reapStaleRuns()
        expect(store.runs.map((r) => r.status)).toEqual(["failed", "running"])
    })

    it("stays inside the policies it was given", async () => {
        store.runs = [run("mine", { createdAt: ago(60 * MIN) }), run("theirs", { policyId: "p2", createdAt: ago(60 * MIN) })]
        await service.reapStaleRuns({ policyIds: ["p1"] })
        expect(store.runs.map((r) => r.status)).toEqual(["failed", "queued"])
    })
})
