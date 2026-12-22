type WalletErrorContext =
    | "analysis"
    | "addPolicy"
    | "updatePolicy"
    | "deletePolicy"
    | "sharePolicy"
    | "revokeShare"
    | "question"
    | "batchUpload"
    | "copy"
    | "generic"

function normalizeError(error: unknown): string {
    if (typeof error === "string") return error
    if (error instanceof Error) return error.message
    return ""
}

function byContext(context: WalletErrorContext, t: any): string {
    if (context === "analysis") return t?.wallet?.errors?.analysisFailed || t?.analysis?.errors?.generic || t?.errors?.somethingWentWrong
    if (context === "addPolicy") return t?.wallet?.errors?.addFailed || t?.errors?.somethingWentWrong
    if (context === "updatePolicy") return t?.wallet?.errors?.updateFailed || t?.errors?.somethingWentWrong
    if (context === "deletePolicy") return t?.wallet?.errors?.deleteUnauthorized || t?.errors?.somethingWentWrong
    if (context === "sharePolicy") return t?.wallet?.errors?.shareFailed || t?.errors?.somethingWentWrong
    if (context === "revokeShare") return t?.wallet?.errors?.revokeFailed || t?.errors?.somethingWentWrong
    if (context === "question") return t?.wallet?.errors?.questionFailed || t?.wallet?.failedAnswer || t?.errors?.somethingWentWrong
    if (context === "batchUpload") return t?.wallet?.batchUpload?.saveFailed || t?.errors?.somethingWentWrong
    if (context === "copy") return t?.wallet?.errors?.copyFailed || t?.errors?.somethingWentWrong
    return t?.wallet?.errors?.generic || t?.errors?.somethingWentWrong
}

