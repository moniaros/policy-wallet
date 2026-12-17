export interface PolicyDocument {
    id: string
    fileName: string
    uploadedAt: string
    uploadedBy: 'policyholder' | 'agent'
}

export interface SharedAgent {
    agentId: string
    agentName: string
}

export interface Policy {
    dashboardReading?: ReturnType<typeof import("@/lib/wallet/analysis-state").dashboardReadingFilter>
    analysisAction?: import("@/lib/wallet/analysis-state").ManualAnalysisAction
    ownerActions?: boolean
    id: string
    policyNumber: string
    insurerName: string
    insurerLogo: string | null
    /** Owner-typed display name (spec v2 §10.1); null when unset. */
    nickname?: string | null
    /** Spec v2 §13: set when the row belongs to a family wallet the viewer is a member of. */
    familyOwnerName?: string | null
    lineOfBusiness: 'motor' | 'health' | 'home' | 'life' | 'travel' | 'liability' | 'pet' | 'professional' | 'other' | 'breakdown' | 'legal_expenses' | 'income_protection' | 'gadget' | 'bicycle' | 'business' | 'cyber' | 'motorbike' | 'public_liability' | 'renters'
    status: 'active' | 'expiring_soon' | 'incomplete' | 'action_needed' | 'analyzing' | 'cancelled'
    startDate: string | null
    endDate: string | null
    lastAnalyzedAt?: string | null
    lastUpdated: string
    sharedWithAgents: SharedAgent[]
    coverageHighlights: string[]
    documents: PolicyDocument[]
    userId?: string
    acordData?: any
    verified?: boolean
    premiumAmount?: number
    premiumCurrency?: string
    aiInsights?: {
        exclusions: string[]
        premiumBenchmark?: {
            current: number
            localAverage: number
            savingsPotential: number
        }
    }
    insuredItem?: {
        type: 'vehicle' | 'property' | 'person' | 'business' | 'other'
        title: string
        subtitle?: string
    }
}

/**
 * The wallet's asset rows, FINISHED on the server (lib/assets/asset-rows.ts):
 * which listed policies are one asset, what the row says, and the pill each
 * member's own card would show — all resolved at the request's instant. The
 * client lays them out; it computes no status, date or cost, and it is never
 * given another family member's user id.
 */
export type WalletAssetRow = import('@/lib/assets/asset-rows').AssetRow

export interface PolicyWalletProps {
    initialStatusFilter?: string
    policies: Policy[]
    /** Present only when the `wallet.assets` flag is on. */
    assetRows?: WalletAssetRow[]
    /** Start on the flat policy list (the first-run tour points at a policy card). */
    preferPolicyList?: boolean
    onViewPolicy?: (policyId: string) => void
    onAddManually?: () => void
    onUploadDocument?: () => void
    onBatchUpload?: () => void
    onShareWithAgent?: (policyId: string) => void
    onViewDocuments?: (policyId: string) => void
    onEditPolicy?: (policyId: string) => void
    user?: {
        name: string
    }
}

