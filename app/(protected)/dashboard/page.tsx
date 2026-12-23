export const runtime = "nodejs"

import { pageTitle } from "@/lib/i18n/page-title"
import { redirect } from "next/navigation"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import PolicyholderHomePage from "./PolicyholderHome"
import { cookies } from "next/headers"
import { ACTIVE_ROLE_COOKIE } from "@/lib/auth/active-role"
import { resolveActiveRole } from "@/lib/auth/role-routing"

export const generateMetadata = pageTitle((t) => t.nav.dashboard)

export default async function DashboardPage() {
    const { dbUser } = await getAuthenticatedUser()
    const role = resolveActiveRole(dbUser.roles, (await cookies()).get(ACTIVE_ROLE_COOKIE)?.value)

    if (role === "agent") redirect("/dashboard/agent")
    if (role === "admin") redirect("/admin/dashboard")

    // Pass the already-fetched user so PolicyholderHomePage skips a second auth round-trip
    return <PolicyholderHomePage preloadedDbUser={dbUser} />
}
