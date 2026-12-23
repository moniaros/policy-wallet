export const runtime = 'nodejs'

import { pageTitle } from "@/lib/i18n/page-title"
import { PrivacySection } from "@/components/settings/sections/PrivacySection"
import { getPrivacyData } from "../data"

export const generateMetadata = pageTitle((t) => t.settings.nav.privacy.label)

export default async function PrivacySettingsPage() {
    return <PrivacySection data={await getPrivacyData()} />
}
