import { describe, expect, it } from "vitest"
import { EMERGENCY_SERVICES, INCIDENTS, INCIDENT_IDS, findIncident } from "@/lib/incidents/catalogue"
import { arrangeIncidents, describePolicy, policiesFor, respondsTo, type IncidentPolicyRow } from "@/lib/incidents/guide"
import { INSURANCE_BRANCHES, branchFamilyId } from "@/lib/insurance/taxonomy"
import { incidents as recordKinds } from "@/lib/review/rules"

const now = new Date("2026-12-22T10:00:00Z")
const row = (over: Partial<IncidentPolicyRow> = {}): IncidentPolicyRow => ({
    id: "car",
    ownerUserId: "me",
    nickname: null,
    insurerName: "Interamerican",
    policyNumber: "MOT-1",
    lineOfBusiness: "motor",
    status: "active",
    startDate: new Date("2026-03-01"),
    endDate: new Date("2027-03-01"),
    acordData: { vehicle: { make: "Toyota", model: "Yaris", plateNumber: "ΙΚΖ-4821" } },
    sharedBy: null,
    ...over,
})
const crash = findIncident("crash")!

describe("the incident catalogue", () => {
    const branches = INSURANCE_BRANCHES.map((b) => b.id)
    const families = new Set(branches.map((id) => branchFamilyId(id)))

    it.each(INCIDENTS.map((i) => [i.id, i] as const))("%s is complete in both languages", (_id, incident) => {
        const texts = [incident.title, incident.hint, ...incident.steps, ...incident.keep, ...(incident.emergencyWhen ? [incident.emergencyWhen] : [])]
        for (const text of texts) {
            expect(text.el.trim()).toMatch(/\p{Script=Greek}/u)
            expect(text.en.trim()).not.toBe("")
            expect(text.en).not.toMatch(/\p{Script=Greek}/u)
        }
        expect(incident.steps.length).toBeGreaterThan(1)
        expect(incident.keep.length).toBeGreaterThan(0)
        expect(recordKinds).toContain(incident.record)
        // An unaccented pattern can only match unaccented text; an accent in it would never fire.
        expect(incident.mentions.source).toBe(incident.mentions.source.normalize("NFD").replace(/\p{M}/gu, ""))
    })

    it("names only lines of cover the taxonomy knows", () => {
        for (const incident of INCIDENTS)
            for (const line of [...incident.lines, ...(incident.notLines ?? [])])
                expect(families.has(line) || (branches as string[]).includes(line), `${incident.id}: ${line}`).toBe(true)
    })

    it("lists every id once, and finds nothing for an unknown one", () => {
        expect(INCIDENTS.map((i) => i.id).sort()).toEqual([...INCIDENT_IDS].sort())
        expect(findIncident("nope")).toBeNull()
    })

    it("never writes a phone number into a step: numbers come from the table or the policy", () => {
        const known = new Set<string>(Object.values(EMERGENCY_SERVICES).map((s) => s.number))
        for (const incident of INCIDENTS)
            for (const text of [...incident.steps, ...incident.keep])
                for (const digits of `${text.el} ${text.en}`.match(/\d{3,}/g) ?? [])
                    expect(known.has(digits), `${incident.id}: ${digits}`).toBe(true)
    })

    it("promises no cover: that belongs to the policy", () => {
        for (const incident of INCIDENTS)
            for (const step of incident.steps) {
                expect(step.el).not.toMatch(/σας καλύπτει|θα αποζημιωθείτε|είστε καλυμμέν/)
                expect(step.en).not.toMatch(/you are covered|will be paid|will pay/i)
            }
    })
})

