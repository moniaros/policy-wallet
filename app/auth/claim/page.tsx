import type { Metadata } from "next"
import { authHref } from "@/lib/seo/locale-links"
import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { db } from "@/lib/db"
import { normalizeEmail } from "@/lib/identity/normalize-email"
import { addressProvenBy, rowIsClaimed } from "@/lib/auth/account-claim"
import { getPostLoginRedirectByRole } from "@/lib/auth/role-routing"
import { ClaimAccountClient, MissingProfile } from "./ClaimAccountClient"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
    robots: { index: false, follow: false },
}

/**
 * Where a session over an UNCLAIMED row lands (lib/auth-helpers.ts refuses it
 * everywhere else; security review 2026-11-25, C1). This page is the one
 * reader allowed to look a row up by the session's address without the claim
 * check — it exists to tell the two apart. It writes nothing: the decision is
 * `claimAccountFromSession`, which re-derives everything from the session.
 */
export default async function ClaimAccountPage({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user?.email) redirect(authHref("/auth/signin", (await searchParams).lang === "en" ? "en" : "el"))

    const email = normalizeEmail(user.email)
    const row = await db.user.findUnique({ where: { email }, select: { roles: true, termsVersionAccepted: true } })
    if (!row) return <MissingProfile />
    if (rowIsClaimed(row)) redirect(getPostLoginRedirectByRole(row.roles))

    // Verified claims (getClaims checks the token), never a decoded cookie.
    const { data } = await supabase.auth.getClaims().catch(() => ({ data: null }))
    const proven = addressProvenBy({ email, identities: user.identities ?? [], amr: data?.claims?.amr })

    return <ClaimAccountClient email={email} proven={proven} />
}
