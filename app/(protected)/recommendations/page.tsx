export const runtime = 'nodejs'

import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { getTranslations } from "@/lib/i18n"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { getGapEngineSnapshot, type GapEngineSnapshot } from "@/lib/services/gap-engine"
import { resolveUserEntitlements } from "@/lib/subscription-entitlements"
import { RecommendationCards } from "@/components/coverage/RecommendationCards"
import { TodoRows } from "@/components/todo/TodoRows"
import { loadTodo } from "@/lib/todo/load"

/**
 * «Ενέργειες» — everything that waits for the person, then the cover suggestions.
 *
 * Until December 2026 this page held only the suggestions. A household with a
 * policy ending in two weeks, a lapsed car policy and a questionnaire from its
 * advisor opened it and read «Δεν υπάρχουν ανοιχτές ενέργειες», and a reminder
 * saved from a policy went to `/tasks`, which only an advisor may open. The list
 * comes from lib/todo/build.ts, the same one the home leads with.
 *
 * The suggestions are the SAME read as /protection's recommendation block —
 * `getGapEngineSnapshot` is read-only and returns the persisted set, so
 * dismissals stay respected — rendered by the SAME component. When either half
 * cannot be built the page says so instead of an empty list that would read as
 * «nothing to do».
 */
export default async function RecommendationsPage() {
    const { dbUser } = await getAuthenticatedUser()
    const lang: 'el' | 'en' = resolveUserLanguage(dbUser.preferredLanguage)
    const t = getTranslations(lang)
    const copy = t.recommendationsPage

    const [entitlements, todo, snapshot] = await Promise.all([
        resolveUserEntitlements(dbUser.id),
        loadTodo(dbUser, lang).catch((err) => {
            console.error("To-do list failed on /recommendations:", err)
            return null
        }),
        getGapEngineSnapshot(dbUser.id).catch((err): GapEngineSnapshot | null => {
            console.error("Gap engine snapshot failed on /recommendations:", err)
            return null
        }),
    ])

    const groups = todo
        ? ([["now", t.todo.now], ["soon", t.todo.soon], ["anytime", t.todo.anytime]] as const)
              .map(([key, title]) => ({ key, title, items: todo.list[key] }))
              .filter((group) => group.items.length > 0)
        : []
    const waiting = groups.length > 0
    const hasPolicies = todo?.hasActiveCover ?? true
    const policyCount = todo?.policyCount ?? 0
    const checked = todo?.list.checked ?? 0
    const profileIncomplete = snapshot !== null && snapshot.profileCompleteness < 80
    const inactiveWallet = !hasPolicies && policyCount ? t.protection.nextStep.check_dates : undefined

    return (
        <div className="pw-page-shell">
            <div className="mx-auto max-w-4xl space-y-4 px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8">
                <div className="min-w-0">
                    <h1 className="text-h3 font-semibold tracking-tight text-foreground">{copy.title}</h1>
                    <p className="mt-1 max-w-prose text-sm leading-relaxed text-muted-foreground">{t.todo.lead}</p>
                </div>

                {groups.map((group) => (
                    <section key={group.key} className="pw-card pw-pad" aria-labelledby={`todo-${group.key}`} data-todo-group={group.key}>
                        <h2 id={`todo-${group.key}`} className="text-title font-semibold text-foreground">{group.title}</h2>
                        <TodoRows items={group.items} copy={t.todo} />
                    </section>
                ))}
                {!todo && (
                    <div className="pw-card pw-pad text-sm text-muted-foreground" role="status" data-state="unavailable">
                        {t.todo.unavailable}
                    </div>
                )}
                {/* Says what was looked at. Without a policy there was nothing to look at. */}
                {todo && !waiting && checked > 0 && (
                    <div className="pw-card pw-pad" role="status">
                        <p className="text-body font-semibold text-foreground">{t.todo.noneTitle}</p>
                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                            {checked === 1 ? t.todo.noneOne : t.todo.noneMany.replace('{count}', String(checked))}
                        </p>
                    </div>
                )}

                {todo && todo.list.ideas.length > 0 && (
                    <section className="pw-card pw-pad" aria-labelledby="todo-ideas" data-todo-group="ideas">
                        <h2 id="todo-ideas" className="text-title font-semibold text-foreground">{t.todo.ideas}</h2>
                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t.todo.ideasHint}</p>
                        <TodoRows items={todo.list.ideas} copy={t.todo} />
                    </section>
                )}

                {todo && policyCount === 0 && (
                    <div className="pw-card pw-pad" data-todo-group="first-policy">
                        <p className="text-body font-semibold text-foreground">{t.todo.firstTitle}</p>
                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t.todo.firstBody}</p>
                        <Link href="/wallet/add" className="pw-primary-button mt-4 inline-flex min-h-11">
                            {copy.addPolicy}
                        </Link>
                    </div>
                )}

                {snapshot ? (
                    // No suggestions is not news: the list above already says what was checked.
                    // Only a wallet with nothing in force still gets the card that says so.
                    snapshot.recommendations.length > 0 || (!waiting && inactiveWallet) ? (
                        <section aria-labelledby="todo-suggestions" className="space-y-3 pt-2">
                            <h2 id="todo-suggestions" className="text-title font-semibold text-foreground">{t.todo.suggestions}</h2>
                            <RecommendationCards
                                recommendations={snapshot.recommendations.map((r) => ({
                                    ...r,
                                    createdAt: r.createdAt.toISOString(),
                                }))}
                                countKey="recommendation.openCount"
                                language={lang}
                                profileIncomplete={profileIncomplete}
                                smartContent={snapshot.smartContent}
                                tier={entitlements.tier}
                                hasPolicies={hasPolicies}
                                inactiveWallet={inactiveWallet}
                            />
                        </section>
                    ) : profileIncomplete && policyCount > 0 ? (
                        <section className="pw-card pw-pad" aria-labelledby="todo-profile" data-todo-group="profile">
                            <h2 id="todo-profile" className="text-title font-semibold text-foreground">{t.todo.profileTitle}</h2>
                            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t.todo.profileBody}</p>
                            <Link href="/protection#risk-profile-wizard" className="pw-soft-button mt-4">
                                {t.todo.profileCta}
                            </Link>
                        </section>
                    ) : null
                ) : (
                    <div className="pw-card pw-pad text-sm text-muted-foreground" role="status" data-state="unavailable">
                        {copy.unavailable}
                    </div>
                )}

                <Link
                    href="/protection"
                    className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary hover:underline dark:text-mint"
                >
                    {copy.allProtection}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
            </div>
        </div>
    )
}
