export const runtime = "nodejs"

import { pageTitle } from "@/lib/i18n/page-title"
import { getTemplates, getSentQuestionnaires } from "./actions"
import { QuestionnairesClient } from "./QuestionnairesClient"

export const generateMetadata = pageTitle((t) => t.nav.questionnaires)

export default async function QuestionnairesPage() {
    const [templates, instances] = await Promise.all([
        getTemplates(),
        getSentQuestionnaires(),
    ])

    return <QuestionnairesClient templates={templates} instances={instances} />
}
