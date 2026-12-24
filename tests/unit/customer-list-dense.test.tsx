import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { LanguageProvider } from '@/contexts/LanguageContext'
import { TranslationsProvider } from '@/contexts/TranslationsProvider'
import { CustomerList } from '@/components/agent/CustomerList'

vi.mock('next/navigation', () => ({
    usePathname: () => '/customers',
    useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

function makeCustomers(n: number) {
    return Array.from({ length: n }, (_, i) => ({
        id: `c${i}`,
        name: `Πελάτης${i}`,
        surname: `Επώνυμο${i}`,
        email: `client${i}@example.com`,
        phone: `+3069000${String(i).padStart(5, '0')}`,
        policyCount: i % 5,
        activationStatus: i % 2 ? 'activated' : 'invited',
        lastInteractionDate: new Date().toISOString(),
        openGapsCount: i % 3,
        intelligence: { recommendedAction: 'check_in', nextRenewalDate: null, consentStatus: 'granted' },
    })) as any
}

/**
 * The agent customer list draws each row twice, since the table and the card
 * grid both sit in the DOM behind responsive `hidden`. It used to draw the whole
 * book: 160 clients were 1.4 MB of page. It now draws a step at a time, says how
 * much of the book is on screen, and reaches every client.
 */
describe('CustomerList — dense data', () => {
    it('renders 500 clients without falling over', () => {
        const t0 = performance.now()
        const { container } = render(
            <LanguageProvider>
                <TranslationsProvider>
                    <CustomerList customers={makeCustomers(500)} onCustomerClick={vi.fn()} />
                </TranslationsProvider>
            </LanguageProvider>
        )
        const ms = performance.now() - t0
        // jsdom is much slower than a real browser; this is a generous ceiling
        // whose job is to catch a pathological regression, not to benchmark.
        expect(ms, `render of 500 clients took ${Math.round(ms)}ms`).toBeLessThan(5000)
        expect(container.querySelectorAll('tbody tr')).toHaveLength(25)
        expect(screen.getByRole('status')).toHaveTextContent('25 από 500')
    })

    it('reaches every client, and a search looks through the whole book', () => {
        const { container } = render(
            <LanguageProvider>
                <TranslationsProvider>
                    <CustomerList customers={makeCustomers(60)} onCustomerClick={vi.fn()} />
                </TranslationsProvider>
            </LanguageProvider>
        )
        const more = () => screen.getByRole('button', { name: /Εμφάνιση \d+ ακόμη/ })
        fireEvent.click(more())
        expect(container.querySelectorAll('tbody tr')).toHaveLength(50)
        expect(more()).toHaveTextContent('Εμφάνιση 10 ακόμη')
        fireEvent.click(more())
        expect(container.querySelectorAll('tbody tr')).toHaveLength(60)
        expect(screen.queryByRole('button', { name: /ακόμη/ })).toBeNull()

        fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'client59@' } })
        expect(container.querySelectorAll('tbody tr')).toHaveLength(1)
    })
})
