"use server"

import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { hasAnyRole } from "@/lib/api-auth"
import { getPlanTableRows } from "@/lib/admin/plan-table"

// Never include the raw plan list in the shared ISR response. Check the
// current database role on every call, even when invoked outside the UI.
export async function loadPlanManagement() {
    const auth = await getAuthenticatedUserOrNull()
    if (!auth || !hasAnyRole(auth.dbUser.roles, ["admin"])) return null
    return { userId: auth.supabaseUser.id, plans: await getPlanTableRows() }
}
