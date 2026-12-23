export const runtime = 'nodejs'

import { pageTitle } from "@/lib/i18n/page-title"
import { getPendingActionItems } from "./actions"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { TasksClient } from "@/components/tasks/TasksClient"
import { agentWorkspaceCopy } from "@/lib/i18n/agent-workspace"
import { getTranslations } from "@/lib/i18n"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"

export const generateMetadata = pageTitle((t) => t.tasks.actionCenter)

export default async function TasksPage() {
    const { dbUser } = await getAuthenticatedUser()
    const actionItems = await getPendingActionItems()

    // Serialize dates for client component
    const serializedItems = actionItems.map(item => ({
        ...item,
        createdAt: item.createdAt.toISOString(),
        dueDate: item.dueDate?.toISOString()
    }))

    const language = resolveUserLanguage(dbUser.preferredLanguage)
    const t = getTranslations(language)

    return (
        <div className="pw-page-shell">
            <div className="mx-auto max-w-4xl space-y-4 px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8">
                {/* The sticky white PageHeader bar is gone: the page names itself
                    on the canvas, the way every Direction A surface does. */}
                <div className="min-w-0">
                    <h1 className="text-h3 font-semibold tracking-tight text-foreground">{t.tasks.actionCenter}</h1>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{agentWorkspaceCopy[language].tasksSubtitle}</p>
                </div>
                <TasksClient
                    actionItems={serializedItems}
                />
            </div>
        </div>
    )
}