export function mapWalletErrorToMessage(
    error: unknown,
    t: any,
    context: WalletErrorContext = "generic"
): string {
    const message = normalizeError(error)
    const lower = message.toLowerCase()
    const upper = message.toUpperCase()
    if (context === "sharePolicy" && upper === "INVALID_EMAIL") return t.formErrors.invalidEmail
    if (context === "sharePolicy" && upper === "SELF_SHARE") return t.wallet.errors.selfShare
    // The generic sentence below is about asking questions too fast.
    if (context === "sharePolicy" && upper === "RATE_LIMITED") return t.family.errors.RATE_LIMITED

    // The session ended mid-action (journeys audit B11) — not «you may not do
    // this», which is what UNAUTHORIZED reads as.
    if (upper.includes("SESSION_EXPIRED")) {
        return t?.wallet?.errors?.sessionExpired || t?.apiErrors?.unauthorized || byContext(context, t)
    }

    if (upper.includes("AI_CONSENT_REQUIRED")) {
        return t?.common?.aiConsentRequired || byContext(context, t)
    }

    // deletePolicy kept the row because a document could not be removed from
    // storage (journeys audit A13). Not «you are not authorised» — the
    // deletePolicy context's default — and not silence.
    if (upper.includes("STORAGE_DELETE_FAILED")) {
        return t?.wallet?.errors?.deleteStorageFailed || byContext(context, t)
    }

    // The document gate refused or held the document BEFORE any model call
    // (lib/ingestion/document-gate.ts). The code after the prefix is one of
    // wallet.batchUpload.failures — the same copy every upload surface shows.
    // Before EXTRACTION_EMPTY and the generic DOCUMENT match: this is not a
    // failure to read, it is a verdict about what the file is.
    const gateMatch = /DOCUMENT_REJECTED_([A-Z_]+)/.exec(upper)
    if (gateMatch) {
        const spec = t?.wallet?.batchUpload?.failures?.[gateMatch[1]]
        if (spec?.title) return [spec.title, spec.detail].filter(Boolean).join(" ")
        return t?.analysis?.errors?.document || byContext(context, t)
    }

    // The document was read and carries no policy (lib/wallet/unread-policy).
    // Before the generic DOCUMENT/TIMEOUT matches: this is not a failure to
    // read, it is a file that is not a policy, and the copy must say so.
    if (upper.includes("EXTRACTION_EMPTY")) {
        return t?.analysis?.errors?.extractionEmpty || byContext(context, t)
    }

    // Zero-cost guardrail rejections on the Q&A path (guardUserText).
    if (upper.includes("QUESTION_TOO_LONG")) {
        return t?.wallet?.errors?.questionTooLong || byContext(context, t)
    }

    if (upper.includes("INPUT_REJECTED")) {
        return t?.wallet?.errors?.inputRejected || byContext(context, t)
    }

    // The extraction caps (lib/ai-spend/caps.ts, spend-breaker.ts): the
    // person's daily reading cap, and the platform pausing unpaid AI work.
    // Before the generic LIMIT / UNAVAILABLE matches — each has its own copy.
    if (upper.includes("INITIAL_EXTRACTION_USED")) {
        return t?.wallet?.initialExtractionUsed || byContext(context, t)
    }
    if (upper.includes("AI_DAILY_LIMIT")) {
        return t?.wallet?.errors?.aiDailyLimit || byContext(context, t)
    }
    if (upper.includes("AI_UNAVAILABLE")) {
        return t?.analysis?.errors?.unavailable || t?.wallet?.errors?.aiUnavailable || byContext(context, t)
    }

    // Anti-hammering backstop (enforceBillableCallPolicy). Kept before the
    // generic LIMIT checks — "RATE_LIMITED" must not fall through to them.
    if (upper.includes("RATE_LIMITED") || upper.includes("TOO_MANY_REQUESTS")) {
        return t?.wallet?.errors?.rateLimited || byContext(context, t)
    }

    // Check before the generic UPGRADE_REQUIRED — "AGENT_UPGRADE_REQUIRED"
    // contains that substring but needs the agent-plan message.
    if (upper.includes("AGENT_UPGRADE_REQUIRED")) {
        return t?.analysis?.errors?.agentUpgradeRequired || byContext(context, t)
    }

    if (upper.includes("AGENT_ANALYSIS_LIMIT")) {
        return t?.wallet?.errors?.limitReached || byContext(context, t)
    }

    if (upper.includes("UPGRADE_REQUIRED")) {
        return t?.wallet?.errors?.upgradeRequired || byContext(context, t)
    }

    if (
        upper.includes("TOKEN_LIMIT_BLOCKED") ||
        lower.includes("monthly_limit_reached") ||
        lower.includes("insufficient_tokens")
    ) {
        return t?.analysis?.errors?.tokenLimit || t?.wallet?.errors?.tokenLimit || byContext(context, t)
    }

    if (upper.includes("LIMIT_REACHED")) {
        return t?.wallet?.errors?.limitReached || byContext(context, t)
    }

    if (
        upper.includes("POLICY_LIMIT") ||
        lower.includes("policy limit") ||
        lower.includes("feature_locked") ||
        lower.includes("upgrade")
    ) {
        return t?.wallet?.errors?.limitReached || byContext(context, t)
    }

    if (
        upper.includes("UNAUTHORIZED") ||
        lower.includes("access denied") ||
        lower.includes("forbidden")
    ) {
        return t?.wallet?.errors?.unauthorized || t?.errors?.unauthorized || byContext(context, t)
    }

    if (lower.includes("policy not found")) {
        return t?.wallet?.errors?.policyNotFound || byContext(context, t)
    }

    if (lower.includes("no active agent")) {
        return t?.wallet?.errors?.noActiveAgent || byContext(context, t)
    }

    if (
        upper.includes("SCHEMA") ||
        lower.includes("modelmessage[] schema") ||
        lower.includes("messages do not match") ||
        lower.includes("invalid prompt")
    ) {
        return t?.analysis?.errors?.schema || byContext(context, t)
    }

    if (upper.includes("TIMEOUT") || lower.includes("timeout") || lower.includes("deadline")) {
        return t?.analysis?.errors?.timeout || byContext(context, t)
    }

    if (upper.includes("DOCUMENT") || lower.includes("document")) {
        return t?.analysis?.errors?.document || byContext(context, t)
    }

    if (upper.includes("AUTH") && lower.includes("ai")) {
        return t?.analysis?.errors?.auth || byContext(context, t)
    }

    if (
        upper.includes("EXTERNAL_SERVICE") ||
        lower.includes("ai service is not configured") ||
        lower.includes("service unavailable")
    ) {
        return t?.analysis?.errors?.unavailable || t?.wallet?.errors?.aiUnavailable || byContext(context, t)
    }

    if (lower.includes("failed to process your question")) {
        return t?.wallet?.errors?.questionFailed || byContext(context, t)
    }

    if (lower.includes("copy")) {
        return t?.wallet?.errors?.copyFailed || byContext(context, t)
    }

    return byContext(context, t)
}
