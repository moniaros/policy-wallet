/**
 * Stripe lifecycle sync (lib/services/billing/stripe-lifecycle.ts) — the v1
 * webhook previously handled ONLY checkout.session.completed: no dunning,
 * and Stripe-side cancellations (incl. the billing portal) never synced.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type Stripe from 'stripe'
import { publishPaymentFailed, publishSubscriptionChanged, publishSubscriptionExpired } from '@/lib/events/publishers'

const subFindUnique = vi.fn()
const emit = vi.fn()
vi.mock('@/lib/events/publishers', () => ({
    publishPaymentFailed: vi.fn(), publishSubscriptionExpired: vi.fn(), publishSubscriptionChanged: vi.fn(),
}))
vi.mock('@/lib/notifications/dispatch', () => ({ emit: (...args: unknown[]) => emit(...args) }))
const subUpdateMany = vi.fn()
const stripeSubRetrieve = vi.fn()
const persistStripeCustomerId = vi.fn()

vi.mock('@/lib/db', () => ({
    db: {
        subscription: {
            findUnique: (...a: unknown[]) => subFindUnique(...a),
            updateMany: (...a: unknown[]) => subUpdateMany(...a),
        },
    },
}))
vi.mock('@/lib/stripe', () => ({
    stripe: { subscriptions: { retrieve: (...a: unknown[]) => stripeSubRetrieve(...a) } },
}))
vi.mock('@/lib/billing', () => ({
    extractStripeCustomerId: (customer: unknown) =>
        typeof customer === 'string'
            ? customer || null
            : ((customer as { id?: string } | null)?.id ?? null),
    persistStripeCustomerId: (...a: unknown[]) => persistStripeCustomerId(...a),
}))

import {
    handleStripeLifecycleEvent,
    isStripeLifecycleEvent,
} from '@/lib/services/billing/stripe-lifecycle'

const nowSec = Math.floor(Date.now() / 1000)

function subscriptionEvent(type: string, overrides: Record<string, unknown> = {}): Stripe.Event {
    return {
        type,
        data: {
            object: {
                id: 'sub_1',
                customer: 'cus_1',
                status: 'active',
                cancel_at_period_end: false,
                current_period_start: nowSec,
                current_period_end: nowSec + 30 * 24 * 60 * 60,
                ...overrides,
            },
        },
    } as unknown as Stripe.Event
}

function invoiceEvent(type: string, subscription: unknown): Stripe.Event {
    return { type, data: { object: { id: 'in_1', subscription } } } as unknown as Stripe.Event
}

beforeEach(() => {
    vi.clearAllMocks()
    subFindUnique.mockResolvedValue({ id: 'local-1', userId: 'user-1', status: 'active', updatedAt: new Date(0) })
    stripeSubRetrieve.mockResolvedValue(subscriptionEvent('customer.subscription.updated').data.object)
    subUpdateMany.mockResolvedValue({ count: 1 })
})

describe('isStripeLifecycleEvent', () => {
    it('claims exactly the four lifecycle events', () => {
        expect(isStripeLifecycleEvent('customer.subscription.updated')).toBe(true)
        expect(isStripeLifecycleEvent('customer.subscription.deleted')).toBe(true)
        expect(isStripeLifecycleEvent('invoice.paid')).toBe(true)
        expect(isStripeLifecycleEvent('invoice.payment_failed')).toBe(true)
        expect(isStripeLifecycleEvent('checkout.session.completed')).toBe(false)
    })
})

describe('customer.subscription.updated', () => {
    it('syncs status, period, autoRenew and the customer id', async () => {
        stripeSubRetrieve.mockResolvedValueOnce(subscriptionEvent('customer.subscription.updated', {
            status: 'trialing', cancel_at_period_end: true,
        }).data.object)
        const handled = await handleStripeLifecycleEvent(subscriptionEvent('customer.subscription.updated'))

        expect(handled).toBe(true)
        const data = subUpdateMany.mock.calls[0][0].data
        expect(data.status).toBe('active') // trialing keeps access
        expect(data.autoRenew).toBe(false) // cancel scheduled at period end
        expect(data.currentPeriodEnd).toBeInstanceOf(Date)
        expect(persistStripeCustomerId).toHaveBeenCalledWith('user-1', 'cus_1')
    })

    it.each([
        { stop: 900, end: 900, renews: false },
        { stop: 1000, end: 1000, renews: false },
        { stop: 2000, end: 1000, renews: true },
        { stop: null, end: 1000, renews: true },
    ])('honours a scheduled cancellation at $stop against the next item boundary', async ({ stop, end, renews }) => {
        stripeSubRetrieve.mockResolvedValueOnce({
            status: 'active', cancel_at_period_end: false, cancel_at: stop === null ? null : nowSec + stop,
            items: { data: [{ current_period_start: nowSec, current_period_end: nowSec + 1000 }] },
        })
        await handleStripeLifecycleEvent(subscriptionEvent('customer.subscription.updated'))
        expect(subUpdateMany.mock.calls[0][0].data).toMatchObject({
            status: 'active', autoRenew: renews, currentPeriodEnd: new Date((nowSec + end) * 1000),
        })
    })

    it('maps canceled → expired and past_due → past_due', async () => {
        stripeSubRetrieve.mockResolvedValueOnce({ status: 'canceled' }).mockResolvedValueOnce({ status: 'past_due' })
        await handleStripeLifecycleEvent(
            subscriptionEvent('customer.subscription.updated', { status: 'canceled' })
        )
        expect(subUpdateMany.mock.calls[0][0].data.status).toBe('expired')

        await handleStripeLifecycleEvent(
            subscriptionEvent('customer.subscription.updated', { status: 'past_due' })
        )
        expect(subUpdateMany.mock.calls[1][0].data.status).toBe('past_due')
    })

    it('ignores subscriptions we do not know', async () => {
        subFindUnique.mockResolvedValue(null)
        const handled = await handleStripeLifecycleEvent(
            subscriptionEvent('customer.subscription.updated')
        )
        expect(handled).toBe(false)
        expect(stripeSubRetrieve).not.toHaveBeenCalled()
    })
})

describe('customer.subscription.deleted', () => {
    it('expires the local row and stops renewals', async () => {
        const handled = await handleStripeLifecycleEvent(
            subscriptionEvent('customer.subscription.deleted')
        )
        expect(handled).toBe(true)
        expect(subUpdateMany).toHaveBeenCalledWith({
            where: { stripeSubscriptionId: 'sub_1' },
            data: { status: 'expired', autoRenew: false, stripeStatus: 'canceled' },
        })
    })
})

describe('invoice.paid', () => {
    it('pulls the authoritative period from Stripe and syncs it', async () => {
        stripeSubRetrieve.mockResolvedValue({
            id: 'sub_1',
            customer: 'cus_1',
            status: 'active',
            cancel_at_period_end: false,
            current_period_start: nowSec,
            current_period_end: nowSec + 30 * 24 * 60 * 60,
        })

        const handled = await handleStripeLifecycleEvent(invoiceEvent('invoice.paid', 'sub_1'))

        expect(handled).toBe(true)
        expect(stripeSubRetrieve).toHaveBeenCalledWith('sub_1')
        expect(subUpdateMany.mock.calls[0][0].data.status).toBe('active')
    })

    it('retries a transient lookup failure without granting unverified access', async () => {
        stripeSubRetrieve.mockRejectedValueOnce(new Error('network'))
        await expect(handleStripeLifecycleEvent(invoiceEvent('invoice.paid', 'sub_1'))).rejects.toThrow('network')
        expect(subUpdateMany).not.toHaveBeenCalled()
    })

    it('ignores a delayed invoice after a terminal deletion', async () => {
        subFindUnique.mockResolvedValueOnce({ status: 'expired', stripeStatus: 'canceled' })
        expect(await handleStripeLifecycleEvent(invoiceEvent('invoice.paid', 'sub_1'))).toBe(false)
        expect(stripeSubRetrieve).not.toHaveBeenCalled()
        expect(subUpdateMany).not.toHaveBeenCalled()
    })

    it('does not request another product’s subscriptions on a shared account', async () => {
        subFindUnique.mockResolvedValueOnce(null)
        expect(await handleStripeLifecycleEvent(invoiceEvent('invoice.paid', 'sub_other'))).toBe(false)
        expect(stripeSubRetrieve).not.toHaveBeenCalled()
    })

    it('retries when a concurrent cancellation wins', async () => {
        subUpdateMany.mockResolvedValueOnce({ count: 0 })
        await expect(handleStripeLifecycleEvent(invoiceEvent('invoice.paid', 'sub_1'))).rejects.toThrow('changed')
        expect(subUpdateMany.mock.calls[0][0].where).toEqual({ id: 'local-1', updatedAt: new Date(0) })
        expect(persistStripeCustomerId).not.toHaveBeenCalled()
    })

    it('is a no-op for one-off (non-subscription) invoices', async () => {
        const handled = await handleStripeLifecycleEvent(invoiceEvent('invoice.paid', null))
        expect(handled).toBe(false)
    })
})

describe('billing notification delivery', () => {
    const saved = { eventId: 'business-event', correlationId: 'correlation', deduped: false }

    it('sends one expiry notice through the persisted event and none on a replay', async () => {
        vi.mocked(publishSubscriptionExpired).mockResolvedValueOnce(saved)
            .mockResolvedValueOnce({ ...saved, deduped: true })
        const event = subscriptionEvent('customer.subscription.deleted')
        await handleStripeLifecycleEvent(event)
        await handleStripeLifecycleEvent(event)
        expect(publishSubscriptionExpired).toHaveBeenCalledWith(
            expect.objectContaining({ subscriptionId: 'local-1', stripeEventId: event.id }))
        expect(emit).not.toHaveBeenCalled()
    })

    it('uses the direct expiry message when persistence fails', async () => {
        vi.mocked(publishSubscriptionExpired).mockResolvedValueOnce({ ...saved, eventId: null })
        await handleStripeLifecycleEvent(subscriptionEvent('customer.subscription.deleted'))
        expect(emit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            event: 'subscription_expired', relatedObjectId: 'local-1',
        }))
    })

    it('avoids a second notice for a recorded failed payment or a plan change', async () => {
        vi.mocked(publishPaymentFailed).mockResolvedValueOnce(saved)
        stripeSubRetrieve.mockResolvedValueOnce({ status: 'past_due' })
        await handleStripeLifecycleEvent(invoiceEvent('invoice.payment_failed', 'sub_1'))
        vi.mocked(publishSubscriptionChanged).mockResolvedValueOnce(saved)
        subFindUnique.mockResolvedValueOnce({ id: 'local-1', userId: 'user-1', status: 'active', stripePriceId: 'old' })
        stripeSubRetrieve.mockResolvedValueOnce({ status: 'active', items: { data: [{ price: { id: 'new' } }] } })
        await handleStripeLifecycleEvent(subscriptionEvent('customer.subscription.updated'))
        expect(publishPaymentFailed).toHaveBeenCalledTimes(1)
        expect(publishSubscriptionChanged).toHaveBeenCalledTimes(1)
        expect(emit).not.toHaveBeenCalled()
    })
})

describe('invoice.payment_failed', () => {
    it('pauses access and notifies the customer for a current failure', async () => {
        stripeSubRetrieve.mockResolvedValueOnce({ status: 'past_due', customer: 'cus_1' })
        expect(await handleStripeLifecycleEvent(invoiceEvent('invoice.payment_failed', 'sub_1'))).toBe(true)
        expect(subUpdateMany.mock.calls[0][0].data.status).toBe('past_due')
        expect(emit).toHaveBeenCalledWith(expect.objectContaining({ event: 'payment_failed' }))
    })

    it('does not lock out a customer who has already recovered', async () => {
        await handleStripeLifecycleEvent(invoiceEvent('invoice.payment_failed', 'sub_1'))
        expect(subUpdateMany.mock.calls[0][0].data.status).toBe('active')
        expect(emit).not.toHaveBeenCalled()
    })
})

describe('current Stripe invoice format', () => {
    it.each(['invoice.paid', 'invoice.payment_failed'])('handles nested references on %s', async type => {
        for (const subscription of ['sub_1', { id: 'sub_1' }]) {
            const parent = { type: 'subscription_details', subscription_details: { subscription } }
            const event = { type, data: { object: { parent } } } as unknown as Stripe.Event
            expect(await handleStripeLifecycleEvent(event)).toBe(true)
            expect(stripeSubRetrieve).toHaveBeenCalledWith('sub_1')
        }
    })

    it('ignores an unrelated invoice parent', async () => {
        const parent = { type: 'quote_details', subscription_details: { subscription: 'sub_1' } }
        const event = { type: 'invoice.paid', data: { object: { parent } } } as unknown as Stripe.Event
        expect(await handleStripeLifecycleEvent(event)).toBe(false)
        expect(subFindUnique).not.toHaveBeenCalled()
    })
})

describe('unhandled events', () => {
    it('returns false without touching the DB', async () => {
        const handled = await handleStripeLifecycleEvent(
            subscriptionEvent('customer.subscription.created')
        )
        expect(handled).toBe(false)
        expect(stripeSubRetrieve).not.toHaveBeenCalled()
        expect(subUpdateMany).not.toHaveBeenCalled()
    })
})

describe('renewal stopped at Stripe', () => {
    const stopped = { ...subscriptionEvent('customer.subscription.updated', { cancel_at_period_end: true }), created: nowSec } as Stripe.Event
    const local = (autoRenew: boolean) => ({ id: 'local-1', userId: 'user-1', status: 'active', autoRenew, plan: { displayName: 'Plus' }, updatedAt: new Date(0) })
    beforeEach(() => stripeSubRetrieve.mockResolvedValue(stopped.data.object))

    it('writes to the customer once, when the switch actually turns', async () => {
        subFindUnique.mockResolvedValue(local(true))
        await handleStripeLifecycleEvent(stopped)
        expect(emit).toHaveBeenCalledTimes(1)
        expect(emit.mock.calls[0][0]).toMatchObject({ event: 'renewal_stopped', userId: 'user-1', dedupeKey: `renewal_stopped:sub_1:${nowSec * 1000}` })
    })

    it('stays silent when the app already recorded and announced it', async () => {
        subFindUnique.mockResolvedValue(local(false))
        await handleStripeLifecycleEvent(stopped)
        expect(emit).not.toHaveBeenCalled()
    })
})
