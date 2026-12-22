import { cookies } from "next/headers"

import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { ACTIVE_ROLE_COOKIE } from "@/lib/auth/active-role"
import { resolveRequestRole } from "@/lib/auth/role-routing"

export type HelpAudience = "policyholder" | "agent"

/**
 * Who is reading the help centre, resolved the way the proxy resolves it.
 *
 * Help is one page for every role, and its shortcuts were all the customer's:
 * /wallet, /protection and /agent. The proxy sends an advisor home from each of
 * them, so half the page looked broken to an advisor. Admins pass every gate
 * and keep the customer's page.
 */
export async function getHelpAudience(): Promise<HelpAudience> {
    const { dbUser } = await getAuthenticatedUser()
    const role = resolveRequestRole(
        { app_metadata: { roles: dbUser.roles } },
        (await cookies()).get(ACTIVE_ROLE_COOKIE)?.value
    )
    return role === "agent" ? "agent" : "policyholder"
}
