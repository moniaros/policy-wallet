
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { authHref } from "@/lib/seo/locale-links"
import { redeemInvite } from "@/app/auth/actions"
import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { db } from "@/lib/db"
import { normalizeEmail } from "@/lib/identity/normalize-email"
import { rowIsClaimed } from "@/lib/auth/account-claim"
import { getSupabaseAuthUserByEmail } from "@/lib/supabase/admin"
import { redirect } from "next/navigation"
import Link from "next/link"
import type { Metadata } from "next"

// Invite URLs carry single-use tokens — no branch of this page belongs in a
// search index, least of all the dead-link card the invalid branch renders.
export const metadata: Metadata = {
    robots: { index: false, follow: false },
}

/**
 * Can the invitee sign in already? A claimed row (lib/auth/account-claim.ts),
 * or an auth identity for the address. An advisor-created placeholder has neither.
 */
async function inviteeHasAccount(inviteeEmail: string): Promise<boolean> {
    const email = normalizeEmail(inviteeEmail)
    if (!email) return false
    const row = await db.user.findUnique({
        where: { email },
        select: { id: true, termsVersionAccepted: true },
    })
    if (!row) return false
    if (rowIsClaimed(row)) return true
    return (await getSupabaseAuthUserByEmail(email)) !== null
}

