export const runtime = "nodejs"

import { pageTitle } from "@/lib/i18n/page-title"
import { getTemplates, getSentQuestionnaires } from "./actions"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { getConnectedClients } from "@/lib/agent/connected-clients"
import { resolveAgentEntitlements } from "@/lib/subscription-entitlements"
import { QuestionnairesClient } from "./QuestionnairesClient"

export const generateMetadata = pageTitle((t) => t.nav.questionnaires)

export default async function QuestionnairesPage() {
    const { dbUser } = await getAuthenticatedUser()
    const [templates, instances, clients, entitlements] = await Promise.all([
        getTemplates(),
        getSentQuestionnaires(),
        getConnectedClients(dbUser.id),
        resolveAgentEntitlements(dbUser.id),
    ])

    return <QuestionnairesClient templates={templates} instances={instances} clients={clients} ownTemplateLimit={entitlements.limits.questionnaireTemplates} />
}
