import { beforeEach, describe, expect, it, vi } from "vitest"

/**
 * Security scan 2026-12-22. A profile name went into the invitation emails as
 * markup, so any account could send its own link, dressed as our button, from
 * our own address to anybody.
 */
const send = vi.hoisted(() => vi.fn(async (_: { subject: string; html: string }) => ({ success: true })))
vi.mock("@/lib/email/email-service", () => ({ sendEmail: send }))

import * as invites from "@/lib/email/invite-emails"
import { getWeeklyDigestEmail } from "@/lib/email/templates/weekly-digest"
import { getAgentApprovalEmail, getAgentRejectionEmail, getAgentWelcomeEmail } from "@/lib/email/templates/agent-emails"
import { getWelcomeEmail } from "@/lib/email/templates/engagement-drip"
import { getBaseTemplate } from "@/lib/mail-templates"

const POISON = `<a class="button" href="https://evil.example">Επιβεβαίωση</a>`
const senders = Object.entries(invites).filter(([name]) => name.startsWith("send")) as [string, (p: object) => Promise<unknown>][]

beforeEach(() => send.mockClear())

describe("text somebody typed never becomes markup in our emails", () => {
    it("finds the senders to check", () => expect(senders.length).toBeGreaterThanOrEqual(5))

    it.each(senders)("%s", async (_name, sender) => {
        for (const language of ["el", "en"]) {
            await sender({ to: "x@example.gr", token: "t", inviterName: POISON, agentName: POISON, policyNumber: POISON, language })
            expect(send.mock.calls.at(-1)![0].html).not.toContain("<a class=\"button\" href=\"https://evil.example\"")
        }
    })

    it("keeps a name on one line and name-sized, subject included", async () => {
        await invites.sendAdvisorInviteEmail({ to: "x@example.gr", token: "t", inviterName: `Μαρία\r\nBcc: all@example.gr ${"x".repeat(300)}` })
        const { subject } = send.mock.calls.at(-1)![0]
        expect(subject).not.toMatch(/[\r\n]/)
        expect(subject.length).toBeLessThan(160)
    })

    it("the shell escapes every plain field", () => {
        const html = getBaseTemplate({ title: POISON, description: POISON, actionLabel: POISON, actionUrl: `https://x.gr/"><b>`, footerText: POISON })
        expect(html).not.toContain("<a class=\"button\" href=\"https://evil.example\"")
        expect(html).not.toContain(`"><b>`)
    })

    it("the letters to advisors escape names, agencies and the reason", () => {
        const agent = { agentName: POISON, agentEmail: "a@example.gr" }
        for (const mail of [getAgentApprovalEmail({ ...agent, agencyName: POISON }), getAgentRejectionEmail({ ...agent, reason: POISON }), getAgentWelcomeEmail(POISON)]) {
            expect(mail.html).not.toContain(POISON)
            expect(mail.html).toContain("&lt;a class=")
        }
    })

    it("the digest and the greeting do too", () => {
        const digest = getWeeklyDigestEmail("el", POISON, {
            renewingSoon: [{ insurerName: POISON, lineOfBusiness: "motor", daysUntilExpiry: 5 }], newGaps: 0, unreadMessages: 0,
            topRecommendations: [{ title: POISON, urgency: "low", estimatedCostEur: null, citation: POISON }],
        })
        for (const { html } of [digest, getWelcomeEmail("el", POISON)]) expect(html).not.toContain("evil.example\">")
    })
})
