"use client"
import { formatCheckupCap } from "@/lib/i18n/amount-format"
import { HouseholdPlan } from './HouseholdPlan'
import type { Household } from './household'
import { benefitWindow, itemDeadline } from '@/lib/prevention/reminder-dates'
import { validReminderDate } from '@/lib/prevention/input'
import { HashDisclosure } from '@/components/ui/HashDisclosure'
import { policyholderFlowCopy } from '@/lib/i18n/policyholder-flow'
import { useId, useState, useTransition } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { ArrowUpRight, Check, FileText, Leaf, ShieldCheck } from 'lucide-react'
import { useLanguage } from '@/contexts/LanguageContext'
import { PageContainer } from '@/components/ui/PageContainer'
import { AREAS, AREA_ORDER } from '@/lib/protection/domains'
import { formatDate } from '@/lib/i18n/format'
import { BARRIERS, type PreventionItem, type PreventionPolicy, type ProgressView, type ProgressChoice } from '@/lib/prevention/types'
import { savePreventionProgress, savePreventionCheckIn, deletePreventionData } from './prevention-actions'
import { setDailyNudgeOptIn } from './actions'
import { BenefitUseControls } from './BenefitUseControls'
import { ReviewLinks } from '../review/ReviewLinks'
import { PreventionPlan } from './PreventionPlan'
import { preventionPlan } from '@/lib/prevention/plan'
import { chooseNextStep, usageForItem } from '@/lib/prevention/personalization'
import type { BenefitUseView } from '@/lib/prevention/types'
import { revokeHealthShare } from './share-actions'
import type { loadPreventionHub } from '@/lib/prevention/service'

type Hub = Awaited<ReturnType<typeof loadPreventionHub>>
type Props = Hub & { household: Household; window: { min: string; max: string }; shares: Array<{ id: string }>; nudgePushOn: boolean | null }
const inputClass = 'mt-1 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground'

function isCheckup(item: PreventionItem) {
    return item.legacyCheckup || item.rules?.code === "annual_checkup"
}

