export const runtime = "nodejs"

import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { LossTest } from "@/components/risk/LossTest"
import { WorkspacePage } from "@/components/ui/WorkspacePage"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { riskToolsCopy } from "@/lib/i18n/risk-tools"
import { loadRiskWorkspace } from "@/lib/risk/workspace"

export async function generateMetadata() {
    const { dbUser } = await getAuthenticatedUser()
    return { title: riskToolsCopy[resolveUserLanguage(dbUser.preferredLanguage)].loss.title }
}

export default async function LossTestPage() {
    const { dbUser } = await getAuthenticatedUser()
    const language = resolveUserLanguage(dbUser.preferredLanguage)
    const copy = riskToolsCopy[language].loss
    const workspace = await loadRiskWorkspace(dbUser.id, language)
    return (
        <WorkspacePage title={copy.title} lead={copy.lead}
            back={<Link href="/protection" className="mb-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" aria-hidden="true" />{copy.back}</Link>}
            actions={<Link href="/protection/plan" className="pw-soft-button">{copy.toPlan}</Link>}>
            <LossTest workspace={workspace} policyHref="/wallet/" />
        </WorkspacePage>
    )
}