export default async function InviteRedeemPage({ params }: { params: Promise<{ token: string }> }) {
    const { token } = await params
    const authResult = await getAuthenticatedUserOrNull()

    // 1. Validate Token
    const invite = await db.invite.findUnique({ where: { token } })

    const isClientAgent = invite?.inviteType === "signup" && invite.relationshipType === "client_agent"
    const destination = isClientAgent ? "/dashboard/agent"
        : invite?.inviteType === "signup" && invite.relationshipType === "agent_client" ? "/agent"
            : invite?.inviteType === "family" ? "/account/family" : "/wallet"

    // A second render after sign-in or reopening the same email should lead
    // the original recipient back to their own current access. Never grant
    // anything again, even if the relationship has since ended.
    if (invite?.consumedAt && authResult && invite.inviteeUserId === authResult.dbUser.id) {
        redirect(destination)
    }

    if (!invite || invite.consumedAt || invite.expiresAt < new Date()) {
        // This is a ROUTINE path, not an exotic one: every redeemed invite
        // email leaves behind a consumed link, so any recipient who clicks it
        // twice lands here. It used to be an English-only card with no way
        // out, on a Greek-default site. We cannot know the reader's language
        // before the invite resolves, so Greek leads and English follows —
        // the same convention as app/not-found.tsx — and the card offers the
        // two useful moves: go home, or ask for a fresh invitation.
        return (
            <div className="min-h-screen flex items-center justify-center bg-background p-4">
                <main className="bg-card border border-border p-8 rounded-2xl shadow-xl text-center max-w-md">
                    <h1 className="text-xl font-bold text-red-700 dark:text-rose-200 mb-2">
                        Μη έγκυρος ή ληγμένος σύνδεσμος
                    </h1>
                    <p className="text-muted-foreground mb-2">
                        Ο σύνδεσμος πρόσκλησης δεν ισχύει ή έχει ήδη χρησιμοποιηθεί. Ζητήστε
                        από όποιον σας τον έστειλε μια καινούργια πρόσκληση.
                    </p>
                    <p className="text-sm text-muted-foreground mb-6">
                        This invitation link is invalid or has already been used. Ask the
                        person who sent it for a fresh invitation.
                    </p>
                    <Link href="/" className="pw-primary-button justify-center">
                        Αρχική · Home
                    </Link>
                </main>
            </div>
        )
    }

    // 2. If logged in, redeem and redirect to the right home.
    if (authResult) {
        if (invite.inviteeEmail && normalizeEmail(authResult.dbUser.email) !== normalizeEmail(invite.inviteeEmail)) {
            const english = resolveUserLanguage(authResult.dbUser.preferredLanguage) === "en"
            return (
                <main className="mx-auto max-w-lg p-6">
                    <h1 className="text-h3">{english ? "This invitation is for another account" : "Η πρόσκληση αφορά άλλο λογαριασμό"}</h1>
                    <p>{english ? "Sign out and open the invitation with the email it was sent to." : "Αποσυνδεθείτε και ανοίξτε την πρόσκληση με το email στο οποίο στάλθηκε."}</p>
                    <Link href="/dashboard" className="pw-soft-button mt-4">{english ? "Back to dashboard" : "Επιστροφή στην αρχική"}</Link>
                </main>
            )
        }
        await redeemInvite(token)
        redirect(destination)
    }

    // Policyholder→advisor: the advisor may or may not already have an account,
    // so offer BOTH register and log in. Copy follows the inviter's language
    // (matches the invitation email that was sent).
    const inviter = await db.user.findUnique({
        where: { id: invite.inviterUserId },
        select: { name: true, preferredLanguage: true },
    })
    const lang: "el" | "en" = resolveUserLanguage(inviter?.preferredLanguage)
    // 3. Anonymous. Someone who ALREADY has an account signs in and comes back
    // here to accept (journeys audit A18): sending them to signup ended in
    // Supabase's English "User already registered", and the signup page's
    // sign-in link dropped the return path, so the invite was never redeemed.
    // An advisor-created row nobody has claimed is not an account — that
    // person goes to signup, which mails the claim link to the address (the
    // token is NOT proof of it: security review 2026-11-25, C2), and accepts
    // the invite here once signed in.
    if (!isClientAgent) {
        if (await inviteeHasAccount(invite.inviteeEmail)) {
            redirect(authHref(`/auth/signin?callbackUrl=${encodeURIComponent(`/invite/${token}`)}`, lang))
        }
        redirect(authHref(`/auth/signup?token=${token}&email=${encodeURIComponent(invite.inviteeEmail)}`, lang))
    }

    const inviterName = inviter?.name?.trim() || (lang === "el" ? "Ένα μέλος" : "A member")

    // role=agent makes "Create account" land on the agent signup form; the token
    // auto-connects them after signup. "Log in" returns here authed via callbackUrl.
    const signupHref = authHref(`/auth/signup?token=${token}&email=${encodeURIComponent(invite.inviteeEmail)}&role=agent`, lang)
    const loginHref = authHref(`/auth/signin?callbackUrl=${encodeURIComponent(`/invite/${token}`)}`, lang)

    const copy = lang === "el"
        ? {
            title: "Προσκληθήκατε ως σύμβουλος",
            body: `${inviterName} θέλει να σας συνδέσει ως ασφαλιστικό σύμβουλό του στο PolicyWallet. Δημιουργήστε λογαριασμό συμβούλου ή συνδεθείτε — θα συνδεθείτε αυτόματα.`,
            create: "Δημιουργία λογαριασμού συμβούλου",
            login: "Έχω ήδη λογαριασμό — Σύνδεση",
        }
        : {
            title: "You've been invited as an advisor",
            body: `${inviterName} wants to connect you as their insurance advisor on PolicyWallet. Create an advisor account or log in — you'll be connected automatically.`,
            create: "Create advisor account",
            login: "I already have an account — Log in",
        }

    return (
        <div className="min-h-screen flex items-center justify-center bg-background p-4">
            <div className="bg-card border border-border p-8 rounded-2xl shadow-xl text-center max-w-md w-full">
                <h1 className="text-xl font-black text-foreground mb-2 tracking-tight">{copy.title}</h1>
                <p className="text-sm text-muted-foreground mb-6 leading-relaxed">{copy.body}</p>
                <div className="flex flex-col gap-3">
                    <Link
                        href={signupHref}
                        className="inline-flex w-full items-center justify-center rounded-full bg-primary px-5 py-3 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                    >
                        {copy.create}
                    </Link>
                    <Link
                        href={loginHref}
                        className="inline-flex w-full items-center justify-center rounded-full border border-border px-5 py-3 text-sm font-bold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    >
                        {copy.login}
                    </Link>
                </div>
            </div>
        </div>
    )
}
