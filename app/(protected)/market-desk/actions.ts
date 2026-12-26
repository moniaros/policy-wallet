"use server"

import { redirect } from "next/navigation"
import { cookies, headers } from "next/headers"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { ACTIVE_ROLE_COOKIE } from "@/lib/auth/active-role"
import { resolveRequestRole } from "@/lib/auth/role-routing"
import { rateLimit } from "@/lib/rate-limit"
import { hasPaidIntelligenceSeat } from "@/lib/intelligence/access"
import { CHECKOUT_UNAVAILABLE_CODE } from "@/lib/pricing/checkout-unavailable-copy"
import { permittedSource, type Channel } from "@/lib/intelligence/campaign-source"
import { billingDestination } from "@/lib/intelligence/billing"

async function openBilling(action: "checkout" | "manage", caller: Awaited<ReturnType<typeof getAuthenticatedUser>>, channel?: Channel) {
    const { dbUser, supabaseUser } = caller
    // Match the agent dashboard. Only roles from the database can be selected.
    const active = resolveRequestRole({ app_metadata: { roles: dbUser.roles } }, (await cookies()).get(ACTIVE_ROLE_COOKIE)?.value)
    if (active !== "agent") redirect("/dashboard")
    if (action === "checkout" && hasPaidIntelligenceSeat(supabaseUser, dbUser.id)) redirect("/market-desk")
    const limit = await rateLimit(dbUser.id, 8, 60000, "intelligence-" + action)
    if (!limit.success) redirect("/market-desk?billing=limit")
    let url
    try {
        url = await billingDestination(supabaseUser, dbUser.id, action, (await headers()).get("host"), channel)
    } catch (error) {
        if (error instanceof Error && error.message === CHECKOUT_UNAVAILABLE_CODE)
            redirect("/market-desk?billing=disabled")
        redirect("/market-desk?billing=error")
    }
    redirect(url)
}

export async function beginSubscription(form: FormData) {
    const caller = await getAuthenticatedUser()
    // Apply the launch territory to purchases only. Never prevent an existing subscriber from cancelling.
    const country = form.getAll("businessCountry")
    if (country.length !== 1 || country[0] !== "GR") redirect("/market-desk?billing=territory")
    const channel = permittedSource(form.getAll("campaignChannel"), (await headers()).get("cookie"))
    await openBilling("checkout", caller, channel)
}

export async function manageSubscription() {
    await openBilling("manage", await getAuthenticatedUser())
}
