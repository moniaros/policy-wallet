export const runtime = 'nodejs'

import { pageTitle } from "@/lib/i18n/page-title"
import { NotificationsSection } from "@/components/settings/sections/NotificationsSection"
import { getNotificationSettingsData } from "../data"

export const generateMetadata = pageTitle((t) => t.settings.nav.notifications.label)

export default async function NotificationSettingsPage() {
    return <NotificationsSection data={await getNotificationSettingsData()} />
}
