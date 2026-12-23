export const runtime = 'nodejs'

import { pageTitle } from "@/lib/i18n/page-title"
import { ProfileSection } from "@/components/settings/sections/ProfileSection"
import { getProfileData } from "../data"

export const generateMetadata = pageTitle((t) => t.settings.nav.profile.label)

export default async function ProfileSettingsPage() {
    return <ProfileSection data={await getProfileData()} />
}
