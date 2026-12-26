"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { isAgentRole } from "@/lib/auth/require-agent"
import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { db } from "@/lib/db"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { NON_LIVE_POLICY_STATUSES } from "@/lib/policy-status"
import { FIGURES_KIND, entryKey, figuresSchema } from "@/lib/risk/decisions"
import { loadRiskWorkspace } from "@/lib/risk/workspace"

const input = figuresSchema.omit({ kind: true })

/**
 * Keeps the amounts someone typed in the public loss test, once, in their own
 * account. Amounts already saved there win: this never overwrites them.
 */
export async function claimLossFigures(figures: z.input<typeof input>) {
    const auth = await getAuthenticatedUserOrNull()
    if (!auth || isAgentRole(auth.dbUser.roles)) return { success: false as const }
    const parsed = input.safeParse(figures)
    // Not worth a retry: a shape we do not accept today will not be accepted tomorrow.
    if (!parsed.success) return { success: true as const, kept: false }
    const userId = auth.dbUser.id
    // Right after sign-up this layout renders for a moment before the questions
    // open. The amounts wait in the browser until those are answered or skipped.
    const profile = await db.policyholderProfile.findUnique({ where: { userId }, select: { preferences: true } })
    const ready = (profile?.preferences as { onboardingCompleted?: unknown } | null)?.onboardingCompleted === true ||
        (await db.policy.count({ where: { ownerUserId: userId, status: { notIn: [...NON_LIVE_POLICY_STATUSES] } } })) > 0
    if (!ready) return { success: false as const }
    // Saved amounts stand in for the profile's, so a blank here would hide an income
    // given during onboarding.
    const { household } = await loadRiskWorkspace(userId, resolveUserLanguage(auth.dbUser.preferredLanguage))
    const { income, savings, mortgage, loans, inputs } = parsed.data
    const { count } = await db.reviewEntry.createMany({
        data: [{
            userId, kind: FIGURES_KIND, key: entryKey("figures", userId, userId),
            details: {
                kind: FIGURES_KIND, inputs,
                income: income ?? household.income, savings: savings ?? household.savings,
                mortgage: mortgage ?? household.mortgage, loans: loans ?? household.loans,
            },
        }],
        skipDuplicates: true,
    })
    if (count > 0) revalidatePath("/protection/loss-test")
    return { success: true as const, kept: count > 0 }
}
