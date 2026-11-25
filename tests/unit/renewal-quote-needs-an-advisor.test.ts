/**
 * «Ζητήστε προσφορά ανανέωσης» is offered only where it reaches someone —
 * journeys audit 2026-11-25, B3.
 *
 * The button rendered for every owner. With no advisor able to see the policy
 * the request was logged and went nowhere, and the toast told the person to
 * share the policy (a Family feature) to get a quote. The upload success
 * screen's «Κοινοποίηση σε σύμβουλο» had the same dead end. Now:
 *   - the policy page offers the quote only when an advisor can SEE the policy
 *     (`relationshipId`, which page.tsx resolves with resolvePolicyAdvisors —
 *     the send side's own rule), and otherwise the head's one action is
 *     «Συνδέστε τον σύμβουλό σας» → /agent;
 *   - /wallet/add offers «share with your advisor» only to someone with a live
 *     relationship, and «connect your advisor» otherwise.
 */
import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import { resolvePrimaryAction, type Attention } from "@/lib/wallet/policy-attention"
import { el } from "@/lib/i18n/translations/el"
import { en } from "@/lib/i18n/translations/en"

const expiring = { kind: "expiring", target: "dates" } as unknown as Attention
const expired = { kind: "expired", target: "dates" } as unknown as Attention

describe("the head's one action for an expiring policy", () => {
    it("is the quote when an advisor can see the policy", () => {
        expect(resolvePrimaryAction({ attention: expiring, hasDocument: true, canRequestQuote: true }).kind).toBe("renew")
    })

    it("is «connect your advisor» when nobody would receive the request", () => {
        expect(resolvePrimaryAction({ attention: expiring, hasDocument: true, canRequestQuote: false }).kind).toBe("connect_advisor")
        expect(resolvePrimaryAction({ attention: expired, hasDocument: false, canRequestQuote: false }).kind).toBe("connect_advisor")
    })

    it("unknown (a non-owner viewer) keeps the previous behaviour", () => {
        expect(resolvePrimaryAction({ attention: expired, hasDocument: true }).kind).toBe("renew")
    })

    it("the label exists in both languages and is not an advice verb", () => {
        const elLabel = el.wallet.policyDetailsPage.headAction.connect_advisor
        expect(elLabel).toBe("Συνδέστε τον σύμβουλό σας")
        expect(en.wallet.policyDetailsPage.headAction.connect_advisor).toBeTruthy()
        expect(elLabel).not.toMatch(/προτείνουμε|θα πρέπει/)
    })
})

describe("the policy page wires the quote to the advisor rule", () => {
    const view = readFileSync("components/wallet/PolicyDetailsClientView.tsx", "utf-8")

    it("derives canRequestQuote from the owner's visible-advisor relationship", () => {
        expect(view).toMatch(/const canRequestQuote = isOwner && Boolean\(relationshipId\)/)
        const page = readFileSync("app/(protected)/wallet/[id]/page.tsx", "utf-8")
        expect(page).toMatch(/resolvePolicyAdvisors\(policy\)[\s\S]{0,80}relationshipId = advisors\[0\]\?\.relationshipId \?\? null/)
    })

    it("no card is handed the quote request unless it can reach someone", () => {
        const handed = view.match(/onRequestQuote=\{[^}]*\}/g) ?? []
        expect(handed.length).toBeGreaterThan(0)
        for (const h of handed) expect(h).toBe("onRequestQuote={canRequestQuote ? handleRequestQuote : undefined}")
    })

    it("the connect action opens the advisor page", () => {
        expect(view).toMatch(/action\.kind === "connect_advisor"\) return detailRouter\.push\("\/agent"\)/)
    })
})

describe("the upload success screen does not offer a share with nobody", () => {
    it("/wallet/add passes whether a live relationship exists, by the visibility rule's own statuses", () => {
        const page = readFileSync("app/(protected)/wallet/add/page.tsx", "utf-8")
        expect(page).toMatch(/notIn: \[\.\.\.ENDED_RELATIONSHIP_STATUSES\]/)
        expect(page).toMatch(/hasAdvisor=\{Boolean\(advisor\)\}/)
        const client = readFileSync("components/wallet/AddPolicyClient.tsx", "utf-8")
        expect(client).toMatch(/hasAdvisor \? \([\s\S]*t\.wallet\.shareWithAgent[\s\S]*\) : \([\s\S]*router\.push\("\/agent"\)[\s\S]*t\.wallet\.connectAdvisor/)
    })
})
