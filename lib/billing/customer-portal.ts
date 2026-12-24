import { env } from "@/lib/env"
import { getSiteOrigin } from "@/lib/seo/site"
import { stripe } from "@/lib/stripe"

// An account shared with other products can have several portal policies.
// Both the account action and API must use the same cancellation rules.
export function openCustomerPortal(customer: string, locale: "el" | "en" = "el") {
    const configuration = env.STRIPE_PORTAL_CONFIGURATION_ID?.trim()
    return stripe.billingPortal.sessions.create({
        customer,
        locale,
        ...(configuration ? { configuration } : {}),
        return_url: `${getSiteOrigin()}/account/plan`,
    })
}
