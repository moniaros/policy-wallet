import { withApiGuard } from "@/lib/api-guard"
import { createApiResponse, createApiError } from "@/lib/api-utils"
import { processWebhookEventOnce } from "@/lib/services/billing/webhook-idempotency"
import { intelligenceStripe, processIntelligenceEvent } from "@/lib/intelligence/billing"

// PUBLIC_ENDPOINT_AUTH_STRATEGY: stripe_signature_verification + secret_key_validation
const supported = new Set([
    "checkout.session.completed",
    "checkout.session.async_payment_succeeded",
    "checkout.session.async_payment_failed",
    "invoice.paid",
    "invoice.payment_failed",
    "invoice.payment_action_required",
    "invoice.voided",
    "customer.subscription.created",
    "customer.subscription.updated",
    "customer.subscription.deleted",
    "customer.subscription.paused",
    "customer.subscription.resumed",
    "charge.refunded",
    "charge.dispute.created",
    "charge.dispute.closed",
])

export const POST = withApiGuard(
    {
        auth: {
            mode: "webhook",
            verify: ({ req }) =>
                req.headers.get("Stripe-Signature") ? null : createApiError("BAD_REQUEST", "Missing signature", 400),
        },
        rateLimit: { limit: 180, windowMs: 60000, key: ({ ip }) => "webhook:intelligence:" + ip },
    },
    async ({ req }) => {
        const config = intelligenceStripe()
        if (!config) return createApiError("SERVICE_UNAVAILABLE", "Billing unavailable", 503)
        const raw = await req.text()
        let event
        try {
            event = config.stripe.webhooks.constructEvent(raw, req.headers.get("Stripe-Signature")!, config.webhook)
        } catch {
            return createApiError("BAD_REQUEST", "Invalid signature", 400)
        }
        if (event.livemode !== config.live) return createApiError("BAD_REQUEST", "Wrong mode", 400)
        if (!supported.has(event.type)) return createApiResponse({ received: true })
        try {
            await processWebhookEventOnce(
                {
                    provider: "stripe-intelligence",
                    eventId: event.id,
                    sourceRoute: "/api/v1/billing/intelligence/webhook",
                },
                async () => {
                    await processIntelligenceEvent(config, event)
                    return { eventType: event.type }
                },
            )
        } catch {
            return createApiError("SERVICE_UNAVAILABLE", "Please retry", 503)
        }
        return createApiResponse({ received: true })
    },
)
