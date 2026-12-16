/**
 * One asset row, as words — composed in ONE place for every surface.
 *
 * The home page and the wallet both render «Toyota Yaris · Σε ισχύ έως
 * 14/03/2027 · 2 από 3 ασφαλιστήρια». If each composed that sentence itself they
 * would drift, and one asset saying two things on two pages is the defect this
 * product keeps having to fix. So both hand over what the page already resolved
 * — each policy's own status, the asset's cost — and get back finished strings.
 *
 * WORDING RULES (LEXICON row 22, H-015 and H-018):
 *  - the state is a verb phrase, so nothing has to agree with «το όχημα», «η
 *    κατοικία» or «ο Μαξ»;
 *  - the denominator is always printed. A lone policy reads «1 ασφαλιστήριο»,
 *    because «1 από 1» says nothing a person needs;
 *  - what the statement leaves out is said beside it, never folded into it.
 */
import { formatCurrency, formatDate, formatNumber, type FormatLanguage } from '@/lib/i18n/format'
import { TONE_PILL, type StatusTone } from '@/lib/wallet/policy-status-view'
import {
    premiumExclusionParts,
    type PremiumExclusionCopy,
} from '@/lib/wallet/premium-exclusion-note'
import type { AssetCost } from './asset-cost'
import {
    ASSET_STATUS_TONE,
    resolveAssetStatus,
    type AssetMemberStatus,
    type AssetStatus,
    type AssetStatusKey,
} from './asset-status'
import type { AssetType, DerivedAsset } from './derive-assets'

/** The `assets` namespace of the translation bundles. Both locales satisfy it. */
export interface AssetCopy {
    heading: string
    lead: string
    types: Record<AssetType, string>
    remainder: string
    remainderLead: string
    arrangementLabel: string
    arrangementThings: string
    arrangementPolicies: string
    membersLabel: string
    /** «{size} τ.μ.» — a home's floor area, when it is what tells two homes at one address apart. */
    floorArea: string
    status: {
        inForce: string
        expiringMany: string
        expiringTomorrow: string
        expiringToday: string
        needsReview: string
        expired: string
        expiredNoDate: string
        unknown: string
        analysing: string
    }
    count: { one: string; of: string }
    notes: {
        endingSoonOne: string
        endingSoonMany: string
        endingSoonerOne: string
        endingSoonerMany: string
        needsReviewOne: string
        needsReviewMany: string
        unreadableEndOne: string
        unreadableEndMany: string
        analysingOne: string
        analysingMany: string
        notAnalysedOne: string
        notAnalysedMany: string
    }
    cost: { perYear: string; forTerm: string; unread: string; duplicateOne: string; duplicateMany: string }
    home: { remainderNote: string }
}

export interface AssetView {
    id: string
    type: AssetType
    /** What the row is called: make and model or a vessel's name when read, else the identifier. */
    primary: string
    /** The line beneath: the identifier when `primary` is the friendlier name, else what places a home (locality, floor area). */
    secondary: string | null
    statusKey: AssetStatusKey
    tone: StatusTone
    /**
     * The pill's classes, resolved here like `PolicyStatusView.pillClass` — a
     * renderer never picks a colour from a tone itself. The tone is a LIFECYCLE
     * tone over dated facts; it has nothing to do with a finding's severity.
     */
    pillClass: string
    statusText: string
    /**
     * When the next of the asset's stated cover ends (ISO), or null when nothing
     * makes the statement. Never rendered: it is what `compareAssetViews` orders
     * by, so a list is in calendar order WITHIN a status as well as across them.
     */
    nextEndAt: string | null
    /** «2 από 3 ασφαλιστήρια» / «1 ασφαλιστήριο». */
    countText: string
    /**
     * `countText` split around its denominator, so a renderer can mark the
     * denominator alone as `asset.policyCount`. The count scan reads the FIRST
     * number inside a marked element; marking the whole phrase would report the
     * numerator («2») under a key defined as the total («3»).
     */
    countBefore: string
    countAfter: string
    /** Every policy of the asset — the denominator. */
    policyCount: number
    /** What the statement does not cover, each in its own words. */
    notes: string[]
    /** null when nothing is in force, so there is no current cost to state. */
    cost: { text: string; unread: boolean } | null
    /** Policies the cost leaves out, each said in the wallet total's own words. */
    costExclusions: string[]
}

/**
 * Home-page order, by the CALENDAR and by what the reader can act on: cover
 * about to end, a record that needs review, cover that already ended, end dates
 * that were not read, then cover in force. Not a ranking of importance and
 * nothing to do with findings.
 */
export const ASSET_STATUS_ORDER: Readonly<Record<AssetStatusKey, number>> = {
    expiring: 0,
    needs_review: 1,
    expired: 2,
    unknown: 3,
    in_force: 4,
}

/**
 * The order of a list that answers "what ends next?": by `ASSET_STATUS_ORDER`,
 * then by the date the next cover ends, soonest first. A car with a policy
 * ending in 5 days comes before one whose only policy ends in 12, whatever
 * order their documents were uploaded in. Rows with no such date keep the order
 * they were given in.
 */
export function compareAssetViews(a: AssetView, b: AssetView): number {
    const byStatus = ASSET_STATUS_ORDER[a.statusKey] - ASSET_STATUS_ORDER[b.statusKey]
    if (byStatus !== 0) return byStatus
    if (a.nextEndAt === b.nextEndAt) return 0
    if (a.nextEndAt === null) return 1
    if (b.nextEndAt === null) return -1
    return a.nextEndAt < b.nextEndAt ? -1 : 1
}

