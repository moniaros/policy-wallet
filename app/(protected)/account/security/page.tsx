export const runtime = 'nodejs'

import { pageTitle } from "@/lib/i18n/page-title"
import { SecuritySection } from "@/components/settings/sections/SecuritySection"
import { getSecurityData } from "../data"

export const generateMetadata = pageTitle((t) => t.settings.nav.security.label)

export default async function SecuritySettingsPage() {
    return <SecuritySection data={await getSecurityData()} />
}
