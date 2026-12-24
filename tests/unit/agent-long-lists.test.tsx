import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { el as translations } from '@/lib/i18n/translations/el'

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ language: 'el', t: translations }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
const sendBatchRenewalReminder = vi.hoisted(() => vi.fn(async (ids: string[]) => ({ success: true, sent: ids.length, skipped: 0 })))
vi.mock('@/app/(protected)/renewals/actions', () => ({ sendBatchRenewalReminder, updateRenewalOutcome: vi.fn() }))
vi.mock('@/app/(protected)/tasks/taskActions', () => ({ createSelfTask: vi.fn(), updateTaskStatus: vi.fn() }))

import { ActionQueueCard } from '@/components/agent/ActionQueueCard'
import { ContactLink, telHref } from '@/components/agent/ContactLink'
import { TasksClient } from '@/components/tasks/TasksClient'
import { RenewalsClient } from '@/app/(protected)/renewals/RenewalsClient'
import { AdvisorBookView } from '@/components/risk-dna/AdvisorBookView'
import { findingsProvenanceLine } from '@/lib/gaps/findings-provenance'

const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString()

const renewal = (i: number) => ({
    id: `r${i}`, policyId: `p${i}`, policyNumber: `7000${i}`, insurerName: 'Allianz', lineOfBusiness: 'motor',
    premiumAmount: 100, premiumCurrency: 'EUR', customerName: `Πελάτης ${i}`, customerId: `c${i}`,
    customerPhone: '+30 691 000 0000', customerEmail: null, policyEndDate: day(10), daysBeforeExpiry: 10,
    status: 'pending', outcome: null, outcomeNotes: null, outcomeAt: null, lastReminderAt: null, createdAt: day(-1),
    readiness: { ready: true, missing: [] },
})
const stats = { total: 40, pending: 40, overdue: 0, completedThisMonth: 0, lapsedThisMonth: 0, expiringThisWeek: 0, expiringThisMonth: 0, premiumAtRisk: [] }

describe('renewals: a long list, and who a reminder goes to', () => {
    it('ticks only the clients on screen, never the ones further down the list', async () => {
        const { container } = render(<RenewalsClient initialRenewals={Array.from({ length: 40 }, (_, i) => renewal(i))} stats={stats} canRemind />)
        expect(container.querySelectorAll('tbody tr')).toHaveLength(25)
        fireEvent.click(screen.getByRole('checkbox', { name: 'Επιλογή όλων όσοι μπορούν να λάβουν υπενθύμιση' }))
        expect(screen.getByText('Επιλεγμένα: 25')).toBeVisible()
    })
    it('counts each tab over the whole list', () => {
        render(<RenewalsClient initialRenewals={Array.from({ length: 40 }, (_, i) => renewal(i))} stats={stats} />)
        expect(screen.getByRole('button', { name: /Εκκρεμεί\s*40/ })).toBeVisible()
    })
})

describe('tasks are read by when they are due', () => {
    const task = (id: string, dueDate?: string) => ({ id, source: 'task' as const, type: 'reminder' as const, title: `Εργασία ${id}`, priority: 'low' as const, createdAt: day(-9), dueDate })
    it('groups late, today, this week, later and undated, in that order', () => {
        render(<TasksClient actionItems={[task('e'), task('d', day(40)), task('c', day(3)), task('b', day(0)), task('a', day(-3))]} />)
        const list = screen.getByRole('region', { name: translations.tasks.actionRequired })
        expect(within(list).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
            'Εκπρόθεσμες1', 'Σήμερα1', 'Επόμενες 7 ημέρες1', 'Αργότερα1', 'Χωρίς προθεσμία1',
        ])
    })
    it('a heading counts the whole group, not the rows drawn so far', () => {
        render(<TasksClient actionItems={Array.from({ length: 30 }, (_, i) => task(String(i), day(-3)))} />)
        expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Εκπρόθεσμες30')
        expect(screen.getByRole('status')).toHaveTextContent('25 από 30')
    })
})

describe('a row says who it is about and how to reach them', () => {
    it('the work queue leads with the client, and calls them', () => {
        render(<ActionQueueCard hasClients onAction={vi.fn()} items={[{
            id: 'task-1', type: 'follow_up', clientId: '', clientName: '', description: 'Μαρία Δοκιμή · Αυτοκίνητο', dueDate: day(-1),
            urgency: 'high', oneTapAction: 'open_task', taskId: '1', href: '/customers/c/policy/p', clientPhone: '6910000000',
        }]} />)
        expect(screen.getByText('Μαρία Δοκιμή · Αυτοκίνητο').className).toContain('font-semibold')
        expect(screen.getByRole('link', { name: 'Κλήση πελάτη: Μαρία Δοκιμή · Αυτοκίνητο' })).toHaveAttribute('href', 'tel:6910000000')
    })
    it('dials digits, falls back to email, and never offers the placeholder address', () => {
        expect(telHref('+30 (691) 000-0000')).toBe('tel:+306910000000')
        const { container, rerender } = render(<ContactLink name="Α" email="a@example.test" />)
        expect(screen.getByRole('link')).toHaveAttribute('href', 'mailto:a@example.test')
        rerender(<ContactLink name="Α" email="noemail+123456783@customers.policywallet.invalid" />)
        expect(container).toBeEmptyDOMElement()
    })
})

it('the portfolio review says a sentence shared by every client once', () => {
    const same = { el: 'Κοινή εξήγηση', en: 'Shared' }
    const home = (userId: string, next: string) => ({ userId, name: userId, impact: 1, factors: { exposure: 1 }, whatChanged: null, whyItMatters: same, nextAction: { el: next, en: next }, confidence: 'low' as const, healthIndex: null, dependantCount: 0 })
    render(<AdvisorBookView language="el" totalCustomers={2} truncated={false} households={[home('Α', 'πρώτο'), home('Β', 'δεύτερο')]}
        overview={{ householdCount: 2, peopleCovered: 2, urgentHouseholds: 0, openAreas: 0, unknownHouseholds: 0, medianHealth: null, whatChanged: null, whyItMatters: same, nextAction: same }} />)
    expect(screen.getAllByText('Κοινή εξήγηση')).toHaveLength(1)
    expect(screen.getByText('πρώτο')).toBeVisible()
    expect(screen.getByText('δεύτερο')).toBeVisible()
})

it('an analysis with no recorded date reads as Greek', () => {
    const p = { state: 'current', findingsAt: null, latestAttemptAt: null, findingsRunId: 'r', findingCount: 1 } as never
    expect(findingsProvenanceLine(p, translations.gapProvenance as never, 'el').text).toBe('Ευρήματα από την ανάλυση άγνωστης ημερομηνίας.')
})