describe("which policies a guide opens with", () => {
    it("keeps to the lines of cover this event is about", () => {
        expect(respondsTo(crash, "motor")).toBe(true)
        expect(respondsTo(crash, "pet")).toBe(false)
        const rows = [row(), row({ id: "dog", lineOfBusiness: "pet", acordData: { pet: { name: "Ρεξ" } } })]
        expect(policiesFor(crash, rows, now).current.map((p) => p.id)).toEqual(["car"])
    })

    it("shows a lapsed policy only when nothing in force covers the same car", () => {
        const lapsed = row({ id: "old", startDate: new Date("2025-03-01"), endDate: new Date("2026-03-01") })
        expect(policiesFor(crash, [lapsed], now)).toMatchObject({ current: [], ended: [{ id: "old" }] })
        expect(policiesFor(crash, [row(), lapsed], now).ended).toEqual([])
        const otherCar = { ...lapsed, acordData: { vehicle: { plateNumber: "ΧΑΒ-3440" } } }
        expect(policiesFor(crash, [row(), otherCar], now).ended.map((p) => p.id)).toEqual(["old"])
    })

    it("leaves out a policy that ended more than a year ago", () => {
        const ancient = row({ startDate: new Date("2023-01-01"), endDate: new Date("2024-01-01") })
        expect(policiesFor(crash, [ancient], now)).toEqual({ current: [], ended: [] })
    })

    it("does not let one person's policy hide another's", () => {
        const lapsed = row({ id: "hers", ownerUserId: "other", startDate: new Date("2025-03-01"), endDate: new Date("2026-03-01") })
        expect(policiesFor(crash, [row(), lapsed], now).ended.map((p) => p.id)).toEqual(["hers"])
    })

    it("puts what the wallet has a policy for first and drops nothing", () => {
        const { held, other } = arrangeIncidents([row()], "el", now, "Από {name}")
        expect(held.map((r) => r.incident.id)).toContain("crash")
        expect(held.find((r) => r.incident.id === "crash")!.names).toEqual(["Toyota Yaris"])
        expect(held.length + other.length).toBe(INCIDENTS.length)
    })

    it("says whose a shared policy is", () => {
        const { held } = arrangeIncidents([row({ sharedBy: "Μαρία" })], "el", now, "Από {name}")
        expect(held.find((r) => r.incident.id === "crash")!.names).toEqual(["Toyota Yaris (Από Μαρία)"])
    })
})

describe("what a policy says, and what it does not", () => {
    it("reports silence as silence", () => {
        const view = describePolicy(crash, row(), "el")
        expect(view).toMatchObject({ phones: [], deadlines: [], mentions: [], coverRead: false })
    })

    it("offers the insurer's verified line beside a number for something else", () => {
        const theft = findIncident("vehicle-theft")!
        const withRoadside = row({ acordData: { vehicle: { roadsideAssistancePhone: "210 1111111" } } })
        const phones = describePolicy(theft, withRoadside, "el", () => ({ phone: "210 9999999" })).phones
        expect(phones).toContainEqual({ kind: "insurer", number: "210 9999999" })
    })

    it("does not add a second number when the policy states the right one", () => {
        const stated = row({ acordData: { vehicle: { accidentDeclarationPhone: "210 1111111" } } })
        expect(describePolicy(crash, stated, "el", () => ({ phone: "210 9999999" })).phones).toEqual([{ kind: "accident", number: "210 1111111" }])
    })

    it("never shows a placeholder as a number", () => {
        const masked = row({ policyNumber: "PENDING-123", acordData: { vehicle: { accidentDeclarationPhone: "XXXX" } } })
        expect(describePolicy(crash, masked, "el")).toMatchObject({ phones: [], number: null })
    })

    it("calls the policy's own roadside line before the insurer's general one after a crash", () => {
        const withRoadside = row({ acordData: { vehicle: { roadsideAssistancePhone: "210 1111111" } } })
        const phones = describePolicy(crash, withRoadside, "el", () => ({ phone: "210 9999999" })).phones
        expect(phones.map((phone) => phone.kind)).toEqual(["roadside", "insurer"])
    })

    it("cuts a long list from the covers, never from what is left out, and says it was cut", () => {
        const cover = (name: string, isIncluded: boolean) => ({ name, isIncluded, included: isIncluded, status: isIncluded ? "included" : "excluded" })
        const names = ["Αστική ευθύνη ατυχήματος", "Προσωπικό ατύχημα οδηγού", "Φροντίδα ατυχήματος", "Νομική προστασία ατυχήματος", "Ατύχημα επιβατών"]
        const view = describePolicy(crash, row({ acordData: { coverages: [...names.map((n) => cover(n, true)), cover("Ίδιες ζημιές από σύγκρουση", false)] } }), "el")
        expect(view.mentions).toHaveLength(4)
        expect(view.mentions[0]).toMatchObject({ name: "Ίδιες ζημιές από σύγκρουση", status: "out" })
        expect(view.moreMentions).toBe(2)
    })
})
