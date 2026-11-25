import { createClient, type User as SupabaseAuthUser } from '@supabase/supabase-js'

export function createAdminClient() {
    return createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
        {
            auth: {
                autoRefreshToken: false,
                persistSession: false
            }
        }
    )
}

/**
 * The outcome of looking an auth user up by email, with "could not tell" kept
 * apart from "there is none".
 *
 * The difference is load-bearing for anything that DECIDES on absence: the
 * signup claim path (app/auth/actions.ts) treats "no auth user" as "this row
 * has never been claimed", and a password reset over an unclaimed row creates
 * the auth user. Reading a listUsers outage or a missing service key as
 * "absent" would make both of those act on a guess.
 */
export type SupabaseAuthUserLookup =
    | { status: "found"; user: SupabaseAuthUser }
    | { status: "absent" }
    | { status: "unavailable" }

const LIST_USERS_PER_PAGE = 200
// Safety bound: 50 pages * 200 = 10k users.
const LIST_USERS_MAX_PAGES = 50

/**
 * Resolve a Supabase Auth user by email via the service-role admin API.
 *
 * The GoTrue admin API has no direct email filter, so we page through
 * listUsers(). This deliberately PAGINATES — the older private
 * findSupabaseUserIdByEmail copies (app/auth/actions.ts, app/api/auth/reset-password,
 * app/auth/verify-email/actions.ts, app/api/auth/verify) only read the first
 * page and silently missed users once the project passed ~50 accounts. They
 * are gone; `tests/unit/supabase-list-users-paginated.test.ts` fails on a new
 * unpaginated call anywhere in the tree.
 *
 * NOTE: pass the Supabase-auth email, not a Prisma User.id — User.id is a cuid,
 * not the auth user's UUID.
 */
export async function lookupSupabaseAuthUserByEmail(email: string): Promise<SupabaseAuthUserLookup> {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
        return { status: "unavailable" }
    }
    const admin = createAdminClient()
    const target = email.trim().toLowerCase()
    for (let page = 1; page <= LIST_USERS_MAX_PAGES; page++) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: LIST_USERS_PER_PAGE })
        if (error || !data) return { status: "unavailable" }
        const users = data.users ?? []
        const match = users.find((u) => u.email?.toLowerCase() === target)
        if (match) return { status: "found", user: match }
        // A short (or empty) page is the last page: the address is not there.
        if (users.length < LIST_USERS_PER_PAGE) return { status: "absent" }
    }
    // Past the safety bound we have not seen every user, so we cannot say "absent".
    return { status: "unavailable" }
}

/** The auth user for `email`, or null when absent OR when the lookup could not run. */
export async function getSupabaseAuthUserByEmail(
    email: string
): Promise<SupabaseAuthUser | null> {
    const result = await lookupSupabaseAuthUserByEmail(email)
    return result.status === "found" ? result.user : null
}

/** Every auth user, page by page — for operator scripts that must see the whole set. */
export async function listAllSupabaseAuthUsers(): Promise<SupabaseAuthUser[]> {
    const admin = createAdminClient()
    const all: SupabaseAuthUser[] = []
    for (let page = 1; page <= LIST_USERS_MAX_PAGES; page++) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: LIST_USERS_PER_PAGE })
        if (error) throw new Error(`Supabase auth listUsers failed: ${error.message}`)
        const users = data?.users ?? []
        all.push(...users)
        if (users.length < LIST_USERS_PER_PAGE) return all
    }
    throw new Error(`More than ${LIST_USERS_MAX_PAGES * LIST_USERS_PER_PAGE} auth users; raise the bound before relying on this list.`)
}

/**
 * Stamp the roles a session carries, on BOTH claims.
 *
 * `app_metadata.roles` is the one proxy.ts trusts: only this service-role call
 * can write it. `user_metadata.role` is kept in step for the sign-in page and
 * older sessions. Merges, so language / email_verified survive. Takes effect on
 * the user's next token refresh, not an already-open session.
 */
export async function syncAuthRoleClaim(authUser: SupabaseAuthUser, roles: string) {
    return createAdminClient().auth.admin.updateUserById(authUser.id, {
        app_metadata: { ...authUser.app_metadata, roles },
        user_metadata: { ...authUser.user_metadata, role: roles },
    })
}
