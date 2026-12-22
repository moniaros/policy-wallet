"use server"

import { redirect } from "next/navigation"
import { cookies } from "next/headers"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { parseRoles } from "@/lib/api-auth"
import { ACTIVE_ROLE_COOKIE } from "@/lib/auth/active-role"
import { getPrimaryRole } from "@/lib/auth/role-routing"
import { rateLimit } from "@/lib/rate-limit"
import { hasPaidIntelligenceSeat } from "@/lib/intelligence/access"
import { CHECKOUT_UNAVAILABLE_CODE } from "@/lib/pricing/checkout-unavailable-copy"
import { billingDestination } from "@/lib/intelligence/billing"

async function openBilling(action: "checkout" | "manage", caller: Awaited<ReturnType<typeof getAuthenticatedUser>>) {
    const { dbUser, supabaseUser } = caller
    const active = (await cookies()).get(ACTIVE_ROLE_COOKIE)?.value ?? getPrimaryRole(dbUser.roles)
    if (active !== "agent" || !parseRoles(dbUser.roles).includes("agent")) redirect("/dashboard")
    if (action === "checkout" && hasPaidIntelligenceSeat(supabaseUser, dbUser.id)) redirect("/market-desk")
    const limit = await rateLimit(dbUser.id, 8, 60000, "intelligence-" + action)
    if (!limit.success) redirect("/market-desk?billing=limit")
    let url
    try {
        url = await billingDestination(supabaseUser, dbUser.id, action)
    } catch (error) {
        if (error instanceof Error && error.message === CHECKOUT_UNAVAILABLE_CODE)
            redirect("/market-desk?billing=disabled")
        redirect("/market-desk?billing=error")
    }
    redirect(url)
}

export async function beginSubscription() {
    await openBilling("checkout", await getAuthenticatedUser())
}

export async function manageSubscription() {
    await openBilling("manage", await getAuthenticatedUser())
}
