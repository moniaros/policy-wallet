/**
 * The acordData an analysis run's RULES read.
 *
 * `decideGapsForPolicy` runs twice in a deep run: once before the gap step, to
 * decide which gaps the model is asked to word (lib/gaps/gap-prose-request.ts),
 * and once in persistence, where the decision becomes `gap_instances` rows. If
 * the two read different data they can disagree, and the model is then asked
 * to word one set while another is written. So both build their input here.
 *
 * What goes in: the stored row's acordData as the base, the fresh extraction
 * over it, and the clarity step's contribution over that — with
 * `perksAndBenefits` always the extraction's (benefits and their evidence
 * belong to the extraction, not to generated clarity prose).
 *
 * The clarity contribution is `finePrintClauses` and `notableConditions` and
 * nothing else (B5). Clarity's whole acordData used to be spread over the
 * extraction's, so a clarity answer carrying `vehicle` or `property` REPLACED
 * the extraction's section — and the gap rules read those sections. A model
 * that writes prose can no longer change what the rules read.
 */
import { enrichExtractionPayload } from "@/lib/services/ai/extraction-enrichment"
import { clarityAcordContribution } from "@/lib/services/ai/acord-sections"
import type {
    AIPolicyClarityResponse,
    AIPolicyExtractionResponse,
    PolicyMetadata,
} from "@/lib/services/ai/ai-service.interface"

export interface AnalysisAcordInput {
    /** The policy row's stored acordData before this run. */
    existingAcord: unknown
    extraction: AIPolicyExtractionResponse
    clarity: Pick<AIPolicyClarityResponse, "acordData" | "coverageSnapshot">
    /** Resolved metadata: its lineOfBusiness is normalized and evidence-gated. */
    metadata: Pick<PolicyMetadata, "insurerName" | "policyNumber" | "lineOfBusiness">
    provider: string
}

export function composeAnalysisAcord({ existingAcord, extraction, clarity, metadata, provider }: AnalysisAcordInput) {
    return enrichExtractionPayload(
        {
            insurerName: extraction.insurerName || metadata.insurerName,
            policyNumber: extraction.policyNumber || metadata.policyNumber,
            lineOfBusiness: metadata.lineOfBusiness,
            startDate: extraction.startDate,
            endDate: extraction.endDate,
            premiumAmount: extraction.premiumAmount,
            issueDate: extraction.issueDate,
            premiumFrequency: extraction.premiumFrequency,
            renewalDate: extraction.renewalDate,
            exclusions: clarity.coverageSnapshot.exclusions,
            // Re-feed the extraction step's confidence so the persisted
            // acordData keeps the real per-field scores (re-enriching
            // without this clobbers them with an empty map).
            extractionConfidence: extraction.extractionMeta
                ? {
                      overall: extraction.extractionMeta.overallConfidence,
                      requiresReview: extraction.extractionMeta.requiresReview,
                      fields: extraction.extractionMeta.fieldConfidence,
                  }
                : undefined,
            acordData: {
                ...(extraction.acordData || {}),
                ...clarityAcordContribution(clarity.acordData),
                // Benefits and their evidence belong to the extraction, not generated clarity prose.
                perksAndBenefits: extraction.acordData?.perksAndBenefits,
            },
        },
        (existingAcord as Record<string, any> | null) || {},
        provider
    )
}