const plural = (count: number, one: string, many: string): string =>
    (count === 1 ? one : many).replace('{count}', String(count))

function statusText(status: AssetStatus, copy: AssetCopy, language: FormatLanguage): string {
    switch (status.key) {
        case 'in_force':
            return copy.status.inForce.replace('{date}', formatDate(status.date, language))
        case 'expiring': {
            const days = Math.max(status.daysUntil ?? 0, 0)
            if (days === 0) return copy.status.expiringToday
            if (days === 1) return copy.status.expiringTomorrow
            return copy.status.expiringMany.replace('{days}', String(days))
        }
        case 'needs_review':
            return copy.status.needsReview
        case 'expired':
            return status.date
                ? copy.status.expired.replace('{date}', formatDate(status.date, language))
                : copy.status.expiredNoDate
        case 'unknown':
            // "Still being read" is only the whole truth when it is true of every policy.
            return status.analysing === status.total ? copy.status.analysing : copy.status.unknown
    }
}

/**
 * Everything the statement leaves out. A count is only repeated beside the
 * statement when the statement is not already that count: «Χρειάζεται έλεγχος ·
 * 1 χρειάζεται έλεγχο» would say one thing twice.
 */
function notes(status: AssetStatus, copy: AssetCopy): string[] {
    const out: string[] = []
    if (status.endingSoon > 0) out.push(plural(status.endingSoon, copy.notes.endingSoonOne, copy.notes.endingSoonMany))
    if (status.endingSooner > 0) out.push(plural(status.endingSooner, copy.notes.endingSoonerOne, copy.notes.endingSoonerMany))
    if (status.needsReview > 0 && status.key !== 'needs_review') {
        out.push(plural(status.needsReview, copy.notes.needsReviewOne, copy.notes.needsReviewMany))
    }
    if (status.unreadableEnd > 0 && status.key !== 'unknown') {
        out.push(plural(status.unreadableEnd, copy.notes.unreadableEndOne, copy.notes.unreadableEndMany))
    }
    if (status.analysing > 0 && status.analysing !== status.total) {
        out.push(plural(status.analysing, copy.notes.analysingOne, copy.notes.analysingMany))
    }
    if (status.notAnalysed > 0) out.push(plural(status.notAnalysed, copy.notes.notAnalysedOne, copy.notes.notAnalysedMany))
    return out
}

/**
 * `premiumCurrency` comes off a document, or from a form that accepts any
 * string. Intl throws on a code that is not ISO-4217 («€», «EURO»); an asset
 * row is not the place for the wallet to fail, so the figure is shown with the
 * code as written instead.
 */
function money(amount: number, currency: string, language: FormatLanguage): string {
    try {
        return formatCurrency(amount, language, { currency, decimals: Number.isInteger(amount) ? 0 : 2 })
    } catch {
        return `${formatNumber(amount, language, { maximumFractionDigits: 2 })} ${currency}`
    }
}

export function buildAssetView(
    asset: Pick<DerivedAsset, 'id' | 'type' | 'identifier' | 'description' | 'detail' | 'floorArea'>,
    members: readonly AssetMemberStatus[],
    cost: AssetCost,
    copy: AssetCopy,
    exclusionCopy: PremiumExclusionCopy,
    language: FormatLanguage
): AssetView {
    const status = resolveAssetStatus(members)

    let costView: AssetView['cost'] = null
    let costExclusions: string[] = []
    if (cost.state === 'unread') {
        costView = { text: copy.cost.unread, unread: true }
    } else if (cost.state === 'stated') {
        costView = {
            text: (cost.annual ? copy.cost.perYear : copy.cost.forTerm).replace('{amount}', money(cost.amount, cost.currency, language)),
            unread: false,
        }
        // An unread end date is already said in `notes`; the cost repeats only
        // what is specific to the money.
        costExclusions = premiumExclusionParts(
            { ...cost.footprint, unknownDurationCount: 0 },
            exclusionCopy
        ).map((part) => part.label)
        if (cost.duplicateCount > 0) {
            costExclusions.push(plural(cost.duplicateCount, copy.cost.duplicateOne, copy.cost.duplicateMany))
        }
    }

    // Through the shared formatter, so 1200 reads «1.200» in Greek; the bundle
    // string carries a no-break space, so «120» and «τ.μ.» never part company.
    const area = asset.floorArea === null
        ? null
        : copy.floorArea.replace('{size}', formatNumber(asset.floorArea, language, { maximumFractionDigits: 0 }))
    const placed = [asset.detail, area].filter(Boolean).join(' · ') || null

    const countTemplate = (status.total === 1 ? copy.count.one : copy.count.of).replace('{n}', String(status.statedOf))
    const [countBefore, countAfter = ''] = countTemplate.split('{m}')
    const tone = ASSET_STATUS_TONE[status.key]

    return {
        id: asset.id,
        type: asset.type,
        primary: asset.description ?? asset.identifier,
        secondary: asset.description ? asset.identifier : placed,
        statusKey: status.key,
        tone,
        pillClass: TONE_PILL[tone],
        statusText: statusText(status, copy, language),
        nextEndAt: status.nextEnd ? status.nextEnd.toISOString() : null,
        countText: countTemplate.replace('{m}', String(status.total)),
        countBefore,
        countAfter,
        policyCount: status.total,
        notes: notes(status, copy),
        cost: costView,
        costExclusions,
    }
}
