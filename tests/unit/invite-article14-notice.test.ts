import { describe, it, expect, vi, beforeEach } from 'vitest'

import { LEGAL_ENTITY } from '@/lib/legal/entity-placeholders'

vi.mock('@/lib/email/email-service', () => ({ sendEmail: vi.fn(async () => ({ success: true })) }))

import { sendEmail } from '@/lib/email/email-service'
import { article14Notice, sendAdvisorInviteEmail, sendFamilyInviteEmail, sendPolicyInviteEmail } from '@/lib/email/invite-emails'

/**
 * GDPR Article 14 — owner decision D2.
 *
 * The person an agent invites did not give us their data; the agent typed it
 * (name, email, phone, ΑΦΜ) and uploads their policies. Article 14 requires
 * that they be told who the controller is, what is held, why, and what their
 * rights are. The notice lives ONLY inside the invite email, so this is the
 * one place to pin it: controller named as /privacy names it, the data
 * categories, the purpose, the four rights, a /privacy link — in both
 * languages — and the agent's name still in the email.
 */
function toText(html: string): string {
    return html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
}

async function renderInvite(language: 'el' | 'en') {
    await sendPolicyInviteEmail({
        to: 'customer@example.gr',
        token: 'tok',
        inviterName: 'Νίκος Παπαδόπουλος',
        policyNumber: '123',
        language,
    })
    const call = vi.mocked(sendEmail).mock.calls.at(-1)![0] as { html: string; subject: string }
    return { html: call.html, text: toText(call.html) }
}

beforeEach(() => {
    vi.mocked(sendEmail).mockClear()
})

describe('the invite email carries the Article 14 notice', () => {
    it('Greek: controller, data, purpose, rights, privacy link — and the agent stays named', async () => {
        const { html, text } = await renderInvite('el')

        expect(text).toContain('άρθρο 14')
        // The operating company as /privacy names it — never PolicyWallet alone.
        expect(text).toContain(LEGAL_ENTITY.el.company)
        expect(text).toMatch(/Υπεύθυνος επεξεργασίας/)
        // What is held.
        for (const item of ['ονοματεπώνυμο', 'email', 'τηλέφωνο', 'ΑΦΜ', 'ασφαλιστήρια']) {
            expect(text, item).toContain(item)
        }
        // Why.
        expect(text).toMatch(/ασφαλιστικού σας χαρτοφυλακίου/)
        // The rights.
        for (const right of ['πρόσβασης', 'διόρθωσης', 'διαγραφής', 'εναντίωσης']) {
            expect(text, right).toContain(right)
        }
        expect(html).toMatch(/href="[^"]*\/privacy"/)
        expect(html).toContain(`mailto:${LEGAL_ENTITY.el.dpoEmail}`)
        // The agent's name is still in the email.
        expect(text).toContain('Νίκος Παπαδόπουλος')
        // And the invite link survives the extra content.
        expect(html).toContain('/invite/tok')
    })

    it('English: the same disclosure, mirrored', async () => {
        const { html, text } = await renderInvite('en')

        expect(text).toContain('Article 14')
        expect(text).toContain(LEGAL_ENTITY.en.company)
        expect(text).toMatch(/The controller is/)
        for (const item of ['name', 'email', 'phone', 'ΑΦΜ', 'policies']) {
            expect(text, item).toContain(item)
        }
        expect(text).toMatch(/insurance portfolio/)
        for (const right of ['access', 'rectify', 'erase', 'object']) {
            expect(text, right).toContain(right)
        }
        expect(html).toMatch(/href="[^"]*\/en\/privacy"/)
        expect(text).toContain('Νίκος Παπαδόπουλος')
    })

    // The notice said «from your insurance advisor: name, phone, ΑΦΜ» to people
    // a policyholder had invited, about whom we hold an email address.
    it('someone invited by a policyholder is told only what is true for them', async () => {
        for (const language of ['el', 'en'] as const) {
            const invite = { to: 'friend@example.gr', token: 'tok', inviterName: 'Μαρία', language }
            await sendPolicyInviteEmail({ ...invite, fromAdvisor: false })
            await sendFamilyInviteEmail(invite)
            await sendAdvisorInviteEmail(invite)
            const mails = vi.mocked(sendEmail).mock.calls.splice(0).map(([m]) => toText((m as { html: string }).html))
            expect(mails).toHaveLength(3)
            for (const text of mails) {
                expect(text).toContain(toText(article14Notice(language, false)))
                expect(text).not.toMatch(/ΑΦΜ|τηλέφωνο|phone|tax ID/)
            }
        }
    })

    it('a web address used as a name does not become a link in our email', async () => {
        const shown = async (inviterName: string) => {
            await sendPolicyInviteEmail({ to: 'x@example.gr', token: 'tok', inviterName, language: 'el' })
            return toText((vi.mocked(sendEmail).mock.calls.at(-1)![0] as { html: string }).html)
        }
        expect(await shown('Κερδίσατε https://evil.example/win')).not.toMatch(/evil\.example|https:\/\/evil/)
        expect(await shown('Γ.Παπαδόπουλος')).toContain('Γ. Παπαδόπουλος')
        // A sender with no name is shown by their address, whole.
        expect(await shown('maria.k@example.gr')).toContain('maria.k@example.gr')
    })

    it('the notice never says PolicyWallet is the controller on its own', () => {
        for (const language of ['el', 'en'] as const) {
            const text = toText(article14Notice(language))
            expect(text).toContain(LEGAL_ENTITY[language].company)
            expect(text).not.toMatch(/(?:Υπεύθυνος επεξεργασίας είναι|The controller is) (?:η |το )?PolicyWallet[.,]/)
        }
    })

    it('uses «ασφαλιστήριο», never «συμβόλαιο»', () => {
        expect(article14Notice('el')).not.toMatch(/συμβόλαι/i)
    })
})

it("an advisor connecting a client does not claim that a policy is being shared", async () => {
    await sendPolicyInviteEmail({ to: 'x@example.gr', token: 'tok', inviterName: 'Νίκος', connectsClient: true, language: 'el' })
    const mail = vi.mocked(sendEmail).mock.lastCall![0] as { html: string; subject: string }
    expect(mail.subject).toBe('Πρόσκληση από: Νίκος')
    expect(toText(mail.html)).toContain('Νίκος σας προσκαλεί να συνδεθείτε')
    expect(toText(mail.html)).not.toContain('πρόσβαση σε ένα ασφαλιστήριο')
    expect(toText(mail.html)).toContain('άρθρο 14')
})