function ProgressControls({ item, progress, window, personalized }: { item: PreventionItem; progress?: ProgressView; window: Props['window']; personalized: boolean }) {
    const { t, language } = useLanguage(); const copy = t.prevention
    const uid = useId()
    const canSchedule = window.min <= window.max
    const dateHint = canSchedule
        ? copy.dateRange.replace('{from}', formatDate(window.min, language)).replace('{to}', formatDate(window.max, language))
        : copy.noDates
    const [feedback, setFeedback] = useState("")
    const [knows, setKnows] = useState(progress?.knowsProcedure == null ? '' : String(progress.knowsProcedure))
    const [plannedFor, setPlannedFor] = useState(progress?.plannedFor ?? '')
    const [consent, setConsent] = useState(false)
    const [reminder, setReminder] = useState(Boolean(progress?.remindAt))
    const [date, setDate] = useState(progress?.remindAt ?? window.min)
    const afterPlan = !!(reminder && plannedFor && date > plannedFor)
    const invalid = afterPlan || (reminder && !validReminderDate(date, window)) || Boolean(plannedFor && !validReminderDate(plannedFor, window))
    const [barrier, setBarrier] = useState(progress?.barrier ?? '')
    const [helpful, setHelpful] = useState(progress?.helpful == null ? '' : String(progress.helpful))
    const [pending, start] = useTransition()
    const postpone = progress?.remindAt && new Date(Date.parse(progress.remindAt) + 86400000).toISOString().slice(0, 10)
    function save(choice: ProgressChoice, override?: string) {
        const sendOn = override ?? (reminder ? date : '')
        const scheduling = choice === 'later' || choice === 'planned'
        if (scheduling && invalid) return
        setFeedback("")
        start(async () => {
            try {
                const result = await savePreventionProgress({ policyId: item.policyId, itemKey: item.id, sourceVersion: item.sourceVersion,
                    choice, healthConsent: consent, ...(sendOn && scheduling ? { remindAt: sendOn } : {}),
                    ...(scheduling && plannedFor && !item.legacyCheckup ? { plannedFor } : {}),
                    ...(personalized ? { knowsProcedure: knows === '' ? null : knows === 'true' } : {}),
                    barrier: barrier || null, helpful: helpful === '' ? null : helpful === 'true' })
                if ('error' in result) toast.error(result.error === 'SOURCE_CHANGED' ? copy.changed : result.error === 'INVALID_DATE' ? dateHint : copy.failed)
                else {
                    if (!scheduling) { setReminder(false); setDate(window.min); setPlannedFor('') }
                    setConsent(false)
                    if (override) { setReminder(true); setDate(override) }
                    const message = scheduling && sendOn ? copy.reminderSaved.replace("{date}", formatDate(sendOn, language)) : copy.recorded
                    setFeedback(message)
                }
            } catch { toast.error(copy.failed) }
        })
    }
    const benefit = item.kind === "benefit"
    return <details className={item.origin === 'condition' ? "mt-3 min-w-0 rounded-xl bg-muted px-4 lg:mt-0" : benefit ? "mt-3 rounded-xl bg-primary-soft px-3 text-primary dark:bg-primary/10 dark:text-mint" : "mt-4 border-t border-border pt-3"}>
        <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-primary dark:text-mint">
            {copy.manageBenefit}
        </summary>
        <div className="space-y-4 pb-3 text-foreground">
            {item.healthRelated && <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 size-4 shrink-0" checked={consent} onChange={e => setConsent(e.target.checked)} />{copy.healthConsent}</label>}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" disabled={!canSchedule && !reminder} checked={reminder} onChange={e => { setReminder(e.target.checked); setFeedback("") }} />{copy.reminder}</label>
            {reminder && <label className="block text-sm" htmlFor={`${uid}-date`}>{copy.date}<input id={`${uid}-date`} type="date" className={inputClass} aria-describedby={`${uid}-range`} aria-invalid={afterPlan || !validReminderDate(date, window)} value={date} min={window.min} max={plannedFor && plannedFor < window.max ? plannedFor : window.max} onChange={e => { setDate(e.target.value); setFeedback("") }} /></label>}
            {!item.legacyCheckup && <div className="space-y-3">
                {personalized && item.kind === 'benefit' && <label className="block text-sm">{copy.knowsProcedure}<select className={inputClass} value={knows} onChange={e => setKnows(e.target.value)}><option value="">{copy.skip}</option><option value="true">{copy.yes}</option><option value="false">{copy.no}</option></select></label>}
                <label className="block text-sm" htmlFor={`${uid}-plan`}>{copy.plannedFor}<input id={`${uid}-plan`} type="date" className={inputClass} min={window.min} max={window.max} aria-describedby={`${uid}-range`} disabled={!canSchedule && !plannedFor} aria-invalid={Boolean(plannedFor && !validReminderDate(plannedFor, window))} value={plannedFor} onChange={e => setPlannedFor(e.target.value)} /></label><p className="text-caption text-muted-foreground">{copy.planNotReminder}</p>
            </div>}
            {(reminder || !canSchedule || !item.legacyCheckup) && (
                <p id={`${uid}-range`} role={invalid ? "alert" : undefined} className={invalid ? "text-sm text-status-danger" : "text-caption text-muted-foreground"}>{afterPlan ? copy.beforePlan : dateHint}</p>
            )}
            {feedback && <p role="status" className="text-sm font-semibold">{feedback}</p>}
            <div className="flex flex-wrap gap-2">
                {reminder && <button type="button" className="pw-primary-button" disabled={pending || invalid || (item.healthRelated && !consent)}
                    onClick={() => save(plannedFor || progress?.status === 'planned' ? 'planned' : 'later')}>{copy.saveReminder}</button>}
                {postpone && reminder && date === progress?.remindAt && validReminderDate(postpone, window) &&
                    (!plannedFor || postpone <= plannedFor) &&
                    <button type="button" className="pw-soft-button" disabled={pending || invalid || (item.healthRelated && !consent)}
                        onClick={() => save(plannedFor || progress?.status === 'planned' ? 'planned' : 'later', postpone)}>{copy.postpone}</button>}
                {canSchedule && !reminder && !plannedFor && progress?.status !== 'done' &&
                    <button type="button" className="pw-soft-button" disabled={pending || (item.healthRelated && !consent)}
                        onClick={() => save('later', window.min)}>{copy.snooze}</button>}
                {(['planned','done','later','dismissed'] as const).map(choice => {
                    const scheduling = choice === 'planned' || choice === 'later'
                    if (reminder && scheduling) return null
                    return <button key={choice} type="button" className={choice === 'planned' ? 'pw-primary-button' : 'pw-soft-button'}
                        disabled={pending || (item.healthRelated && !consent) || (invalid && scheduling)}
                        onClick={() => save(choice)}>{choice === 'planned' && progress?.remindAt && plannedFor ? copy.reminderOnly : copy[choice]}</button>
                })}
            </div>
            {progress && progress.status !== 'clear' && <button type="button" className="pw-soft-button" disabled={pending} onClick={() => save('clear')}>{progress.status === 'dismissed' || progress.status === 'done' ? copy.reopen : copy.clear}</button>}
            {!item.legacyCheckup && <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm">{copy.barrier}<select className={inputClass} value={barrier} onChange={e => setBarrier(e.target.value)}><option value="">{copy.skip}</option>{BARRIERS.map(b => <option value={b} key={b}>{copy.barriers[b]}</option>)}</select></label>
                <label className="text-sm">{copy.helpful}<select className={inputClass} value={helpful} onChange={e => setHelpful(e.target.value)}><option value="">{copy.skip}</option><option value="true">{copy.yes}</option><option value="false">{copy.no}</option></select></label>
            </div>}
            <p className="text-caption text-muted-foreground">{copy.noReminder} {copy.selfReport}</p>
        </div>
    </details>
}
function ItemCard({ item, paid, policy, progress, window, personalized, uses, today }: { item: PreventionItem; paid: boolean; policy: PreventionPolicy; progress?: ProgressView; window: Props['window']; personalized: boolean; uses: BenefitUseView[]; today: string }) {
    const { t, language } = useLanguage(); const copy = t.prevention; const flow = policyholderFlowCopy(language)
    const locale = language === 'en' ? 'en' : 'el'
    const label = item.title[locale] || item.title.en || item.title.el || copy.benefit
    const page = item.source?.verifiedPage ?? item.source?.page
    const historical = item.state === 'historical'
    const showCheckupSource = item.legacyCheckup && item.state === 'documented' && item.source?.verified && item.source.snippet
    const network = item.terms.find(term => term.key === 'network' && term.source?.verified)?.source?.snippet
    const stale = progress?.sourceVersion && progress.sourceVersion !== item.sourceVersion
    const condition = item.origin === 'condition'
    const description = item.description[locale] || item.description.en || item.description.el
    const controls = !historical && <ProgressControls key={item.sourceVersion} item={item} progress={stale && progress?.status !== 'dismissed' ? undefined : progress} window={benefitWindow(window, itemDeadline(policy.expires, item.dueOn), item.period)} personalized={personalized} />
    const checkup = !historical && isCheckup(item) && policy.items.find(i => i.state !== 'historical' && isCheckup(i))?.id === item.id
    return <article id={item.id} className={'pw-card pw-pad scroll-mt-24 [overflow-wrap:anywhere]' + (condition ? ' lg:grid lg:grid-cols-2 lg:items-start lg:gap-6' : '')} data-testid="prevention-item" data-fact="prevention.item" data-fact-subject={item.id}>
        <div className="min-w-0">
        <div id={checkup ? `checkup-${policy.id}` : undefined} className="flex scroll-mt-24 items-start gap-3">
            <span className="pw-card-chip shrink-0" aria-hidden="true">{item.kind === 'benefit' ? <FileText className="size-4" /> : item.kind === 'preparation' ? <ShieldCheck className="size-4" /> : <Leaf className="size-4" />}</span>
            <div className="min-w-0 flex-1">
                <h3 className="text-title font-semibold text-foreground">{label}</h3>
                <p className="mt-1 text-caption text-muted-foreground">{condition ? item.state === 'documented' ? copy.condition : copy.unconfirmedTerm : item.kind === 'benefit' ? copy.benefit : copy.suggested}</p>
                <Link href={`/wallet/${policy.id}`} className="mt-1 inline-block text-caption text-muted-foreground underline underline-offset-4">{policy.label}</Link>
            </div>
        </div>
        {description && <p className="mt-3 text-sm leading-relaxed">{description}</p>}
        {!historical && <div className="mt-2 text-sm text-muted-foreground">
            {!condition && <p>{item.kind === 'benefit' ? copy.whyBenefit : item.reason?.[locale]}</p>}
            <p className="mt-2 font-medium text-foreground">{item.dueOn ? copy.dueOn + ' · ' + formatDate(item.dueOn, locale) :
                item.period ? copy.deadline + ' · ' + formatDate(new Date(Date.parse(item.period.end) - 86400000).toISOString().slice(0,10), locale) :
                condition || item.kind === 'benefit' ? copy.noDue : copy.ownDate}</p>
            {policy.expires && <p>{copy.policyEnds} · {formatDate(policy.expires, locale)}</p>}
            {condition && <a className="inline-flex min-h-11 items-center underline" href={item.documentId ?
                '/api/v1/policies/' + encodeURIComponent(policy.id) + '/documents/' + encodeURIComponent(item.documentId) + (page ? '#page=' + page : '') :
                '/wallet/' + policy.id + '#documents'}>{copy.reviewSource}{page && ' · ' + copy.page.replace('{n}', String(page))}</a>}
            {item.origin === 'renewal' && <Link className="inline-flex min-h-11 items-center underline" href={paid ? '/review?view=cost#policy-' + policy.id : '/wallet/' + policy.id + '?section=dates#dates'}>{copy.renewalLink}</Link>}
        </div>}
        <div className="mt-3 flex flex-wrap gap-2">
            {item.kind === 'benefit' && <span className="inline-flex items-center rounded-full border border-border px-2.5 py-1 text-caption font-medium text-foreground">{copy[item.state]}</span>}
            {progress && (!stale || progress.status === 'dismissed') && progress.status !== 'clear' && <span className="inline-flex items-center rounded-full border border-border px-2.5 py-1 text-caption font-medium text-foreground">{progress.status === 'done' && <Check className="mr-1 size-3" aria-hidden="true" />}{copy[progress.status as ProgressChoice] ?? copy.planned}</span>}
        </div>
        {!stale && progress?.plannedFor && <p className="mt-2 text-sm font-medium">{copy.appointment} · {formatDate(progress.plannedFor, locale)}</p>}
        {!stale && progress?.remindAt && <p className="mt-2 text-caption text-muted-foreground">{copy.date}: {formatDate(progress.remindAt, locale)}</p>}
        {stale && <p className="mt-2 text-sm text-amber-800 dark:text-amber-300">{copy.changed}</p>}
        {item.kind === 'benefit' && <>
            <p className="mt-3 text-sm font-medium">{copy.cost[item.costType ?? 'not_stated']}</p>
            {showCheckupSource && (
                <div className="mt-3 rounded-xl bg-muted p-3 text-sm">
                    <p className="text-caption text-muted-foreground">{copy.source}</p>
                    <blockquote className="mt-1 break-words">{item.source?.snippet}</blockquote>
                    {network && <p className="mt-2 break-words"><strong>{copy.term.network}</strong> · {network}</p>}
                    <p className="mt-2 text-caption text-muted-foreground">{copy.ask}</p>
                </div>
            )}
            {item.rules?.usesPerPeriod && item.period && item.state === 'documented' && item.terms.some(term => term.key === 'frequency' && term.source?.verified && term.source.snippet?.match(/\d+/g)?.includes(String(item.rules?.usesPerPeriod))) && <div className="mt-3 rounded-xl bg-muted p-3 text-sm">
                <strong>{copy.usesLimit} · {item.rules.usesPerPeriod}</strong><p>{copy.unconfirmedLimit}</p>
            </div>}
            {controls}
            {(item.period || item.logPeriod) && <BenefitUseControls key={`${item.id}:${item.sourceVersion}`} item={item} uses={uses} today={today} sharedRestriction={policy.items.some(other => other.id !== item.id && other.rules && item.rules?.exclusiveWith?.includes(other.rules.code) && usageForItem(other, uses)?.status === 'used')} />}
            <dl className="mt-4 grid gap-3 text-sm">
                {([['beneficiaries', flow.beneficiary], ['frequency', flow.frequency], ['procedure', flow.procedure]] as const).map(([key, title]) => <div key={key}><dt className="font-medium">{title}</dt><dd className="mt-1 text-muted-foreground">{item.terms.find(term => term.key === key)?.value || flow.unknown}</dd></div>)}
            </dl>
                    {(item.contactPhone || item.contactUrl) && <div><p className="text-caption text-muted-foreground">{copy.contact}</p>{item.contactPhone && (/^[+\d\s().-]{3,30}$/.test(item.contactPhone) ? <a className="inline-flex min-h-11 items-center underline" href={`tel:${item.contactPhone.replace(/[^+\d]/g, '')}`}>{item.contactPhone}</a> : <p className="break-words">{item.contactPhone}</p>)}{item.contactUrl && <a href={item.contactUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{copy.external}</a>}</div>}
            <p className="mt-4 text-sm font-medium">{flow.question}</p><p className="mt-1 text-sm text-muted-foreground">{flow.benefitQuestion}</p>
            {!historical && <Link className="pw-primary-button mt-3 inline-flex" href={`/agent?benefit=${encodeURIComponent(item.id)}`}>{flow.draftTitle}</Link>}
            {item.activationUnconfirmed && <p className="mt-2 text-caption text-muted-foreground">{copy.activationUnknown}</p>}
            {!!item.issues?.length && <details className="mt-3"><summary className="cursor-pointer py-2 text-sm font-semibold">{copy.confirm}</summary><ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-muted-foreground">{item.issues.map(issue => <li key={issue}>{copy.issues[issue]}</li>)}</ul></details>}
            <details className="mt-3"><summary className="cursor-pointer py-2 text-sm font-semibold">{copy.terms}</summary>
                <div className="mt-2 space-y-4 text-sm">
                    {item.terms.length > 0 && <dl className="space-y-3">{item.terms.map(term => <div key={term.key}><dt className="text-caption text-muted-foreground">{copy.term[term.key as keyof typeof copy.term] ?? term.key}</dt><dd className="mt-0.5 whitespace-pre-wrap break-words">{term.key === "limitAmount" ? formatCheckupCap(term.value, locale) : term.value}</dd>{term.source?.snippet && <blockquote className="mt-1 border-l-2 border-border pl-3 text-caption text-muted-foreground">{term.source.snippet}</blockquote>}<p className="text-caption text-muted-foreground">{term.source?.verified ? copy.located : copy.unverified}</p>{term.evidence && <a className="text-caption underline" target="_blank" rel="noopener noreferrer" href={`/api/v1/policies/${encodeURIComponent(policy.id)}/documents/${encodeURIComponent(term.evidence.documentId)}${term.evidence.page ? `#page=${term.evidence.page}` : ''}`}>{copy.openDocument}{term.evidence.page ? ` · ${copy.page.replace('{n}', String(term.evidence.page))}` : ''}</a>}</div>)}</dl>}
                    <p className="text-muted-foreground">{copy.missingTerms}</p>
                    {!!item.conflicts?.length && <div className="space-y-3"><h4 className="font-semibold">{copy.conflicting}</h4>{item.conflicts.map((conflict, index) => <div key={index} className="border-t border-border pt-3"><p>{copy.term[conflict.field as keyof typeof copy.term] ?? copy.terms}</p>{([{ value: conflict.priorValue, ref: conflict.priorSource }, { value: conflict.currentValue, ref: conflict.currentSource }]).map((entry, n) => <p key={n} className="mt-1 break-words">{entry.value}{entry.ref && <a className="ml-2 underline" target="_blank" rel="noopener noreferrer" href={`/api/v1/policies/${encodeURIComponent(policy.id)}/documents/${encodeURIComponent(entry.ref.documentId)}${entry.ref.page ? `#page=${entry.ref.page}` : ''}`}>{copy.openDocument}{entry.ref.page ? ` · ${copy.page.replace('{n}', String(entry.ref.page))}` : ''}</a>}</p>)}</div>)}</div>}
                    {!!item.conditions?.length && <details><summary className="cursor-pointer py-2 font-semibold">{copy.extraConditions}</summary><ul className="list-disc space-y-3 pl-5">{item.conditions.map((condition, index) => <li key={index}>{condition.text}{condition.source && <a className="ml-2 underline" target="_blank" rel="noopener noreferrer" href={`/api/v1/policies/${encodeURIComponent(policy.id)}/documents/${encodeURIComponent(condition.source.documentId)}${condition.source.page ? `#page=${condition.source.page}` : ''}`}>{copy.openDocument}{condition.source.page ? ` · ${copy.page.replace('{n}', String(condition.source.page))}` : ''}</a>}</li>)}</ul></details>}
                    {item.source?.snippet ? <div><p className="text-caption text-muted-foreground">{copy.source}{page ? ` · ${copy.page.replace('{n}', String(page))}` : ''}</p><blockquote className="mt-2 border-l-2 border-primary pl-3 whitespace-pre-wrap break-words">{item.source.snippet}</blockquote><p className="mt-2 text-caption text-muted-foreground">{item.source.verified ? copy.located : copy.unverified}</p></div> : <p>{copy.sourceMissing}</p>}
                    <dl className="space-y-1 text-caption text-muted-foreground">{item.extractedAt && <div><dt className="inline">{copy.extracted}: </dt><dd className="inline">{formatDate(item.extractedAt, locale)}</dd></div>}{item.runId && <div><dt className="inline">{copy.run}: </dt><dd className="inline break-all">{item.runId}</dd></div>}{item.documentId && <div><dt className="inline">{copy.document}: </dt><dd className="inline break-all"><a href={`/api/v1/policies/${encodeURIComponent(policy.id)}/documents/${encodeURIComponent(item.documentId)}${page ? `#page=${page}` : ''}`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{copy.openDocument}</a></dd></div>}</dl>
                    {(!item.documentId || (!item.runId && !item.extractedAt)) && <p className="text-caption text-muted-foreground">{copy.sourceUnknown}</p>}
                    {item.healthRelated && <p className="text-muted-foreground">{copy.medical}</p>}

                </div>
            </details>
            <Link href={`/wallet/${policy.id}#documents`} className="pw-soft-button mt-3 inline-flex">{copy.inspect}<ArrowUpRight className="ml-1 size-4" aria-hidden="true" /></Link>
        </>}
        </div>
        {item.kind !== "benefit" && controls}

    </article>
}
function HabitCheckIn({ checkin }: { checkin: Props['checkin'] }) {
    const { t, language } = useLanguage(); const copy = t.prevention; const flow = policyholderFlowCopy(language)
    const [answers, setAnswers] = useState<Record<string, unknown>>(checkin?.answers ?? {})
    const [consent, setConsent] = useState(false); const [pending, start] = useTransition()
    const set = (key: string, value: unknown) => setAnswers(old => { const next = { ...old }; if (value === '') delete next[key]; else next[key] = value; return next })
    return <details className="pw-card pw-pad"><summary className="cursor-pointer text-title font-semibold">{copy.checkin}</summary>
        <p className="mt-3 text-sm text-muted-foreground">{copy.checkinNote}</p>
        {checkin && <p className="mt-2 text-caption text-muted-foreground">{copy.lastSaved.replace('{date}', formatDate(checkin.createdAt, language))}</p>}
        <form className="mt-4 space-y-4" onSubmit={e => { e.preventDefault(); start(async () => { try { const res = await savePreventionCheckIn({ consent, answers }); if ('error' in res) toast.error(copy.failed); else toast.success(copy.recorded) } catch { toast.error(copy.failed) } }) }}>
            <div className="grid gap-4 sm:grid-cols-2">{(['activityDays', 'activityMinutes'] as const).map(key => <label key={key} className="text-sm">{copy[key]}<input type="number" inputMode="numeric" min={0} max={key === 'activityDays' ? 7 : 10080} className={inputClass} value={answers[key] as number ?? ''} onChange={e => set(key, e.target.value === '' ? '' : Number(e.target.value))} /></label>)}</div>
            <label className="block text-sm">{copy.smoking}<select className={inputClass} value={answers.smoking as string ?? ''} onChange={e => set('smoking', e.target.value)}><option value="">{copy.skip}</option>{Object.entries(copy.smokingValues).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={answers.smokingSupport === true} onChange={e => set('smokingSupport', e.target.checked)} />{copy.support}</label>
            {answers.smokingSupport === true && <a className="block text-sm underline" href="https://www.who.int/news-room/questions-and-answers/item/tobacco-health-benefits-of-smoking-cessation" target="_blank" rel="noopener noreferrer">{copy.supportLink}</a>}
            <label className="block text-sm">{copy.bp}<select className={inputClass} value={answers.bloodPressure as string ?? ''} onChange={e => set('bloodPressure', e.target.value)}><option value="">{copy.skip}</option>{Object.entries(copy.bpValues).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            <label className="flex items-start gap-2 text-sm"><input className="mt-1 size-4 shrink-0" type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />{copy.checkinConsent}</label>
            <button type="submit" className="pw-primary-button" disabled={pending || !consent || Object.keys(answers).length === 0}>{copy.save}</button>
        </form>
    </details>
}
/** Each reason is said once, over the policies it is true of, not once per policy. */
function WithoutBenefits({ policies }: { policies: Hub['policies'] }) {
    const { t } = useLanguage(); const copy = t.prevention
    const groups = new Map<string, Hub['policies']>()
    for (const p of policies) {
        const reason = p.upcoming ? t.policyStatus.upcoming : p.sourceChanged ? copy.changed : copy.none
        groups.set(reason, [...(groups.get(reason) ?? []), p])
    }
    if (!groups.size) return null
    return <div className="pw-card pw-pad space-y-5">{[...groups].map(([reason, held]) => <div key={reason}>
        <p className="text-sm text-muted-foreground">{reason}</p>
        <ul className="mt-1 grid gap-x-6 sm:grid-cols-2">{held.map(p => <li key={p.id}>
            <Link className="flex min-h-11 items-center text-sm font-medium text-foreground underline-offset-4 hover:underline" href={`/wallet/${p.id}`}>{p.label}</Link>
        </li>)}</ul>
    </div>)}</div>
}

export function PreventionHubClient({ policies, household, actions, progress, checkin, window, shares, nudgePushOn, personalized, uses, today, legacyUsageUnknown }: Props) {
    const { t, language } = useLanguage(); const copy = t.prevention; const flow = policyholderFlowCopy(language)
    const locale = language === 'en' ? 'en' : 'el'
    const [view, setView] = useState<'domain' | 'policy'>('domain'); const [domain, setDomain] = useState('all')
    const [pending, start] = useTransition()
    const progressById = new Map(progress.map(p => [p.itemKey, p]))
    const historyItems = policies.flatMap(p => p.items).filter(i => i.state === "historical")
    const allItems = policies.flatMap(p => p.items).filter(i => i.state !== "historical")
    const visible = (item: PreventionItem) => domain === 'all' || item.domains.includes(domain as any)
    const domains = AREA_ORDER.filter(d => policies.some(p => p.domains.includes(d)))
    const overview = preventionPlan([...allItems, ...actions].filter(i => view === 'policy' || visible(i)), policies, progress, uses, today)
    const next = overview.plan[0]?.item
    const recommendation = personalized && next ? chooseNextStep([next], progress, uses) : null
    const actionGroups = new Map<string, PreventionItem[]>()
    const selectedActions = actions.filter(i => view === 'policy' || visible(i))
    const requirements = selectedActions.filter(i => i.origin === 'condition')
    for (const item of selectedActions.filter(i => i.origin !== 'condition')) {
        const key = `${item.kind}:${item.title.en}`
        actionGroups.set(key, [...(actionGroups.get(key) ?? []), item])
    }
    const policyMap = new Map(policies.map(p => [p.id, p]))
    const render = (item: PreventionItem) => <ItemCard paid={household.paid} key={item.id} item={item} policy={policyMap.get(item.policyId)!} progress={progressById.get(item.id)} window={window} personalized={personalized} uses={uses} today={today} />
    return <PageContainer width="wide" className="space-y-6 py-6 lg:py-8 [&_.pw-soft-button]:max-w-full [&_.pw-soft-button]:whitespace-normal [&_.pw-primary-button]:whitespace-normal">
        <header><h1 className="pw-holder-title">{copy.title}</h1><p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">{copy.intro}</p></header>
        {[allItems.length, requirements.length, actionGroups.size, household.family || household.appointments.length].filter(Boolean).length > 1 && <nav className="grid grid-cols-2 gap-2 text-center text-sm sm:flex sm:flex-wrap" aria-label={copy.title}>
            {allItems.length > 0 && <a className="pw-soft-button min-w-0 whitespace-normal px-2 py-1 leading-snug sm:px-4" href="#benefit-tracker">{copy.tracker}</a>}
            {!!requirements.length && <a className="pw-soft-button min-w-0 whitespace-normal px-2 py-1 leading-snug sm:px-4" href="#policy-conditions">{copy.conditionsHeading}</a>}
            {!!actionGroups.size && <a className="pw-soft-button min-w-0 whitespace-normal px-2 py-1 leading-snug sm:px-4" href="#optional-actions">{copy.personalSteps}</a>}
            {(household.family || !!household.appointments.length) && <a className="pw-soft-button min-w-0 whitespace-normal px-2 py-1 leading-snug sm:px-4" href="#household-plan">{copy.household}</a>}
        </nav>}
        <div className="grid items-start gap-5 lg:grid-cols-2">
            {policies.length > 0 && <PreventionPlan key={view + domain} {...overview} />}
            <HouseholdPlan household={household} policies={policies} resetFilter={() => setDomain('all')} />
        </div>
        {!!requirements.length && <section id="policy-conditions" className="scroll-mt-24 space-y-3">
            <h2 className="text-body-lg font-semibold tracking-tight">{copy.conditionsHeading}</h2>
            <div className="space-y-4">{requirements.map(render)}</div>
        </section>}
        <ReviewLinks lang={locale} />
        {recommendation && next && <details className="pw-card pw-pad">
            <summary className="cursor-pointer text-sm font-semibold">{copy.why} · {next.title[locale]}</summary>
            <dl className="mt-4 space-y-3 text-sm">{recommendation.reason !== "planned" && <div><dt className="font-semibold">{copy.why}</dt><dd className="mt-1">{copy.reason[recommendation.reason]}</dd></div>}<div><dt className="font-semibold">{copy.known}</dt><dd className="mt-1">{next.description[locale]}</dd></div>{next.kind === 'benefit' && <div><dt className="font-semibold">{copy.confirm}</dt><dd className="mt-1">{copy.ask}</dd></div>}{recommendation.progress?.barrier && <div><dt className="font-semibold">{copy.barrier}</dt><dd className="mt-1">{copy.assistance[recommendation.progress.barrier as keyof typeof copy.assistance]}</dd></div>}</dl>
        </details>}
        {legacyUsageUnknown && <p className="text-sm text-muted-foreground">{copy.legacyUnknown}</p>}
        <section id="benefit" aria-labelledby="benefits-heading" className="scroll-mt-24">
            <h2 id="benefits-heading" className="text-body-lg font-semibold tracking-tight">{copy.benefits}</h2>
            {policies.length === 0 ? <div className="pw-card pw-pad mt-4"><p className="text-sm text-muted-foreground">{copy.noPolicies}</p><Link href="/wallet/add" className="pw-primary-button mt-4 inline-flex">{copy.add}</Link></div> : <>
                <div className="mt-4 flex flex-wrap items-end justify-between gap-3"><div className="pw-segmented" role="group" aria-label={copy.filter}>{(['domain','policy'] as const).map(v => <button type="button" key={v} aria-pressed={view === v} className="pw-segment min-h-11" onClick={() => setView(v)}>{v === 'domain' ? copy.byDomain : copy.byPolicy}</button>)}</div>
                    {view === 'domain' && <label className="min-w-0 text-caption text-muted-foreground">{copy.filter}<select className={inputClass} value={domain} onChange={e => setDomain(e.target.value)}><option value="all">{copy.all}</option>{domains.map(d => <option value={d} key={d}>{AREAS[d].label[locale]}</option>)}</select></label>}
                </div>
                <div className="mt-4 space-y-6">{view === 'domain' ? <>
                    {(domain === 'all' ? domains : domains.filter(d => d === domain)).map(d => {
                        // A multi-domain benefit is shown once in the all-domains view; filtering still finds it in each domain.
                        const items = allItems.filter(i => i.domains.includes(d) && (domain !== 'all' || i.domains[0] === d))
                        if (!items.length) return null
                        return <section key={d}><h3 className="mb-3 text-sm font-semibold">{AREAS[d].label[locale]}</h3><div className="grid items-start gap-4 lg:grid-cols-2">{items.map(render)}</div></section>
                    })}

                    <WithoutBenefits policies={policies.filter(p => !p.historical && p.items.length === 0 && (domain === 'all' || p.domains.includes(domain as any)))} />
                </> : <>{policies.filter(p => !p.historical && p.items.length > 0).map(p => <section key={p.id}><h3 className="mb-1 text-sm font-semibold">{p.label}</h3><p className="mb-3 text-caption text-muted-foreground">{p.domains.map(d => AREAS[d].label[locale]).join(' · ')}</p><div className="space-y-3">{p.items.map(render)}</div></section>)}
                    <WithoutBenefits policies={policies.filter(p => !p.historical && p.items.length === 0)} />
                </>}</div>
                {!allItems.length && policies.every(p => p.historical) && <p className="mt-4 text-sm text-muted-foreground">{flow.noCurrentBenefits}</p>}
                {!!historyItems.length && <div className="mt-6"><HashDisclosure id="historical-benefits" summary={`${flow.history} (${historyItems.length})`}><div className="space-y-3">{historyItems.filter(i => view === 'policy' || visible(i)).map(render)}</div></HashDisclosure></div>}
            </>}
        </section>
        <HashDisclosure id="optional-actions" summary={flow.optionalSteps}><section aria-labelledby="habits-heading"><h2 id="habits-heading" className="sr-only">{copy.habits}</h2><p className="mt-2 text-sm text-muted-foreground">{copy.habitsNote}</p><div className="mt-4 grid items-start gap-4 lg:grid-cols-2">{[...actionGroups.values()].sort((a,b) => a.length - b.length).map((items, index) => items.length === 1 ? render(items[0]) : <HashDisclosure key={items[0].id} id={`action-group-${index}`} summary={`${items[0].title[locale]} (${items.length})`}><div className="space-y-3">{items.map(render)}</div></HashDisclosure>)}</div>{!actionGroups.size && <p className="mt-3 text-sm text-muted-foreground">{copy.noActions}</p>}</section></HashDisclosure>
        <HabitCheckIn key={checkin?.createdAt ?? 'empty'} checkin={checkin} />
        <details className="border-t border-border pt-5"><summary className="cursor-pointer text-sm font-semibold">{copy.privacy}</summary><p className="mt-3 text-sm text-muted-foreground">{copy.retired}</p>{nudgePushOn !== null && <label className="mt-4 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 size-4 shrink-0" checked={nudgePushOn} disabled={pending} onChange={e => { const on = e.target.checked; start(async () => { try { await setDailyNudgeOptIn(on); toast.success(copy.recorded) } catch { toast.error(copy.failed) } }) }} /><span>{copy.healthReminders}<span className="mt-1 block text-caption text-muted-foreground">{copy.healthRemindersNote}</span></span></label>}<div className="mt-4 flex flex-wrap gap-2"><Link href="/account/privacy" className="pw-soft-button">{copy.export}</Link><button type="button" className="pw-soft-button" disabled={pending} onClick={() => { if (globalThis.confirm(copy.eraseConfirm)) start(async () => { try { await deletePreventionData(); toast.success(copy.deleted) } catch { toast.error(copy.failed) } }) }}>{copy.erase}</button></div>
            {shares.length > 0 && <div className="mt-4"><p className="text-sm font-semibold">{copy.shares}</p>{shares.map((s, index) => <button key={s.id} type="button" className="pw-soft-button mt-2 mr-2" disabled={pending} onClick={() => start(async () => { const res = await revokeHealthShare(s.id); if ('error' in res) toast.error(copy.failed); else toast.success(copy.recorded) })}>{copy.revoke} {index + 1}</button>)}</div>}
        </details>
    </PageContainer>
}
