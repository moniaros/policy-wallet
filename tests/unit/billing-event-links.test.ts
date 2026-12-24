/**
 * A billing message sent through the event log opens the subscription page.
 * The direct fallback always did; the log is the path customers actually get.
 */
import { expect, it, vi } from "vitest"

const orchestrate = vi.hoisted(() => vi.fn().mockResolvedValue([{ recipient: "u1", kind: "owner", result: { delivered: ["email"], deferred: [], deduped: false } }]))
vi.mock("@/lib/notifications/orchestrator", () => ({ orchestrate }))
vi.mock("@/lib/db", () => ({ db: {} }))

import { decide, toContext } from "@/lib/events/decision-engine"
import { execute } from "@/lib/events/executor"

it.each([
    ["payment.failed", "payment_failed"],
    ["subscription.expired", "subscription_expired"],
    ["subscription.changed", "subscription_upgraded"],
])("%s carries the subscription to the notification", async (name, event) => {
    orchestrate.mockClear()
    const ctx = toContext({
        id: "evt-1", name, version: 1, occurredAt: new Date(), aggregateType: "subscription", aggregateId: "s1",
        subjectUserId: "u1", actorType: "system", actorId: null, correlationId: "c1",
        payload: { subscriptionId: "s1", stripeEventId: "evt_1" },
    } as never)!
    const action = decide(ctx).actions.find((a) => a.params?.notificationEvent === event)!
    expect((await execute(ctx, action)).status).toBe("done")
    expect(orchestrate).toHaveBeenCalledWith(expect.objectContaining({
        event, relatedObjectType: "subscription", relatedObjectId: "s1",
    }))
})
