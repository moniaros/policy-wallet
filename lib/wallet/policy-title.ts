import { describeAsset, type AssetType } from "@/lib/assets/derive-assets"
import { resolveInsurerDisplay } from "@/lib/wallet/insurer-registry"
import { branchFamilyId, normalizeBranch } from "@/lib/insurance/taxonomy"
import {
    displayInsurerName,
    displayPolicyNumber,
    policyAssetIdentifier,
    policyLabel,
    scrubRenderableText,
} from "@/lib/wallet/policy-identity"

/**
 * A policy named the way its owner thinks of it: by the thing it protects.
 *
 * `policyLabel()` says «Interamerican (ΣΥΜΒ-2025-MOT-ACT)». That is right in a
 * sentence about paperwork and wrong in a list somebody reads at the roadside:
 * nobody knows which of three contract numbers is the car. This says
 * «Toyota Yaris · ΙΚΖ-4821» and keeps the insurer for the second line.
 *
 * It never guesses. Every part comes through lib/wallet/policy-identity.ts (or
 * the asset module's own readable-text gate), so a placeholder or an unreadable
 * value is left out, and what remains is the type of cover, which is always known.
 *
 * The insured person's name is deliberately NOT used, unlike the wallet row's
 * identity: these titles also go to alerts, calendars and the copy kept on the
 * phone, where «Υγεία» plus the insurer is enough.
 */
export interface PolicyTitleSource {
    nickname?: string | null
    insurerName?: string | null
    policyNumber?: string | null
    lineOfBusiness?: string | null
    acordData?: unknown
}

export interface PolicyTitle {
    /** The thing: «Toyota Yaris», «Λεωφόρος Κηφισίας 123», the owner's own name for it, or «Υγεία». */
    title: string
    /** What pins it down: the plate, when the title is a make and model. */
    mark: string | null
    /** «Αυτοκίνητο · Interamerican», without whatever the title already says. */
    detail: string | null
}

const TYPE_BY_FAMILY: Readonly<Record<string, AssetType>> = { motor: "vehicle", boat: "vessel" }
/** An address and a pet's name say what they are; a plate or «Ευρώπη» needs the type of cover beside it. */
const SPEAKS_FOR_ITSELF: ReadonlySet<string> = new Set(["home", "pet"])

export function policyTitle(policy: PolicyTitleSource, language: "el" | "en"): PolicyTitle {
    const family = branchFamilyId(policy.lineOfBusiness)
    const line = normalizeBranch(policy.lineOfBusiness).label[language]
    const type = TYPE_BY_FAMILY[family]
    const identifier = policyAssetIdentifier(policy)
    const description = type ? describeAsset(type, policy) : null
    const nickname = scrubRenderableText(policy.nickname?.trim() ?? "") || null

    const title = nickname ?? description ?? (SPEAKS_FOR_ITSELF.has(family) ? identifier : null) ?? line
    const mark = identifier && identifier !== title ? identifier : null
    // The registry's name, not the document's: «Υδρόγειος Ασφαλιστική», as the wallet
    // says it, and never the full legal form in one list and the brand in another.
    const insurer = displayInsurerName(resolveInsurerDisplay(policy.insurerName).displayName)
    const detail = [title === line ? null : line, insurer].filter(Boolean).join(" · ") || null
    return { title, mark, detail }
}

/** One line: «Toyota Yaris · ΙΚΖ-4821»; «Υγεία · Εθνική Ασφαλιστική» when no thing is insured. */
export function policyTitleLine(policy: PolicyTitleSource, language: "el" | "en"): string {
    const { title, mark, detail } = policyTitle(policy, language)
    const onlyTheType = title === normalizeBranch(policy.lineOfBusiness).label[language]
    return [title, mark ?? (onlyTheType ? detail : null)].filter(Boolean).join(" · ")
}

/**
 * Titles for a list, where two rows must never read the same: a second health
 * policy at the same insurer gets its policy number added, and only then.
 */
export function policyTitleLines<P extends PolicyTitleSource & { id: string }>(
    policies: readonly P[],
    language: "el" | "en"
): Map<string, string> {
    const lines = policies.map((policy) => ({ policy, line: policyTitleLine(policy, language) }))
    const seen = new Map<string, number>()
    for (const { line } of lines) seen.set(line, (seen.get(line) ?? 0) + 1)
    return new Map(
        lines.map(({ policy, line }) => {
            const number = seen.get(line)! > 1 ? displayPolicyNumber(policy.policyNumber) : null
            return [policy.id, number ? `${line} (${number})` : line] as const
        })
    )
}

/** `policyLabel` with the insurer's everyday name: «Εθνική Ασφαλιστική (123)», not the full legal form. */
export function shortPolicyLabel(policy: { insurerName?: string | null; policyNumber?: string | null }, fallback = ""): string {
    return policyLabel({ ...policy, insurerName: resolveInsurerDisplay(policy.insurerName).displayName }, fallback)
}
