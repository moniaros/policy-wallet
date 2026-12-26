export const runtime = "nodejs"

import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { ClaimCheck } from "@/components/decisions/ClaimCheck"
import { WorkspacePage } from "@/components/ui/WorkspacePage"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { loadClaimCheck } from "@/lib/decisions/load"
import { decisionCopy } from "@/lib/i18n/decision-tools"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { athensDate } from "@/lib/wellness/nudges"

/** Claim, or pay it yourself? Reads only the person's own policies. */
export default async function ClaimCheckPage({ searchParams }: { searchParams: Promise<{ policy?: string }> }) {
    const { dbUser } = await getAuthenticatedUser()
    const language = resolveUserLanguage(dbUser.preferredLanguage)
    const copy = decisionCopy[language].claim
    const [{ policy }, data] = await Promise.all([searchParams, loadClaimCheck(dbUser.id, language)])
    return (
        <WorkspacePage
            title={copy.title}
            lead={copy.lead}
            measure="wide"
            back={<Link href="/incident" className="pw-inline-action mb-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline dark:text-mint"><ArrowLeft className="h-4 w-4" aria-hidden="true" />{copy.back}</Link>}
        >
            <ClaimCheck policies={data.policies} saved={data.saved} today={athensDate()} chosen={typeof policy === "string" ? policy : undefined} />
        </WorkspacePage>
    )
}
