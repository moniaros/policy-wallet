export const runtime = "nodejs"

import { redirect } from "next/navigation"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import PolicyholderHomePage from "./PolicyholderHome"
import { cookies } from "next/headers"
import { ACTIVE_ROLE_COOKIE } from "@/lib/auth/active-role"
import { resolveRequestRole } from "@/lib/auth/role-routing"

export default async function DashboardPage() {
    const { dbUser } = await getAuthenticatedUser()
    const role = resolveRequestRole({ app_metadata: { roles: dbUser.roles } }, (await cookies()).get(ACTIVE_ROLE_COOKIE)?.value)

    if (role === "agent") redirect("/dashboard/agent")
    if (role === "admin") redirect("/admin/dashboard")

    // Pass the already-fetched user so PolicyholderHomePage skips a second auth round-trip
    return <PolicyholderHomePage preloadedDbUser={dbUser} />
}
