export const runtime = "nodejs"

import { redirect } from "next/navigation"
import { RegisterView } from "@/components/risk/RegisterView"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { isAgentRole } from "@/lib/auth/require-agent"
import { advisorRiskCopy } from "@/lib/i18n/advisor-risk"
import { pageTitle } from "@/lib/i18n/page-title"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { REGISTER_VIEWS } from "@/lib/risk/register"
import { loadRegister } from "@/lib/risk/register-data"
import { athensDate } from "@/lib/wellness/nudges"

export const generateMetadata = pageTitle((t) => t.nav.advisorBook)

/** Every client's risks, and what was decided about each. */
export default async function RiskRegisterPage({ searchParams }: { searchParams: Promise<{ view?: string; risk?: string }> }) {
    const { dbUser } = await getAuthenticatedUser()
    if (!isAgentRole(dbUser.roles)) redirect("/dashboard")
    const query = await searchParams
    const language = resolveUserLanguage(dbUser.preferredLanguage)
    const copy = advisorRiskCopy[language].register
    const now = new Date()
    const register = await loadRegister(dbUser.id, language, now)
    return (
        <div className="pw-page-shell">
            <div className="mx-auto max-w-4xl space-y-5 px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8">
                <header>
                    <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
                    <p className="mt-2 max-w-prose text-sm text-muted-foreground">{copy.lead}</p>
                </header>
                <RegisterView register={register} today={athensDate(now)}
                    initial={{ view: REGISTER_VIEWS.find((v) => v === query.view) ?? "risk", risk: typeof query.risk === "string" && query.risk in register.names ? query.risk : "" }} />
            </div>
        </div>
    )
}
