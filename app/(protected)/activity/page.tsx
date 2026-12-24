export const runtime = 'nodejs'
import { pageTitle } from "@/lib/i18n/page-title"
import { getActivityFeed } from './actions'
import { redirect } from 'next/navigation'
import { ActivityClient } from './ActivityClient'
import { getAuthenticatedUser } from '@/lib/auth-helpers'
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"

export const generateMetadata = pageTitle((t) => t.nav.activity)

export default async function ActivityPage() {
    const { dbUser } = await getAuthenticatedUser()
    const isAgent = (dbUser.roles || '').includes('agent') || (dbUser.roles || '').includes('admin')
    // This feed is the agent's. For a policyholder it held only the notifications
    // already on /notifications, and mostly an empty page that pointed to the history.
    if (!isAgent) redirect('/account/history')
    const feed = await getActivityFeed()
    return <ActivityClient events={feed} language={resolveUserLanguage(dbUser.preferredLanguage)} isAgent={isAgent} />
}
