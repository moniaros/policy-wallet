import { branchFamilyId, normalizeBranch } from "@/lib/insurance/taxonomy"
import { isPolicyCoverageActive, resolvePolicyLifecycle } from "@/lib/policy-status"
import { explore } from "@/lib/review/scenarios"
import { claimDeadlines, type ClaimDeadline } from "@/lib/wallet/claim-deadlines"
import { isMarkedNotRenewed } from "@/lib/wallet/lifecycle-note"
import { offlineCardRows, type OfflinePhone } from "@/lib/wallet/offline-card"
import { displayPolicyNumber, policyAssetSubjectKey } from "@/lib/wallet/policy-identity"
import { policyTitle } from "@/lib/wallet/policy-title"
import { INCIDENTS, type Incident } from "./catalogue"

/**
 * What a person's own policies say about something that just happened.
 *
 * Pure over the rows it is given: which policies may respond, whom each one says
 * to call, the reporting deadline it states, and where it mentions this kind of
 * event. Every silence is reported as a silence. A missing phone is not replaced
 * by a guess, a missing deadline is «not recorded» and never «there is none», and
 * an event the policy does not mention is not called uncovered.
 */
type Language = "el" | "en"

export interface IncidentPolicyRow {
    id: string
    ownerUserId: string
    nickname: string | null
    insurerName: string
    policyNumber: string
    lineOfBusiness: string
    status: string
    startDate: Date | null
    endDate: Date | null
    acordData: unknown
    /** Set when the policy belongs to a family wallet that shares it with this person. */
    sharedBy: string | null
}

type CallCentre = (insurerName: string) => { phone: string } | null

export interface IncidentMention {
    name: string
    /** What the policy's own status for that cover says; `unknown` when it states none. */
    status: "in" | "out" | "unknown"
    limit: string | null
    deductible: string | null
}

export interface IncidentPolicyView {
    id: string
    title: string
    mark: string | null
    detail: string | null
    sharedBy: string | null
    number: string | null
    phones: OfflinePhone[]
    deadlines: ClaimDeadline[]
    mentions: IncidentMention[]
    /** Related covers the card does not list; the policy page has them all. */
    moreMentions: number
    /** False when no cover was read from this policy, so finding no mention means nothing. */
    coverRead: boolean
    /** The document's own end date, when it has one. */
    endDate: Date | null
}

const MENTION_LIMIT = 4
const ENDED_WITHIN_DAYS = 365

export function respondsTo(incident: Incident, lineOfBusiness: string): boolean {
    const id = normalizeBranch(lineOfBusiness).id
    if (incident.notLines?.includes(id)) return false
    return incident.lines.includes(id) || incident.lines.includes(branchFamilyId(lineOfBusiness))
}

/**
 * Policies in force that may respond, and the ones that ended within the past year
 * for a thing nothing else in the wallet covers now. The second list is not noise:
 * someone whose cover lapsed last week must read that here, not find an empty page
 * and assume the document was lost.
 */
export function policiesFor<P extends IncidentPolicyRow>(incident: Incident, rows: readonly P[], now: Date) {
    const relevant = rows.filter((row) => respondsTo(incident, row.lineOfBusiness))
    const current = relevant.filter((row) => isPolicyCoverageActive(row, now))
    const subject = (row: P) => {
        const key = policyAssetSubjectKey(row)
        return key ? `${row.ownerUserId}|${key}` : null
    }
    const coveredNow = new Set(current.map(subject).filter(Boolean))
    const ended = relevant.filter((row) => {
        const { status, daysUntilExpiry } = resolvePolicyLifecycle(row, now)
        if (status !== "expired" || daysUntilExpiry === null || -daysUntilExpiry > ENDED_WITHIN_DAYS) return false
        const key = subject(row)
        if (key && coveredNow.has(key)) return false
        // With other cover of this kind in force, an old policy counts only when it is
        // known to be about a different thing and the owner did not let it go on purpose.
        return current.length === 0 || (key !== null && !isMarkedNotRenewed(row))
    })
    return { current, ended }
}

function phonesFor(incident: Incident, row: IncidentPolicyRow, callCentreFor: CallCentre): OfflinePhone[] {
    const stated = (offlineCardRows([row])[0]?.phones ?? []).filter((phone) => incident.phones.includes(phone.kind))
    // A roadside number cannot register a theft. When the policy does not state the
    // number this event needs, the insurer's own verified line is offered beside it.
    const verified = stated.some((phone) => phone.kind === incident.phones[0]) ? null : callCentreFor(row.insurerName)
    const phones = verified ? [...stated, { kind: "insurer" as const, number: verified.phone }] : stated
    return phones.sort((a, b) => incident.phones.indexOf(a.kind) - incident.phones.indexOf(b.kind))
}

export function describePolicy(
    incident: Incident,
    row: IncidentPolicyRow,
    language: Language,
    callCentreFor: CallCentre = () => null
): IncidentPolicyView {
    const cover = explore(row.acordData, language, incident.mentions)
    // What the policy leaves out is never the part that gets cut from a short list.
    const out = cover.rows.filter((mention) => mention.status === "out")
    const mentions = [...out, ...cover.rows.filter((mention) => mention.status !== "out").slice(0, Math.max(0, MENTION_LIMIT - out.length))]
    const { title, mark, detail } = policyTitle(row, language)
    const stated = (row.acordData as { coverages?: unknown } | null)?.coverages
    return {
        id: row.id,
        title,
        mark,
        detail,
        sharedBy: row.sharedBy,
        number: displayPolicyNumber(row.policyNumber),
        phones: phonesFor(incident, row, callCentreFor),
        deadlines: claimDeadlines(row.acordData, language),
        mentions: mentions.map(({ name, status, limit, deductible }) => ({ name, status, limit, deductible })),
        moreMentions: cover.rows.length - mentions.length,
        coverRead: Array.isArray(stated) && stated.length > 0,
        endDate: resolvePolicyLifecycle(row).endDate,
    }
}

/** The chooser: what this wallet has a policy for comes first, everything else stays reachable. */
export function arrangeIncidents(rows: readonly IncidentPolicyRow[], language: Language, now: Date, sharedLabel: string) {
    const all = INCIDENTS.map((incident) => {
        const policies = policiesFor(incident, rows, now).current
        const names = policies.map((row) => {
            const { title } = policyTitle(row, language)
            return row.sharedBy ? `${title} (${sharedLabel.replace("{name}", row.sharedBy)})` : title
        })
        return { incident, names: [...new Set(names)], policyIds: policies.map((row) => row.id) }
    })
    return { held: all.filter((row) => row.names.length > 0), other: all.filter((row) => row.names.length === 0) }
}
