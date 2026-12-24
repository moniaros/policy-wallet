/**
 * The business-event registry: every notification PolicyWallet can send,
 * declared once.
 *
 * A PolicyWallet notification is not a reminder — it is the visible end of a
 * business event. This file is what makes that enforceable: the event is
 * declared here with its priority, its recipients, its retry and escalation
 * rules and its expiry, and every channel reads the SAME declaration. A channel
 * is transport. It holds no business logic, decides nothing, and cannot
 * disagree with another channel about what an event means, because there is
 * only one place where that is written down.
 *
 * Before this existed there were three ways to emit — `sendNotification`,
 * `notifyCounterparty`, and ~20 direct `db.notificationEvent.create` calls that
 * hardcoded `channel: 'in_app'` at the call site. Which one a caller happened to
 * reach for decided whether the user's preferences were honoured and which
 * channels were even reachable. That is per-channel business logic duplicated
 * across call sites, which is exactly what the architecture forbids.
 *
 * `status: 'planned'` is a first-class value. An event that ought to fire but
 * has no emitter yet is declared here and marked planned, so the gap is visible
 * and test-enforced rather than silently missing — which is how eleven of the
 * brief's required triggers came to emit nothing at all.
 */

// ── Vocabulary ───────────────────────────────────────────────────────────────

/**
 * `analytics` is not a delivery channel. It is a server-side mirror that shares
 * this table, and it is named so that no notification surface picks it up: rows
 * with `title: "conv_checkout_completed"` and a JSON body were being rendered to
 * customers as notifications, and counted on the unread badge.
 */
export type NotificationChannel =
    | "in_app"
    | "email"
    | "push"
    // Declared, not built. Present in the vocabulary so an event can express
    // that it WOULD use them and so adding transport later is one adapter file
    // rather than a change to every event that wants it.
    | "sms"
    | "whatsapp"
    | "webhook"
    // Staff channels: an operations alert belongs where operations already are.
    | "slack"
    | "teams"
    | "analytics"

export const DELIVERABLE_CHANNELS = [
    "in_app", "email", "push", "sms", "whatsapp", "webhook", "slack", "teams",
] as const

/** Channels a user is shown, and can read. Only in-app has read state. */
export const SURFACED_CHANNELS = ["in_app"] as const

export type NotificationPriority = "critical" | "high" | "normal" | "low"

export type NotificationCategory =
    | "security"
    | "billing"
    | "risk"
    | "policy"
    | "advisory"
    | "engagement"
    | "admin"
    | "analytics"

/**
 * Who the notification is for, resolved by the caller into a real user id. Kept
 * abstract here because the registry describes the EVENT, not one occurrence of
 * it: a renewal notifies the policy owner and, when there is one, their advisor.
 */
export type RecipientKind = "owner" | "advisor" | "counterparty" | "admin"

export interface RetryPolicy {
    /** Total delivery attempts including the first. 1 = no retry. */
    attempts: number
    backoff: "none" | "linear" | "exponential"
    /** First retry delay; exponential doubles it each time. */
    baseDelayMinutes: number
}

export interface EscalationRule {
    /** Escalate after this many consecutive delivery failures. */
    afterFailures?: number
    /** Escalate when still unread after this many hours (in-app only). */
    afterUnreadHours?: number
    notify: RecipientKind
    /** The event emitted when the threshold is crossed. */
    event: string
}

/** One sentence in each product language. Both arms are always present. */
export interface LocalizedCopy {
    el: string
    en: string
}

/**
 * The customer-facing default copy for an event — what a reader sees when the
 * emitter has nothing more specific to say.
 *
 * This is the field that makes "internal English never reaches a customer"
 * structural rather than disciplined: the generic executor
 * (lib/events/executor.ts) composes notifications from HERE, in both
 * languages, and an event cannot be declared without it. Before this existed,
 * the executor used `businessEvent` as the title and the events catalog's
 * `description` as the body — internal documentation strings, stored verbatim
 * in customer-visible columns ("AI extraction finished and the policy is
 * readable" in an otherwise Greek feed).
 *
 * An emitter that knows more (a count, a name, a figure) passes its own
 * bilingual copy to `emit` and this field is not consulted. It is also what
 * `lib/notifications/stored-content.ts` substitutes when a LEGACY row is found
 * still carrying internal prose.
 */
export interface NotificationCopy {
    title: LocalizedCopy
    message: LocalizedCopy
}

export interface NotificationEventDefinition {
    /**
     * What happened, in the language of the business. INTERNAL DOCUMENTATION —
     * English by convention, for operators and developers. It must never be
     * rendered to a user or stored in a notification row's title/message;
     * customer-facing text lives in `copy`.
     */
    businessEvent: string
    /**
     * The condition that fires it, naming the code seam so it stays checkable.
     * INTERNAL DOCUMENTATION — same rule as `businessEvent`.
     */
    triggerCondition: string
    /**
     * Bilingual customer-facing default copy. Required for every event a
     * person can read; `null` is allowed ONLY for `analytics` mirrors, which
     * are machine rows every notification surface filters out.
     */
    copy: NotificationCopy | null
    /**
     * What the ADVISOR reads when the event also goes to the owner. `copy` is
     * written to the owner («your policy»), and an owner's reason for a review
     * can be a birth or a divorce. `{client}` is the client's name as this
     * advisor may see it. Without this, the orchestrator does not tell the advisor.
     */
    advisorCopy?: NotificationCopy
    category: NotificationCategory
    priority: NotificationPriority
    /**
     * Channels this event delivers on. A channel whose transport is not
     * configured is not attempted and writes NO row — you cannot audit a
     * delivery the system was never capable of making. A channel refused by the
     * user DOES write a row, because honouring a choice is worth recording.
     */
    channels: NotificationChannel[]
    recipients: RecipientKind[]
    /**
     * Transactional events bypass preferences. Reserved for things a user
     * cannot meaningfully consent away from: a failed payment, a security
     * event, a confirmation of something they just did. Everything else is
     * suppressible, and the settings screen must be able to reach it.
     */
    transactional: boolean
    /** What the recipient is being asked to do, or null when purely informational. */
    requiredAction: string | null
    escalation: EscalationRule | null
    retry: RetryPolicy
    /**
     * After this, delivery is abandoned. A renewal reminder that arrives three
     * weeks late is worse than one that never came.
     */
    expiresAfterHours: number | null
    /** Where the audit trail lands, beyond the notification row itself. */
    audit: "notification_event" | "activity_log"
    status: "live" | "planned"
    /** For live events: the module that emits it. Checked by the guard test. */
    emittedBy?: string
    /**
     * The emitter builds this event's name at runtime (`conv_${type}`,
     * `type === "nps" ? … : …`), so a static scan cannot see it. Set explicitly
     * rather than loosening the has-an-emitter guard, which is the one that
     * catches a declared trigger nothing actually fires.
     */
    emittedDynamically?: boolean
    /** Notes for planned events, or caveats worth keeping next to the rule. */
    note?: string
}

// ── Shared policies ──────────────────────────────────────────────────────────

const NO_RETRY: RetryPolicy = { attempts: 1, backoff: "none", baseDelayMinutes: 0 }
const STANDARD_RETRY: RetryPolicy = { attempts: 3, backoff: "exponential", baseDelayMinutes: 15 }
const PERSISTENT_RETRY: RetryPolicy = { attempts: 5, backoff: "exponential", baseDelayMinutes: 30 }

const HOUR = 1
const DAY = 24
const WEEK = 7 * DAY

/** In-app + email + push: the default reach for anything a customer must see. */
const FULL_REACH: NotificationChannel[] = ["in_app", "email", "push"]
/** Things that belong in the product, not the inbox. */
const IN_APP_ONLY: NotificationChannel[] = ["in_app"]
/** Digests and drips: the inbox is the point. */
const EMAIL_LED: NotificationChannel[] = ["in_app", "email"]

// ── The registry ─────────────────────────────────────────────────────────────

export const NOTIFICATION_EVENTS: Record<string, NotificationEventDefinition> = {
    // ── Life events, profile, household, assets ──────────────────────────────

    life_event_recorded: {
        businessEvent: "The customer told us their life changed",
        copy: {
            title: { el: "Καταγράψαμε την αλλαγή σας", en: "We recorded your update" },
            message: { el: "Η αλλαγή στη ζωή σας καταγράφηκε και θα ληφθεί υπόψη στην εικόνα της κάλυψής σας.", en: "Your life change was recorded and will be reflected in your coverage picture." },
        },
        triggerCondition: "A customer declares a life change after onboarding",
        category: "risk",
        priority: "normal",
        channels: EMAIL_LED,
        recipients: ["owner"],
        transactional: true,
        requiredAction: "review_what_changed",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/events/decision-engine.ts",
        note: "Confirms we heard them. The RISK consequence is a separate event, because the two are different claims: one is 'recorded', the other is 'this changed your exposure'.",
    },

    profile_updated: {
        businessEvent: "The customer changed their profile, household or assets",
        copy: {
            title: { el: "Το προφίλ σας ενημερώθηκε", en: "Your profile was updated" },
            message: { el: "Οι αλλαγές στο προφίλ σας αποθηκεύτηκαν.", en: "The changes to your profile were saved." },
        },
        triggerCondition: "A profile write path commits and the risk fingerprint moves",
        category: "risk",
        priority: "low",
        channels: IN_APP_ONLY,
        recipients: ["owner"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: 14 * DAY,
        audit: "notification_event",
        status: "planned",
        note: "Deliberately NOT wired. A profile, household or asset edit already produces the notification that matters — the RISK consequence, via GAP_DETECTED / risk_level_changed off the same recalculation. (protection_score_changed was once part of that list; the protection score was removed from the product in Aug 2026 and that event no longer exists.) A second 'you changed something' ping for an edit the customer made ten seconds ago is noise, and noise is what makes people switch the useful ones off. The case that WOULD justify it is an ADVISOR editing a customer's profile, which is a security signal rather than a confirmation; that needs the advisor-edit path identified first, and inventing an emitter before then would fire it on the wrong half of the cases.",
    },

    questionnaire_completed: {
        businessEvent: "The customer finished a questionnaire",
        copy: {
            title: { el: "Ο πελάτης σας ολοκλήρωσε ένα ερωτηματολόγιο", en: "Your client completed a questionnaire" },
            message: { el: "Δείτε τις απαντήσεις για να συνεχίσετε την αξιολόγηση.", en: "Review the answers to continue the assessment." },
        },
        triggerCondition: "QuestionnaireInstance transitions to completed",
        category: "advisory",
        priority: "normal",
        channels: EMAIL_LED,
        recipients: ["advisor"],
        transactional: true,
        requiredAction: "review_responses",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "app/(protected)/agent/actions.ts",
    },

    questionnaire_received: {
        businessEvent: "An advisor sent the customer a questionnaire",
        copy: {
            title: { el: "Νέο ερωτηματολόγιο από τον σύμβουλό σας", en: "A new questionnaire from your advisor" },
            message: { el: "Απαντήστε το για να εντοπίσουμε κενά στην κάλυψή σας.", en: "Answer it so we can spot gaps in your cover." },
        },
        triggerCondition: "An advisor dispatches a QuestionnaireInstance",
        category: "advisory",
        priority: "normal",
        channels: FULL_REACH,
        recipients: ["owner"],
        transactional: false,
        requiredAction: "complete_questionnaire",
        escalation: { afterUnreadHours: 7 * DAY, notify: "advisor", event: "collaboration_unread_followup" },
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "app/(protected)/agent/actions.ts",
    },

    // ── Policy lifecycle ─────────────────────────────────────────────────────

    agent_document_added: {
        businessEvent: "An advisor attached a document to the customer's policy",
        copy: {
            title: { el: "Ο σύμβουλός σας πρόσθεσε ένα έγγραφο", en: "Your advisor added a document" },
            message: { el: "Ένα νέο έγγραφο προστέθηκε σε ασφαλιστήριό σας από τον σύμβουλό σας. Το ασφαλιστήριο επανεξετάζεται.", en: "Your advisor attached a new document to one of your policies. The policy is being re-read." },
        },
        triggerCondition: "addRenewalDocument by a user who is not the policy owner",
        category: "policy",
        priority: "normal",
        channels: FULL_REACH,
        recipients: ["owner"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "app/(protected)/wallet/actions.ts",
        note: "Spec v2 §12.3 / §25.3: silent advisor actions are not permitted. A new POLICY by the advisor already emitted policy_added; a DOCUMENT on an existing policy emitted nothing until Phase 0.6 (2026-09-23).",
    },
    policy_added: {
        businessEvent: "A policy was added to the wallet",
        copy: {
            title: { el: "Προστέθηκε νέο ασφαλιστήριο", en: "A new policy was added" },
            message: { el: "Ένα ασφαλιστήριο προστέθηκε στο πορτοφόλι σας.", en: "A policy was added to your wallet." },
        },
        triggerCondition: "Policy row created by upload, advisor or onboarding",
        category: "policy",
        priority: "normal",
        channels: IN_APP_ONLY,
        recipients: ["owner"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "app/(protected)/agent/actions.ts",
    },

    policy_updated: {
        businessEvent: "A policy's terms changed",
        copy: {
            title: { el: "Ένα ασφαλιστήριό σας ενημερώθηκε", en: "One of your policies was updated" },
            message: { el: "Τα στοιχεία ενός ασφαλιστηρίου σας άλλαξαν. Ρίξτε μια ματιά.", en: "The details of one of your policies changed. Take a look." },
        },
        advisorCopy: {
            title: { el: "Αλλαγή σε ασφαλιστήριο: {client}", en: "Policy updated: {client}" },
            message: { el: "Άλλαξαν τα στοιχεία ενός ασφαλιστηρίου. Δείτε τον φάκελο του πελάτη.", en: "The details of a policy changed. Open the client's record to see it." },
        },
        triggerCondition: "Policy update commits a change to cover, dates or premium",
        category: "policy",
        priority: "normal",
        channels: EMAIL_LED,
        // The owner, and the advisors holding a live grant over the policy: the
        // record they are working from just changed under them (PW-BRIDGE-01 I-22).
        recipients: ["owner", "advisor"],
        transactional: true,
        requiredAction: "review_change",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "app/(protected)/wallet/actions.ts",
    },

    policy_removed: {
        businessEvent: "A policy was removed from the wallet",
        copy: {
            title: { el: "Ένα ασφαλιστήριο αφαιρέθηκε", en: "A policy was removed" },
            message: { el: "Ένα ασφαλιστήριο αφαιρέθηκε από το πορτοφόλι σας. Αν δεν το κάνατε εσείς, επικοινωνήστε μαζί μας.", en: "A policy was removed from your wallet. If this wasn't you, contact us." },
        },
        advisorCopy: {
            title: { el: "Αφαιρέθηκε ασφαλιστήριο: {client}", en: "Policy removed: {client}" },
            message: { el: "Ένα ασφαλιστήριο αφαιρέθηκε από το πορτοφόλι του πελάτη.", en: "A policy was removed from the client's wallet." },
        },
        triggerCondition: "deletePolicy() commits",
        category: "policy",
        priority: "high",
        channels: EMAIL_LED,
        // ...and the advisors who could see it: it leaves their book too, and an
        // unexplained disappearance is indistinguishable from a bug (I-22).
        recipients: ["owner", "advisor"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 90 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "app/(protected)/wallet/actions.ts",
        note: "High, and emailed, because it is destructive and may not have been the owner who did it. This is the notification that lets someone notice.",
    },

    policy_shared: {
        businessEvent: "A policy was shared with an advisor",
        copy: {
            title: { el: "Ένα ασφαλιστήριο κοινοποιήθηκε μαζί σας", en: "A policy was shared with you" },
            message: { el: "Αποκτήσατε πρόσβαση σε ένα ασφαλιστήριο πελάτη.", en: "You were given access to a client's policy." },
        },
        triggerCondition: "An AccessGrant is created over a policy",
        category: "policy",
        priority: "normal",
        channels: EMAIL_LED,
        recipients: ["counterparty"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "lib/services/policy.service.ts",
    },

    policy_share_revoked: {
        businessEvent: "A policy share was withdrawn",
        copy: {
            title: { el: "Η πρόσβαση σε ένα ασφαλιστήριο ανακλήθηκε", en: "Access to a policy was withdrawn" },
            message: { el: "Δεν έχετε πλέον πρόσβαση σε ένα ασφαλιστήριο πελάτη σας.", en: "You no longer have access to a client's policy." },
        },
        triggerCondition: "revokeShare() sets an AccessGrant to revoked",
        category: "policy",
        priority: "normal",
        channels: EMAIL_LED,
        recipients: ["counterparty"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "app/(protected)/wallet/actions.ts",
        note: "The mirror of policy_shared, and declared for the same reason: the moment someone stops being able to see a policy is as much a fact about the arrangement as the moment they started. Without it the policy simply vanished from the advisor's book (PW-BRIDGE-01 I-04).",
    },

    policy_merged: {
        businessEvent: "Two records of one policy were merged",
        copy: {
            title: { el: "Τα ασφαλιστήρια συγχωνεύτηκαν", en: "Policies merged" },
            message: { el: "Δύο εγγραφές του ίδιου ασφαλιστηρίου έγιναν μία.", en: "Two records of the same policy became one." },
        },
        triggerCondition: "A PolicyMergeRequest is approved and applied",
        category: "policy",
        priority: "normal",
        channels: IN_APP_ONLY,
        recipients: ["owner"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/policy-merge.service.ts",
    },

    policy_merge_requested: {
        businessEvent: "Someone proposed merging two policy records",
        copy: {
            title: { el: "Εντοπίστηκε διπλό ασφαλιστήριο", en: "Duplicate policy detected" },
            message: { el: "Προτείναμε τη συγχώνευση δύο εγγραφών που μοιάζουν να είναι το ίδιο ασφαλιστήριο.", en: "We proposed merging two records that look like the same policy." },
        },
        triggerCondition: "PolicyMergeRequest created",
        category: "policy",
        priority: "normal",
        channels: EMAIL_LED,
        recipients: ["counterparty"],
        transactional: false,
        requiredAction: "approve_or_reject_merge",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 14 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/policy-merge.service.ts",
    },

    policy_merge_rejected: {
        businessEvent: "A proposed merge was rejected",
        copy: {
            title: { el: "Η συγχώνευση απορρίφθηκε", en: "Merge declined" },
            message: { el: "Το διπλό ασφαλιστήριο παραμένει ως ξεχωριστή εγγραφή.", en: "The duplicate policy stays as a separate record." },
        },
        triggerCondition: "PolicyMergeRequest transitions to rejected",
        category: "policy",
        priority: "normal",
        channels: IN_APP_ONLY,
        recipients: ["counterparty"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: 14 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/policy-merge.service.ts",
    },

    document_uploaded: {
        businessEvent: "A document was uploaded against a request",
        copy: {
            title: { el: "Ανέβηκε ένα έγγραφο", en: "A document was uploaded" },
            message: { el: "Ο πελάτης σας ανέβασε το έγγραφο που ζητήσατε.", en: "Your client uploaded the document you requested." },
        },
        triggerCondition: "DocumentRequest receives a PolicyDocument",
        category: "advisory",
        priority: "normal",
        channels: EMAIL_LED,
        recipients: ["counterparty"],
        transactional: true,
        requiredAction: "review_document",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "app/api/v1/collaboration/document-requests/[id]/route.ts",
    },

    document_requested: {
        businessEvent: "An advisor asked for a document",
        copy: {
            title: { el: "Ο σύμβουλός σας ζήτησε ένα έγγραφο", en: "Your advisor requested a document" },
            message: { el: "Ανεβάστε το έγγραφο για να συνεχίσει ο σύμβουλός σας.", en: "Upload the document so your advisor can continue." },
        },
        triggerCondition: "DocumentRequest created",
        category: "advisory",
        priority: "normal",
        channels: FULL_REACH,
        recipients: ["owner"],
        transactional: false,
        requiredAction: "upload_document",
        escalation: { afterUnreadHours: 7 * DAY, notify: "advisor", event: "collaboration_unread_followup" },
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "app/api/v1/collaboration/document-requests/route.ts",
    },

    // ── AI extraction & confidence ───────────────────────────────────────────

    policy_analyzed: {
        businessEvent: "AI extraction finished and the policy is readable",
        copy: {
            title: { el: "Η ανάλυση ολοκληρώθηκε", en: "Analysis complete" },
            message: { el: "Το ασφαλιστήριο διαβάστηκε και αναλύθηκε επιτυχώς.", en: "The policy was read and analysed successfully." },
        },
        triggerCondition: "PolicyAnalysisRun completes successfully",
        category: "risk",
        priority: "high",
        channels: FULL_REACH,
        recipients: ["owner"],
        transactional: false,
        requiredAction: "review_findings",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/policy.service.ts",
        note: "The payoff moment of the whole product, and often minutes after the customer navigated away. This is the strongest case for push in the app.",
    },

    policy_analysis_failed: {
        businessEvent: "AI extraction failed",
        copy: {
            title: { el: "Η ανάλυση δεν ολοκληρώθηκε", en: "Analysis not completed" },
            message: { el: "Δεν μπορέσαμε να διαβάσουμε το ασφαλιστήριο. Δοκιμάστε ξανά ή ανεβάστε ένα καθαρότερο αρχείο.", en: "We could not read the policy. Try again or upload a clearer file." },
        },
        triggerCondition: "PolicyAnalysisRun terminates in failed",
        category: "risk",
        priority: "high",
        channels: FULL_REACH,
        recipients: ["owner"],
        transactional: true,
        requiredAction: "retry_or_contact_support",
        escalation: { afterFailures: 3, notify: "admin", event: "admin_analysis_failure_spike" },
        retry: STANDARD_RETRY,
        expiresAfterHours: 14 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "lib/services/policy.service.ts",
        note: "Transactional: the customer handed us a document and is owed the outcome, good or bad. Silence reads as 'still working'.",
    },

    extraction_flagged: {
        businessEvent: "Extraction succeeded but confidence was too low to trust",
        copy: {
            title: { el: "Η αυτόματη ανάγνωση χρειάζεται έλεγχο", en: "The automatic read needs review" },
            message: { el: "Η αυτόματη ανάγνωση του εγγράφου δεν ήταν αρκετά αξιόπιστη και χρειάζεται ανθρώπινη ματιά.", en: "The automatic read of the document was not confident enough and needs a human look." },
        },
        triggerCondition: "An extracted field lands below the confidence floor",
        category: "risk",
        priority: "high",
        channels: EMAIL_LED,
        recipients: ["owner"],
        transactional: false,
        requiredAction: "confirm_extracted_values",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "app/(protected)/wallet/actions.ts",
        note: "This is the AI-confidence trigger. It fires on the reading we could not stand behind, which is the only confidence change a customer can act on. Until 2026-09-08 the one call site emitted it to the FLAGGING AGENT (`userId: dbUser.id`) while this declaration said `owner` and the copy spoke to the owner — the record was marked flagged and its owner heard nothing (PW-BRIDGE-01 I-09). The agent's triage need is a different event, below.",
    },

    extraction_flag_raised: {
        businessEvent: "An advisor flagged a reading as untrustworthy",
        copy: {
            title: { el: "Επισημάνθηκε ανάγνωση για έλεγχο", en: "A reading was flagged for review" },
            message: { el: "Καταγράφηκε επισήμανση για μια αυτόματη ανάγνωση που χρειάζεται έλεγχο.", en: "A flag was recorded on an automatic reading that needs review." },
        },
        triggerCondition: "flagPolicyExtraction() commits",
        category: "risk",
        priority: "normal",
        channels: IN_APP_ONLY,
        recipients: ["advisor"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: 90 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "app/(protected)/wallet/actions.ts",
        note: "The triage half of a flag, kept separate from `extraction_flagged` so the two audiences stop sharing one row. The admin triage queue reads THIS event, where the recipient is the person who raised the flag — reading the customer-facing event instead would have listed the customer as the flagger.",
    },

    ai_consent_request: {
        businessEvent: "An advisor asked to run AI analysis on the customer's documents",
        copy: {
            title: { el: "Αίτημα συγκατάθεσης για ανάλυση", en: "Consent request for analysis" },
            message: { el: "Ο σύμβουλός σας ζητά τη συγκατάθεσή σας για ανάλυση των εγγράφων σας.", en: "Your advisor asks for your consent to analyse your documents." },
        },
        triggerCondition: "An advisor requests AI processing consent",
        category: "advisory",
        priority: "high",
        channels: FULL_REACH,
        recipients: ["owner"],
        transactional: true,
        requiredAction: "grant_or_refuse_consent",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "app/(protected)/agent/actions.ts",
        note: "Transactional and audit-logged: this is a GDPR consent request, and the record of asking matters as much as the asking.",
    },

    // ── Risk, gaps, score, recommendations ───────────────────────────────────

    GAP_DETECTED: {
        businessEvent: "A coverage gap was found",
        copy: {
            title: { el: "Εντοπίσαμε κενό κάλυψης", en: "We found a coverage gap" },
            message: { el: "Ένα πιθανό κενό στην κάλυψή σας χρειάζεται τη ματιά σας.", en: "A possible gap in your cover needs your attention." },
        },
        triggerCondition: "A risk transitions into protection_gap between two RiskProfileVersions",
        category: "risk",
        priority: "high",
        channels: FULL_REACH,
        recipients: ["owner"],
        transactional: false,
        requiredAction: "review_gap",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/notifications/risk-events.ts",
        note: "SCREAMING_CASE is the one inconsistency kept deliberately: it is the key persisted in NotificationPreference rows and read by the settings screen, and renaming it would silently re-enable the stream for everyone who switched it off.",
    },

    // `protection_score_changed` lived here until Aug 2026. It told customers
    // "Η προστασία σας μειώθηκε" off a breadth average with unvalidated
    // severities, and the protection score was removed from the product
    // outright (run PW-MOBILE-TRANSFORM-01, halt H-001). The movements that
    // are real events — a gap opening, cover lost on a risk — have their own
    // entries (GAP_DETECTED, risk_level_changed). Do not re-register it.

    risk_level_changed: {
        businessEvent: "A specific risk changed status",
        copy: {
            title: { el: "Άλλαξε η κατάσταση ενός κινδύνου", en: "A risk changed status" },
            message: { el: "Ένας κίνδυνος άλλαξε κατάσταση.", en: "A risk changed status." },
        },
        triggerCondition: "diffVersions() reports a transition other than into protection_gap",
        category: "risk",
        priority: "normal",
        channels: IN_APP_ONLY,
        recipients: ["owner"],
        transactional: false,
        requiredAction: "review_risk",
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: 14 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/notifications/risk-events.ts",
        note: "In-app only on purpose. A risk CLOSING is good news and does not deserve an interruption; a risk OPENING is GAP_DETECTED, which does.",
    },

    recommendation_generated: {
        businessEvent: "New recommendations were produced",
        copy: {
            title: { el: "Νέες προτάσεις για εσάς", en: "New recommendations for you" },
            message: { el: "Με βάση όσα ξέρουμε για τη ζωή σας και τα ασφαλιστήριά σας.", en: "Based on what we know about your life and your policies." },
        },
        triggerCondition: "syncRecommendations() reports created > 0",
        category: "risk",
        priority: "normal",
        channels: IN_APP_ONLY,
        recipients: ["owner"],
        transactional: false,
        requiredAction: "review_recommendations",
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/notifications/risk-events.ts",
        note: "Batched: one notification for the run, never one per card. A person who gains six recommendations has learned one thing, not six.",
    },

    recommendation_dismissed: {
        businessEvent: "The customer dismissed a recommendation",
        copy: {
            title: { el: "Απορρίψατε μια πρόταση", en: "You dismissed a recommendation" },
            message: { el: "Η πρόταση δεν θα εμφανίζεται πλέον στη λίστα σας.", en: "The recommendation will no longer appear in your list." },
        },
        triggerCondition: "PATCH /api/v1/recommendations/[id] with action=dismiss",
        category: "risk",
        priority: "low",
        channels: ["analytics"],
        recipients: ["owner"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: null,
        audit: "notification_event",
        status: "live",
        emittedBy: "app/api/v1/recommendations/[id]/route.ts",
        emittedDynamically: true,
        note: "Recorded, not delivered. Notifying someone about their own click is noise; but a dismissal is the clearest signal a customer ever gives us and the advisor surfaces need it.",
    },

    recommendation_accepted: {
        businessEvent: "The customer acted on a recommendation",
        copy: {
            title: { el: "Προχωρήσατε μια πρόταση", en: "You actioned a recommendation" },
            message: { el: "Η πρόταση σημειώθηκε ως δρομολογημένη.", en: "The recommendation was marked as actioned." },
        },
        triggerCondition: "PATCH /api/v1/recommendations/[id] with action=actioned",
        category: "risk",
        priority: "normal",
        channels: ["analytics"],
        recipients: ["owner"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: null,
        audit: "notification_event",
        status: "live",
        emittedBy: "app/api/v1/recommendations/[id]/route.ts",
        emittedDynamically: true,
    },

    // ── Renewals ─────────────────────────────────────────────────────────────

    policy_expiring: {
        businessEvent: "A policy is approaching its renewal date",
        copy: {
            title: { el: "Ένα ασφαλιστήριο λήγει σύντομα", en: "A policy expires soon" },
            message: { el: "Πλησιάζει η ημερομηνία ανανέωσης ενός ασφαλιστηρίου σας.", en: "One of your policies is approaching its renewal date." },
        },
        triggerCondition: "renewal-check cron finds a policy inside a reminder milestone",
        category: "policy",
        priority: "high",
        channels: FULL_REACH,
        recipients: ["owner"],
        transactional: false,
        requiredAction: "review_renewal_options",
        escalation: null,
        retry: STANDARD_RETRY,
        // Deliberately short: a reminder for a renewal that has already passed is
        // worse than no reminder, so it must expire before the milestone does.
        expiresAfterHours: 3 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/renewal.service.ts",
    },

    green_card_expiry: {
        businessEvent: "A motor policy's green card is inside its expiry window",
        copy: {
            title: { el: "Η Πράσινη Κάρτα σας λήγει σύντομα", en: "Your green card expires soon" },
            message: { el: "Η Πράσινη Κάρτα ενός ασφαλιστηρίου αυτοκινήτου λήγει εντός 30 ημερών. Χωρίς αυτήν δεν αποδεικνύεται η ασφάλιση εκτός Ελλάδας — ζητήστε νέα από τον ασφαλιστή σας.", en: "A motor policy's green card expires within 30 days. Without it, cover cannot be shown abroad — ask your insurer for a new one." },
        },
        triggerCondition: "renewal-check cron finds vehicle.greenCardExpiryDate within 30 days (lib/renewals/green-card.ts)",
        category: "policy",
        priority: "normal",
        channels: FULL_REACH,
        recipients: ["owner"],
        transactional: false,
        requiredAction: "review_renewal_options",
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: 7 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/renewal.service.ts",
        note: "Spec v2 §14 / §22.3 GREEN_CARD_EXPIRY. The gap rule green_card_expiring fires only at analysis time; this is the calendar-driven reminder. Deduped per policy per expiry date.",
    },
    enfia_season: {
        businessEvent: "The pre-ENFIA season prompt for home policies",
        copy: {
            title: { el: "Ελέγξτε το ασφαλιστήριο κατοικίας σας για τη μείωση ΕΝΦΙΑ", en: "Check your home policy for the ENFIA reduction" },
            message: { el: "Η μείωση ΕΝΦΙΑ για ασφαλισμένες κατοικίες προϋποθέτει κάλυψη πυρκαγιάς, σεισμού και πλημμύρας. Δείτε τι καταγράφει το ασφαλιστήριό σας και ρωτήστε τον ασφαλιστή σας για ό,τι λείπει.", en: "The ENFIA reduction for insured homes requires fire, earthquake and flood cover. See what your policy records and ask your insurer about anything missing." },
        },
        triggerCondition: "enfia-season cron (1 November) finds an in-force home-family policy",
        category: "policy",
        priority: "low",
        channels: FULL_REACH,
        recipients: ["owner"],
        transactional: false,
        requiredAction: "review_gap",
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/enfia-season.service.ts",
        note: "Spec v2 §14 / §22.3 ENFIA_SEASON_ALERT. A prompt to CHECK, one per owner per year; eligibility itself is decided only by missing_enfia_components on a policy whose extraction stated all three perils (Law 4223/2013 art. 3 §7ζ, lib/gaps/provenance.ts).",
    },
    renewal_overdue: {
        businessEvent: "A policy passed its end date without being renewed",
        copy: {
            title: { el: "Ένα ασφαλιστήριο έληξε χωρίς ανανέωση", en: "A policy lapsed without renewal" },
            message: { el: "Η ημερομηνία λήξης πέρασε χωρίς ανανέωση — ίσως μένετε χωρίς κάλυψη.", en: "The end date passed without a renewal — you may be without cover." },
        },
        advisorCopy: {
            title: { el: "Έληξε χωρίς ανανέωση: {client}", en: "Lapsed without renewal: {client}" },
            message: { el: "Η ημερομηνία λήξης πέρασε και δεν έχει καταγραφεί ανανέωση.", en: "The end date passed and no renewal is recorded." },
        },
        triggerCondition: "renewal-check cron finds endDate in the past and no successor policy",
        category: "policy",
        priority: "critical",
        channels: FULL_REACH,
        recipients: ["owner", "advisor"],
        transactional: true,
        requiredAction: "renew_or_confirm_lapsed",
        escalation: { afterUnreadHours: 3 * DAY, notify: "advisor", event: "renewal_milestone" },
        retry: PERSISTENT_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "lib/services/renewal.service.ts",
        note: "Critical and transactional: the customer may now be uninsured, and for motor in Greece that is also unlawful. This is not a marketing reminder and cannot be switched off.",
    },

    renewal_milestone: {
        businessEvent: "An advisor's client has a renewal approaching",
        copy: {
            title: { el: "Πλησιάζει ανανέωση πελάτη", en: "A client renewal is approaching" },
            message: { el: "Ένας πελάτης σας έχει ανανέωση που πλησιάζει.", en: "One of your clients has a renewal coming up." },
        },
        triggerCondition: "renewal-check cron, for policies with an advisor relationship",
        category: "advisory",
        priority: "normal",
        channels: EMAIL_LED,
        recipients: ["advisor"],
        transactional: false,
        requiredAction: "contact_client",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 7 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/renewal.service.ts",
    },

    renewal_quote_requested: {
        businessEvent: "The customer asked for a renewal quote",
        copy: {
            title: { el: "Ζητήθηκε προσφορά ανανέωσης", en: "Renewal quote requested" },
            message: { el: "Ζητήθηκε προσφορά για την ανανέωση ενός ασφαλιστηρίου.", en: "A quote was requested for a policy renewal." },
        },
        advisorCopy: {
            title: { el: "Ζητήθηκε προσφορά ανανέωσης: {client}", en: "Renewal quote requested: {client}" },
            message: { el: "Ο πελάτης ζήτησε προσφορά για ανανέωση ασφαλιστηρίου.", en: "The client asked for a quote to renew a policy." },
        },
        triggerCondition: "A renewal quote request is submitted",
        category: "advisory",
        priority: "high",
        channels: EMAIL_LED,
        // BOTH parties: the owner gets their own confirmation copy, whose text
        // differs by whether any advisor could actually be reached. Declaring
        // only the advisor here was the I-09 drift — a registry that describes
        // fewer recipients than the caller emits to.
        recipients: ["owner", "advisor"],
        transactional: true,
        requiredAction: "provide_quote",
        escalation: { afterUnreadHours: 2 * DAY, notify: "admin", event: "admin_unanswered_quote" },
        retry: STANDARD_RETRY,
        expiresAfterHours: 14 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "app/(protected)/wallet/actions.ts",
    },

    renewal_outcome: {
        businessEvent: "A renewal was resolved",
        copy: {
            title: { el: "Αποτέλεσμα ανανέωσης", en: "Renewal outcome" },
            message: { el: "Μια εκκρεμότητα ανανέωσης έκλεισε. Δείτε το αποτέλεσμα.", en: "A pending renewal was resolved. See the outcome." },
        },
        triggerCondition: "PolicyRenewal reaches a terminal state",
        category: "policy",
        priority: "normal",
        channels: EMAIL_LED,
        recipients: ["owner"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "app/(protected)/renewals/actions.ts",
    },

    review_ready: {
        businessEvent: "An opted-in policyholder has an actionable insurance review",
        copy: {
            title: { en: "Your review is ready", el: "Η ανασκόπησή σας είναι έτοιμη" },
            message: { en: "Sign in to see what needs your attention.", el: "Συνδεθείτε για να δείτε τι χρειάζεται την προσοχή σας." },
        },
        triggerCondition: "Daily checkup-reminder job or a manual check by the owner, live subscription, explicit preferences and a relevant finding",
        category: "engagement", priority: "low", channels: EMAIL_LED, recipients: ["owner"], transactional: false,
        requiredAction: null, escalation: null, retry: STANDARD_RETRY, expiresAfterHours: 3 * DAY,
        audit: "notification_event", status: "live", emittedBy: "lib/review/monitor.ts",
    },
    prevention_reminder: {
        businessEvent: "The person explicitly scheduled a private prevention follow-up",
        copy: {
            title: { el: "Το μικρό βήμα που επιλέξατε", en: "The small step you chose" },
            message: { el: "Ζητήσατε μια υπενθύμιση. Δείτε την επιλογή σας στην ενότητα Πρόληψη & παροχές.", en: "You asked for a reminder. Review your choice in Prevention & benefits." },
        },
        triggerCondition: "Explicitly scheduled PreventionProgress row; unchanged source, owned current policy, not completed or dismissed",
        category: "engagement", priority: "low", channels: FULL_REACH, recipients: ["owner"], transactional: false,
        requiredAction: "claim_perk", escalation: null, retry: NO_RETRY, expiresAfterHours: 30 * DAY,
        audit: "notification_event", status: "live", emittedBy: "lib/prevention/reminders.ts",
        note: "No automatic health preference expansion; explicit per-item date. Generic copy contains no health or policy facts. Legacy check-up rows remain in their original scan.",
    },
    benefit_reminder: {
        businessEvent: "The person asked to be reminded about a policy's annual check-up on a date they chose",
        copy: {
            title: { el: "Υπενθύμιση παροχής", en: "Benefit reminder" },
            message: { el: "Δείτε την παροχή που θέλατε να θυμηθείτε στην ενότητα Πρόληψη και παροχές.", en: "Open Prevention & benefits to review the benefit you asked about." },
        },
        triggerCondition: "daily checkup-reminder scan finds a HealthBenefitUsage whose person-chosen remindAt has arrived, not yet reminded, not done and not marked «not relevant»",
        category: "engagement",
        priority: "low",
        channels: FULL_REACH,
        recipients: ["owner"],
        transactional: false,
        requiredAction: "claim_perk",
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/checkup-reminder.service.ts",
        note: "Prevention brief P1: the PERSON picks whether and when (the 15 January system send was retired 2026-09-24). Changing the date or marking the benefit done cancels by construction — the scan reads live state.",
    },
    daily_nudge: {
        businessEvent: "One general daily habit nudge for a person who opted in",
        copy: {
            title: { el: "Μικρό βήμα για σήμερα", en: "A small step for today" },
            message: { el: "Περπατήστε 15 λεπτά σήμερα.", en: "Take a 15-minute walk today." },
        },
        triggerCondition: "daily-nudge job, once per Athens day, only for users with dailyNudgeOptIn = true; the text is the day's nudge from lib/wellness/nudges.ts",
        category: "engagement",
        priority: "low",
        channels: ["push"],
        recipients: ["owner"],
        transactional: false,
        requiredAction: null,
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: 1 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/daily-nudge.service.ts",
        note: "Prevention brief: general habits, the same for everyone, off unless the person turns it on. Honours the person's own outbound switch and monthly ceiling like any engagement send.",
    },
    health_share_received: {
        businessEvent: "A customer shared a health snapshot with this advisor",
        copy: {
            title: { el: "Κοινοποίηση εικόνας υγείας", en: "Health picture shared" },
            message: { el: "Ένας πελάτης σας κοινοποίησε την εικόνα υγείας του.", en: "A customer shared their health picture with you." },
        },
        triggerCondition: "shareHealthWithAdvisor writes an active HealthShare with the person's explicit consent",
        category: "advisory",
        priority: "normal",
        channels: EMAIL_LED,
        recipients: ["advisor"],
        transactional: false,
        requiredAction: null,
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "app/(protected)/wellness/share-actions.ts",
        note: "Prevention brief P2: the notification carries NO health value — only that a share exists; the advisor reads the snapshot on the customer page, and each view is logged.",
    },
    perk_reminder: {
        businessEvent: "A policy in force records benefits worth using",
        copy: {
            title: { el: "Παροχές στο ασφαλιστήριό σας", en: "Benefits in your policy" },
            message: { el: "Ένα ασφαλιστήριό σας καταγράφει παροχές που μπορείτε να χρησιμοποιήσετε. Δείτε ποιες είναι και με ποιους όρους.", en: "One of your policies records benefits you can use. See which ones, and their terms." },
        },
        triggerCondition: "perk-reminders cron finds a policy in force with a recorded perk and no reminder about it in 90 days",
        category: "engagement",
        priority: "low",
        channels: EMAIL_LED,
        recipients: ["owner"],
        transactional: false,
        requiredAction: "claim_perk",
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: 3 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/perk-reminder.service.ts",
    },

    /**
     * A recurring condition of cover is coming due.
     *
     * The one genuinely new trigger the specialty lines introduce, and it exists
     * because those policies do not just pay out — they REQUIRE things, on a
     * schedule: annual servicing to the maker's instructions, certificates valid
     * throughout the period, an alarm that stays linked to a monitoring centre.
     * Breaching one of these does not reduce a claim, it removes the cover, and
     * nothing else in this registry watches for it.
     *
     * `high` rather than `normal`: the customer is paying for cover they may not
     * have. Deliberately NOT transactional — it is a reminder about their own
     * obligation, not a record of ours.
     *
     * Declared `planned` until the compliance scan that emits it ships. The
     * derivation is built (lib/insurance/policy-conditions.ts →
     * complianceObligations); what is missing is the cron that walks it.
     */
    obligation_due: {
        businessEvent: "A policy condition the customer must keep is coming due",
        copy: {
            title: { el: "Προϋπόθεση κάλυψης προς έλεγχο", en: "A condition of cover to check" },
            message: { el: "Μια υποχρέωση του ασφαλιστηρίου σας πλησιάζει στην προθεσμία της.", en: "An obligation on your policy is approaching its deadline." },
        },
        triggerCondition:
            "a compliance scan finds an acordData.conditions entry with a recurrence inside its reminder window",
        category: "policy",
        priority: "high",
        channels: EMAIL_LED,
        recipients: ["owner"],
        transactional: false,
        requiredAction: "confirm_condition_met",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 14 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/compliance/obligation-scan.ts",
    },

    // ── Claims ───────────────────────────────────────────────────────────────
    //
    // The brief asks for "new claim" and "claim status changes". This product has
    // no claims model — no table, no thread category, nothing that could produce
    // one. Declaring them `planned` records the requirement honestly; inventing an
    // emitter for a state nothing can reach would be worse than the gap.

    claim_opened: {
        businessEvent: "A claim was opened",
        copy: {
            title: { el: "Η δήλωση ζημιάς καταχωρήθηκε", en: "Your claim was opened" },
            message: { el: "Η δήλωση ζημιάς σας καταχωρήθηκε και θα σας ενημερώνουμε για την πορεία της.", en: "Your claim was opened and we will keep you posted on its progress." },
        },
        triggerCondition: "No source exists — the product has no claims model",
        category: "policy",
        priority: "critical",
        channels: FULL_REACH,
        recipients: ["owner", "advisor"],
        transactional: true,
        requiredAction: "track_claim",
        escalation: null,
        retry: PERSISTENT_RETRY,
        expiresAfterHours: 90 * DAY,
        audit: "activity_log",
        status: "planned",
        note: "Blocked on a claims model. Wiring is one entry here plus one emitter once Claim exists.",
    },

    claim_status_changed: {
        businessEvent: "A claim changed status",
        copy: {
            title: { el: "Η δήλωση ζημιάς σας ενημερώθηκε", en: "Your claim was updated" },
            message: { el: "Η κατάσταση της δήλωσης ζημιάς σας άλλαξε.", en: "The status of your claim changed." },
        },
        triggerCondition: "No source exists — the product has no claims model",
        category: "policy",
        priority: "high",
        channels: FULL_REACH,
        recipients: ["owner"],
        transactional: true,
        requiredAction: "review_claim",
        escalation: null,
        retry: PERSISTENT_RETRY,
        expiresAfterHours: 90 * DAY,
        audit: "activity_log",
        status: "planned",
        note: "Blocked on a claims model.",
    },

    // ── Advisory & collaboration ─────────────────────────────────────────────

    collaboration_message: {
        businessEvent: "A message was sent in an advisory thread",
        copy: {
            title: { el: "Νέο μήνυμα", en: "New message" },
            message: { el: "Έχετε νέο μήνυμα στη συνεργασία σας.", en: "You have a new message in your collaboration." },
        },
        triggerCondition: "CollaborationMessage created",
        category: "advisory",
        priority: "high",
        channels: FULL_REACH,
        recipients: ["counterparty"],
        transactional: false,
        requiredAction: "read_and_reply",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/collaboration.service.ts",
    },

    collaboration_thread_assigned: {
        businessEvent: "An advisory thread was assigned",
        copy: {
            title: { el: "Σας ανατέθηκε μια συζήτηση", en: "A thread was assigned to you" },
            message: { el: "Μια συζήτηση συνεργασίας ανατέθηκε σε εσάς.", en: "A collaboration thread was assigned to you." },
        },
        triggerCondition: "CollaborationThread assignee changes",
        category: "advisory",
        priority: "normal",
        channels: EMAIL_LED,
        recipients: ["counterparty"],
        transactional: true,
        requiredAction: "take_ownership",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 14 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/collaboration.service.ts",
    },

    collaboration_action_assigned: {
        businessEvent: "An action was assigned in a thread",
        copy: {
            title: { el: "Σας ανατέθηκε μια ενέργεια", en: "An action was assigned to you" },
            message: { el: "Μια ενέργεια σε συζήτηση συνεργασίας περιμένει από εσάς.", en: "An action in a collaboration thread is waiting on you." },
        },
        triggerCondition: "CollaborationAction created with an assignee",
        category: "advisory",
        priority: "normal",
        channels: EMAIL_LED,
        recipients: ["counterparty"],
        transactional: false,
        requiredAction: "complete_action",
        escalation: { afterUnreadHours: 3 * DAY, notify: "counterparty", event: "collaboration_action_overdue" },
        retry: STANDARD_RETRY,
        expiresAfterHours: 14 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/collaboration.service.ts",
    },

    collaboration_action_overdue: {
        businessEvent: "An assigned action passed its due date",
        copy: {
            title: { el: "Μια ενέργεια καθυστερεί", en: "An action is overdue" },
            message: { el: "Μια ανατεθειμένη ενέργεια πέρασε την προθεσμία της.", en: "An assigned action passed its due date." },
        },
        triggerCondition: "collaboration-reminders cron finds an open action past due",
        category: "advisory",
        priority: "high",
        channels: EMAIL_LED,
        recipients: ["counterparty"],
        transactional: false,
        requiredAction: "complete_action",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 7 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/collaboration-reminders.service.ts",
    },

    collaboration_unread_followup: {
        businessEvent: "A shared message has no subsequent reply",
        copy: {
            title: { el: "Μήνυμα χωρίς απάντηση", en: "Message awaiting a reply" },
            message: { el: "Ένα μήνυμα στη συζήτησή σας παραμένει χωρίς απάντηση.", en: "A message in your conversation is awaiting a reply." },
        },
        triggerCondition: "collaboration-reminders cron finds a shared message without a reply after two hours",
        category: "advisory",
        priority: "normal",
        channels: EMAIL_LED,
        recipients: ["counterparty"],
        transactional: false,
        requiredAction: "read_and_reply",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 7 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/collaboration-reminders.service.ts",
    },

    collaboration_daily_digest: {
        businessEvent: "A day's advisory activity, summarised",
        copy: {
            title: { el: "Καθημερινή σύνοψη", en: "Daily digest" },
            message: { el: "Η σύνοψη της ημέρας από τις συνεργασίες σας.", en: "The day's summary from your collaborations." },
        },
        triggerCondition: "collaboration-reminders cron, at most once daily and only after new activity",
        category: "advisory",
        priority: "low",
        channels: EMAIL_LED,
        recipients: ["counterparty"],
        transactional: false,
        requiredAction: null,
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: 2 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/collaboration-reminders.service.ts",
    },

    family_member_joined: {
        businessEvent: "A family-wallet invite was accepted",
        copy: {
            title: { el: "Νέο μέλος στο οικογενειακό σας πορτοφόλι", en: "A new member joined your family wallet" },
            message: { el: "Ένα μέλος της οικογένειας βλέπει πλέον τα ασφαλιστήρια που δεν έχετε κρατήσει ιδιωτικά.", en: "A family member now sees the policies you have not kept private." },
        },
        triggerCondition: "applyInviteRedemption consumes a `family` invite (both sides are told)",
        category: "policy",
        priority: "high",
        channels: FULL_REACH,
        recipients: ["owner", "counterparty"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "lib/invites/redeem-invite.ts",
        note: "Spec v2 §13 / §25.3: the moment another person gains sight of a wallet is one both people are entitled to know about. Transactional and unsuppressible.",
    },
    family_member_left: {
        businessEvent: "A family-wallet membership ended",
        copy: {
            title: { el: "Το οικογενειακό πορτοφόλι άλλαξε", en: "Your family wallet changed" },
            message: { el: "Μια πρόσβαση στο οικογενειακό πορτοφόλι έκλεισε.", en: "An access to the family wallet ended." },
        },
        triggerCondition: "endFamilyMembership by the owner (remove) or the member (leave); the OTHER side is told",
        category: "policy",
        priority: "high",
        channels: FULL_REACH,
        recipients: ["counterparty"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "app/(protected)/account/family/actions.ts",
        note: "Spec v2 §13: the inverse of family_member_joined, told to the party who did not act.",
    },
    advisor_assigned: {
        businessEvent: "An advisor and a customer were connected",
        copy: {
            title: { el: "Συνδεθήκατε με σύμβουλο", en: "You are connected with an advisor" },
            message: { el: "Η σύνδεση συμβούλου και πελάτη ενεργοποιήθηκε.", en: "The advisor and client connection is now active." },
        },
        advisorCopy: {
            title: { el: "Νέα σύνδεση: {client}", en: "New connection: {client}" },
            message: { el: "Η σύνδεση με τον πελάτη είναι ενεργή. Βλέπετε όσα ασφαλιστήρια σας κοινοποιεί.", en: "The connection with the client is active. You see the policies they share with you." },
        },
        triggerCondition: "CustomerRelationship becomes active",
        category: "advisory",
        priority: "high",
        channels: EMAIL_LED,
        recipients: ["owner", "advisor"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "app/(protected)/wallet/actions.ts",
        note: "Transactional and audit-logged: this is the moment another person gains sight of the customer's policies, and they are entitled to know it happened.",
    },

    customer_transferred: {
        businessEvent: "A customer was moved between advisors",
        copy: {
            title: { el: "Αλλαγή συμβούλου", en: "Advisor change" },
            message: { el: "Η συνεργασία μεταφέρθηκε σε άλλον σύμβουλο.", en: "The relationship was transferred to another advisor." },
        },
        advisorCopy: {
            title: { el: "Αλλαγή συμβούλου: {client}", en: "Advisor change: {client}" },
            message: { el: "Ο πελάτης μεταφέρθηκε σε άλλον σύμβουλο.", en: "The client was transferred to another advisor." },
        },
        triggerCondition: "CustomerRelationship agentUserId changes",
        category: "advisory",
        priority: "high",
        channels: EMAIL_LED,
        recipients: ["owner", "advisor"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "lib/services/team.service.ts",
    },

    advisor_relationship_ended: {
        businessEvent: "An advisor and a customer were disconnected",
        copy: {
            title: { el: "Η συνεργασία τερματίστηκε", en: "The connection has ended" },
            message: { el: "Η σύνδεση συμβούλου και πελάτη τερματίστηκε και η πρόσβαση σταμάτησε.", en: "The advisor and client connection ended, and access has stopped." },
        },
        advisorCopy: {
            title: { el: "Τέλος συνεργασίας: {client}", en: "Connection ended: {client}" },
            message: { el: "Η σύνδεση με τον πελάτη τερματίστηκε και η πρόσβασή σας σταμάτησε.", en: "The connection with the client ended, and your access has stopped." },
        },
        triggerCondition: "CustomerRelationship becomes terminated, from either side",
        category: "advisory",
        priority: "high",
        channels: EMAIL_LED,
        recipients: ["owner", "advisor"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "app/(protected)/agent/relationship-actions.ts",
        note: "The exact inverse of advisor_assigned, and transactional for the same reason: if the moment another person GAINS sight of your policies is one you are entitled to know about, so is the moment it ends — whichever side ended it. Emitted to the party who did NOT act; telling someone what they just did is noise (PW-BRIDGE-01 I-05, I-06).",
    },

    policy_details_confirmed: {
        businessEvent: "An advisor confirmed the extracted values on a policy",
        copy: {
            title: { el: "Τα στοιχεία του ασφαλιστηρίου σας επιβεβαιώθηκαν", en: "Your policy's details were confirmed" },
            message: { el: "Ο σύμβουλός σας έλεγξε και επιβεβαίωσε τα στοιχεία που διαβάστηκαν από το έγγραφο.", en: "Your advisor reviewed and confirmed the details read from the document." },
        },
        triggerCondition: "confirmPolicyReview() commits, with an agent as the actor",
        category: "policy",
        priority: "normal",
        channels: EMAIL_LED,
        recipients: ["owner"],
        transactional: true,
        requiredAction: "review_change",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "app/(protected)/wallet/actions.ts",
        note: "Confirming a review OVERWRITES the owner's insurerName, policyNumber, dates, premium and sum insured, and removes the «unverified» badge — the record becomes authoritative because a person said so. The person whose record it is was told nothing (PW-BRIDGE-01 I-08). Same class as policy_updated, which is why it carries the same review action.",
    },

    branded_report_generated: {
        businessEvent: "An advisor generated a branded report about a customer's policy",
        copy: {
            title: { el: "Δημιουργήθηκε αναφορά για ασφαλιστήριό σας", en: "A report about your policy was produced" },
            message: { el: "Ο σύμβουλός σας δημιούργησε μια αναφορά με βάση τα ευρήματα αυτού του ασφαλιστηρίου.", en: "Your advisor produced a report based on this policy's findings." },
        },
        triggerCondition: "The branded-report route renders a report for a policy the agent can see",
        category: "advisory",
        priority: "normal",
        channels: IN_APP_ONLY,
        recipients: ["owner"],
        transactional: false,
        requiredAction: null,
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "app/api/v1/agent/policies/[id]/branded-report/route.ts",
        note: "A read path, so it changes nothing — but a document about someone's cover now exists in someone else's hands, including findings still under review, and the person it describes had no record of it (PW-BRIDGE-01 I-17). In-app only and deduped per policy per day: this is a trace to look back on, not an alert.",
    },

    proposal_received: {
        businessEvent: "An advisor sent a proposal",
        copy: {
            title: { el: "Νέα πρόταση από τον σύμβουλό σας", en: "A new proposal from your advisor" },
            message: { el: "Ο σύμβουλός σας σάς έστειλε μια πρόταση για αξιολόγηση.", en: "Your advisor sent you a proposal to review." },
        },
        triggerCondition: "Proposal created",
        category: "advisory",
        priority: "high",
        channels: FULL_REACH,
        recipients: ["owner"],
        transactional: false,
        requiredAction: "review_proposal",
        escalation: { afterUnreadHours: 5 * DAY, notify: "advisor", event: "collaboration_unread_followup" },
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "app/api/v1/collaboration/proposals/route.ts",
    },

    proposal_accepted: {
        businessEvent: "A proposal was accepted",
        copy: {
            title: { el: "Η πρόταση έγινε δεκτή", en: "Proposal accepted" },
            message: { el: "Ο πελάτης σας αποδέχθηκε την πρόταση.", en: "Your client accepted the proposal." },
        },
        triggerCondition: "Proposal transitions to accepted",
        category: "advisory",
        priority: "high",
        channels: EMAIL_LED,
        recipients: ["counterparty"],
        transactional: true,
        requiredAction: "issue_policy",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "app/api/v1/collaboration/proposals/[id]/route.ts",
    },

    proposal_declined: {
        businessEvent: "A proposal was declined",
        copy: {
            title: { el: "Η πρόταση απορρίφθηκε", en: "Proposal declined" },
            message: { el: "Ο πελάτης σας απέρριψε την πρόταση.", en: "Your client declined the proposal." },
        },
        triggerCondition: "Proposal transitions to declined",
        category: "advisory",
        priority: "normal",
        channels: EMAIL_LED,
        recipients: ["counterparty"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 14 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "app/api/v1/collaboration/proposals/[id]/route.ts",
    },

    proposal_counter_offer: {
        businessEvent: "A counter-offer was made on a proposal",
        copy: {
            title: { el: "Αντιπρόταση στην πρότασή σας", en: "A counter-offer on your proposal" },
            message: { el: "Έγινε αντιπρόταση — δείτε τους νέους όρους.", en: "A counter-offer was made — see the new terms." },
        },
        triggerCondition: "Proposal receives a counter-offer",
        category: "advisory",
        priority: "high",
        channels: EMAIL_LED,
        recipients: ["counterparty"],
        transactional: false,
        requiredAction: "review_counter_offer",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 14 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "app/api/v1/collaboration/proposals/[id]/route.ts",
    },

    opportunity_created: {
        businessEvent: "An advisory opportunity was opened",
        copy: {
            title: { el: "Νέα ευκαιρία", en: "New opportunity" },
            message: { el: "Άνοιξε μια νέα συμβουλευτική ευκαιρία για πελάτη σας.", en: "A new advisory opportunity opened for one of your clients." },
        },
        triggerCondition: "Opportunity created",
        category: "advisory",
        priority: "normal",
        channels: IN_APP_ONLY,
        recipients: ["advisor"],
        transactional: true,
        requiredAction: "work_opportunity",
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "app/(protected)/wallet/actions.ts",
    },

    team_invite: {
        businessEvent: "Someone was invited to an advisory team",
        copy: {
            title: { el: "Πρόσκληση σε ομάδα", en: "Team invitation" },
            message: { el: "Σας προσκάλεσαν σε μια συμβουλευτική ομάδα.", en: "You were invited to an advisory team." },
        },
        triggerCondition: "TenantMembership invite issued",
        category: "advisory",
        priority: "high",
        channels: EMAIL_LED,
        recipients: ["counterparty"],
        transactional: true,
        requiredAction: "accept_or_decline_invite",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 14 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "lib/services/team.service.ts",
    },

    team_invite_accepted: {
        businessEvent: "A team invitation was accepted",
        copy: {
            title: { el: "Η πρόσκληση έγινε δεκτή", en: "Invitation accepted" },
            message: { el: "Η πρόσκληση στην ομάδα σας έγινε δεκτή.", en: "Your team invitation was accepted." },
        },
        triggerCondition: "TenantMembership transitions to active",
        category: "advisory",
        priority: "normal",
        channels: EMAIL_LED,
        recipients: ["counterparty"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 14 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "lib/services/team.service.ts",
    },

    // ── Billing & subscription ───────────────────────────────────────────────

    payment_failed: {
        businessEvent: "A subscription payment failed",
        copy: {
            title: { el: "Η πληρωμή σας απέτυχε", en: "Your payment failed" },
            message: { el: "Η πληρωμή της συνδρομής σας δεν ολοκληρώθηκε. Ενημερώστε τον τρόπο πληρωμής σας.", en: "Your subscription payment did not go through. Update your payment method." },
        },
        triggerCondition: "Stripe invoice.payment_failed marks the subscription past_due",
        category: "billing",
        priority: "critical",
        channels: FULL_REACH,
        recipients: ["owner"],
        transactional: true,
        requiredAction: "update_payment_method",
        escalation: { afterFailures: 3, notify: "admin", event: "admin_dunning_exhausted" },
        retry: PERSISTENT_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "lib/services/billing/stripe-lifecycle.ts",
        note: "The sharpest gap the audit found: the subscription was flipped to past_due and the customer was told nothing, losing paid features silently. Transactional — nobody consents away from being told their card failed.",
    },

    subscription_expired: {
        businessEvent: "A subscription ended",
        copy: {
            title: { el: "Η συνδρομή σας έληξε", en: "Your subscription has ended" },
            message: { el: "Ο λογαριασμός σας επέστρεψε στο δωρεάν πλάνο. Τα ασφαλιστήρια και τα δεδομένα σας παραμένουν.", en: "Your account is back on the free plan. Your policies and data are still in your wallet." },
        },
        triggerCondition: "Stripe customer.subscription.deleted, or the period lapses unrenewed",
        category: "billing",
        priority: "critical",
        channels: FULL_REACH,
        recipients: ["owner"],
        transactional: true,
        requiredAction: "resubscribe_or_export_data",
        escalation: null,
        retry: PERSISTENT_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "lib/services/billing/stripe-lifecycle.ts",
    },

    subscription_upgraded: {
        businessEvent: "The customer changed plan",
        copy: {
            title: { el: "Το πλάνο σας άλλαξε", en: "Your plan changed" },
            message: { el: "Η αλλαγή του πλάνου σας ολοκληρώθηκε.", en: "Your plan change is complete." },
        },
        triggerCondition: "Subscription plan changes on a Stripe lifecycle event",
        category: "billing",
        priority: "high",
        channels: EMAIL_LED,
        recipients: ["owner"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "lib/services/billing/stripe-lifecycle.ts",
    },

    subscription_started: {
        businessEvent: "A paid subscription or trial began",
        copy: {
            title: { el: "Το πλάνο σας είναι ενεργό", en: "Your plan is active" },
            message: { el: "Η συνδρομή σας ξεκίνησε. Τα στοιχεία της βρίσκονται στη σελίδα της συνδρομής σας.", en: "Your subscription has started. Its details are on your subscription page." },
        },
        triggerCondition: "A verified Stripe checkout grants a subscription",
        category: "billing",
        priority: "high",
        channels: EMAIL_LED,
        recipients: ["owner"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: PERSISTENT_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "lib/billing/subscription-notices.ts",
        note: "Written confirmation of the contract: plan, price, next charge, how to stop.",
    },

    renewal_stopped: {
        businessEvent: "The customer stopped automatic renewal",
        copy: {
            title: { el: "Η ανανέωση διακόπηκε", en: "Renewal is off" },
            message: { el: "Το πλάνο σας μένει ενεργό έως το τέλος της περιόδου, χωρίς νέα χρέωση συνδρομής.", en: "Your plan stays active to the end of the period, with no new subscription charge." },
        },
        triggerCondition: "Automatic renewal goes from on to off, in the app or at Stripe",
        category: "billing",
        priority: "high",
        channels: EMAIL_LED,
        recipients: ["owner"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: PERSISTENT_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "lib/billing/subscription-notices.ts",
        note: "Proof for the customer that the cancellation was recorded.",
    },

    upcoming_charge: {
        businessEvent: "A trial or a yearly period is about to be charged",
        copy: {
            title: { el: "Πλησιάζει χρέωση της συνδρομής σας", en: "A subscription charge is near" },
            message: { el: "Η ημερομηνία βρίσκεται στη σελίδα της συνδρομής σας.", en: "The date is on your subscription page." },
        },
        triggerCondition: "3 days before a trial ends, 14 days before a yearly renewal",
        category: "billing",
        priority: "high",
        channels: EMAIL_LED,
        recipients: ["owner"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: PERSISTENT_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "lib/billing/subscription-notices.ts",
        note: "Monthly renewals are left out on purpose.",
    },

    bonus_credits_granted: {
        businessEvent: "Credits were granted to the account",
        copy: {
            title: { el: "Προστέθηκαν credits", en: "Credits added" },
            message: { el: "Πιστώθηκαν επιπλέον credits στον λογαριασμό σας.", en: "Bonus credits were added to your account." },
        },
        triggerCondition: "A credit grant commits",
        category: "billing",
        priority: "normal",
        channels: IN_APP_ONLY,
        recipients: ["owner"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "notification_event",
        status: "planned",
        note: "Was `live`, and the clearest case in this registry of a declared trigger that never fired. Its only emitter was the day-30 churn email, which granted nothing: the sole code path that moves a credit balance is the admin `grantTokens` action. So a daily cron wrote «Πιστώθηκαν επιπλέον credits στον λογαριασμό σας» into the customer's notification list, past tense, for a credit that did not exist. Wiring is one emitter at the point a grant COMMITS — never at the point one is announced.",
    },

    // ── Engagement ───────────────────────────────────────────────────────────

    weekly_digest: {
        businessEvent: "The week's activity, summarised",
        copy: {
            title: { el: "Η εβδομάδα σας στο PolicyWallet", en: "Your week at PolicyWallet" },
            message: { el: "Η εβδομαδιαία σύνοψη του χαρτοφυλακίου σας.", en: "Your weekly portfolio summary." },
        },
        triggerCondition: "weekly-digest cron, for policyholders and advisors with something to report",
        category: "engagement",
        priority: "low",
        channels: EMAIL_LED,
        recipients: ["owner"],
        transactional: false,
        requiredAction: null,
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: 5 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/weekly-digest.service.ts",
    },

    churn_prevention: {
        businessEvent: "An at-risk customer needs re-engaging",
        copy: {
            title: { el: "Συνεχίστε από εκεί που μείνατε", en: "Pick up where you left off" },
            message: { el: "Σας στείλαμε ένα email για να συνεχίσετε από εκεί που μείνατε.", en: "We sent you an email to pick up where you left off." },
        },
        triggerCondition: "churn-prevention cron scores a user as at risk",
        category: "engagement",
        priority: "low",
        channels: EMAIL_LED,
        recipients: ["owner"],
        transactional: false,
        requiredAction: null,
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: WEEK,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/churn-prevention.service.ts",
    },

    engagement_welcome: {
        businessEvent: "A new customer joined",
        copy: {
            title: { el: "Καλώς ήρθατε στο PolicyWallet", en: "Welcome to PolicyWallet" },
            message: { el: "Σας στείλαμε ένα email καλωσορίσματος με τα πρώτα βήματα.", en: "We sent you a welcome email with the first steps." },
        },
        triggerCondition: "engagement-drip cron, day 0",
        category: "engagement",
        priority: "low",
        channels: EMAIL_LED,
        recipients: ["owner"],
        transactional: false,
        requiredAction: "add_first_policy",
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: 3 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/engagement-drip.service.ts",
    },

    engagement_day3: {
        businessEvent: "A customer is three days in",
        copy: {
            title: { el: "Το επόμενο βήμα σας", en: "Your next step" },
            message: { el: "Σας στείλαμε ένα email με το επόμενο βήμα: το πρώτο σας ασφαλιστήριο.", en: "We sent you an email with the next step: your first policy." },
        },
        triggerCondition: "engagement-drip cron, day 3, still not activated",
        category: "engagement",
        priority: "low",
        channels: EMAIL_LED,
        recipients: ["owner"],
        transactional: false,
        requiredAction: "add_first_policy",
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: 3 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/engagement-drip.service.ts",
    },

    engagement_day7: {
        businessEvent: "A customer is a week in",
        copy: {
            title: { el: "Η πρώτη σας εβδομάδα", en: "Your first week" },
            message: { el: "Σας στείλαμε μια εικόνα της κάλυψής σας μετά την πρώτη εβδομάδα.", en: "We sent you a picture of your cover after your first week." },
        },
        triggerCondition: "engagement-drip cron, day 7, still not activated",
        category: "engagement",
        priority: "low",
        channels: EMAIL_LED,
        recipients: ["owner"],
        transactional: false,
        requiredAction: "add_first_policy",
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: 3 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/engagement-drip.service.ts",
    },

    achievement_unlocked: {
        businessEvent: "The customer unlocked an achievement",
        copy: {
            title: { el: "Νέο επίτευγμα", en: "Achievement unlocked" },
            message: { el: "Κερδίσατε ένα νέο επίτευγμα.", en: "You unlocked a new achievement." },
        },
        triggerCondition: "An achievement's condition is first satisfied",
        category: "engagement",
        priority: "low",
        channels: IN_APP_ONLY,
        recipients: ["owner"],
        transactional: false,
        requiredAction: null,
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: 30 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/achievements.service.ts",
        note: "One event, with the achievement id in relatedObjectId. It used to be fifteen event types (`achievement_first_policy`, …), which meant the registry could never be complete and no preference could ever address the stream.",
    },

    feedback_nps: {
        businessEvent: "The customer left an NPS score",
        copy: {
            title: { el: "Λάβαμε την αξιολόγησή σας", en: "We received your rating" },
            message: { el: "Ευχαριστούμε — η γνώμη σας καταγράφηκε.", en: "Thank you — your feedback was recorded." },
        },
        triggerCondition: "POST /api/v1/feedback with type=nps",
        category: "engagement",
        priority: "low",
        channels: ["analytics"],
        recipients: ["owner"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: null,
        audit: "notification_event",
        status: "live",
        emittedBy: "app/api/v1/feedback/route.ts",
        emittedDynamically: true,
    },

    feedback_article: {
        businessEvent: "The customer rated a help article",
        copy: {
            title: { el: "Λάβαμε την αξιολόγηση του άρθρου", en: "We received your article rating" },
            message: { el: "Ευχαριστούμε — η αξιολόγησή σας καταγράφηκε.", en: "Thank you — your rating was recorded." },
        },
        triggerCondition: "POST /api/v1/feedback with type=article",
        category: "engagement",
        priority: "low",
        channels: ["analytics"],
        recipients: ["owner"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: null,
        audit: "notification_event",
        status: "live",
        emittedBy: "app/api/v1/feedback/route.ts",
        emittedDynamically: true,
    },

    // ── Security ─────────────────────────────────────────────────────────────

    login_success: {
        businessEvent: "A sign-in happened",
        copy: {
            title: { el: "Νέα σύνδεση στον λογαριασμό σας", en: "New sign-in to your account" },
            message: { el: "Έγινε σύνδεση στον λογαριασμό σας. Αν δεν ήσασταν εσείς, αλλάξτε κωδικό.", en: "Your account was signed in to. If this wasn't you, change your password." },
        },
        triggerCondition: "A session is established",
        category: "security",
        priority: "low",
        channels: ["analytics"],
        recipients: ["owner"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: null,
        audit: "activity_log",
        status: "live",
        emittedBy: "app/auth/callback/route.ts",
    },

    password_change: {
        businessEvent: "The account password changed",
        copy: {
            title: { el: "Ο κωδικός σας άλλαξε", en: "Your password changed" },
            message: { el: "Ο κωδικός του λογαριασμού σας άλλαξε. Αν δεν το κάνατε εσείς, επικοινωνήστε μαζί μας αμέσως.", en: "Your account password changed. If this wasn't you, contact us immediately." },
        },
        triggerCondition: "A password update commits",
        category: "security",
        priority: "critical",
        channels: FULL_REACH,
        recipients: ["owner"],
        transactional: true,
        requiredAction: "contact_support_if_not_you",
        escalation: null,
        retry: PERSISTENT_RETRY,
        expiresAfterHours: 90 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "lib/auth/password-changed-alert.ts",
        note: "Never suppressible. This is the notification that lets someone discover an account takeover.",
    },

    email_change: {
        businessEvent: "The account email changed",
        copy: {
            title: { el: "Το email σας άλλαξε", en: "Your email changed" },
            message: { el: "Το email του λογαριασμού σας άλλαξε. Αν δεν το κάνατε εσείς, επικοινωνήστε μαζί μας αμέσως.", en: "Your account email changed. If this wasn't you, contact us immediately." },
        },
        triggerCondition: "An email update commits",
        category: "security",
        priority: "critical",
        channels: FULL_REACH,
        recipients: ["owner"],
        transactional: true,
        requiredAction: "contact_support_if_not_you",
        escalation: null,
        retry: PERSISTENT_RETRY,
        expiresAfterHours: 90 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "lib/auth/email-change.ts",
    },

    // ── Administrative ───────────────────────────────────────────────────────

    admin_action_on_account: {
        businessEvent: "An administrator acted on a customer's account",
        copy: {
            title: { el: "Ενέργεια διαχειριστή στον λογαριασμό", en: "Administrator action on the account" },
            message: { el: "Ένας διαχειριστής έκανε ενέργεια σε λογαριασμό πελάτη.", en: "An administrator acted on a customer's account." },
        },
        triggerCondition: "An ActivityLog entry is written with a targetUserId",
        category: "admin",
        priority: "high",
        channels: EMAIL_LED,
        recipients: ["owner"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 90 * DAY,
        audit: "activity_log",
        status: "planned",
        note: "Deliberately NOT wired yet. Notifying on every admin read would bury the customer and would fire on routine support work; the rule needs to name which admin actions are worth telling someone about, and that is a policy decision, not a code one.",
    },

    admin_dunning_exhausted: {
        businessEvent: "A customer's payments failed repeatedly",
        copy: {
            title: { el: "Επαναλαμβανόμενες αποτυχίες πληρωμής", en: "Repeated payment failures" },
            message: { el: "Οι πληρωμές ενός πελάτη αποτυγχάνουν επανειλημμένα και χρειάζονται ανθρώπινη ματιά.", en: "A customer's payments keep failing and need a human look." },
        },
        triggerCondition: "payment_failed escalation threshold crossed",
        category: "admin",
        priority: "high",
        channels: EMAIL_LED,
        recipients: ["admin"],
        transactional: true,
        requiredAction: "contact_customer",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 14 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "app/api/v1/jobs/notification-retry/route.ts",
    },

    admin_analysis_failure_spike: {
        businessEvent: "Analysis is failing repeatedly for one customer",
        copy: {
            title: { el: "Επαναλαμβανόμενες αποτυχίες ανάλυσης", en: "Repeated analysis failures" },
            message: { el: "Η ανάλυση αποτυγχάνει επανειλημμένα για έναν πελάτη.", en: "Analysis is failing repeatedly for one customer." },
        },
        triggerCondition: "policy_analysis_failed escalation threshold crossed",
        category: "admin",
        priority: "high",
        channels: EMAIL_LED,
        recipients: ["admin"],
        transactional: true,
        requiredAction: "investigate_pipeline",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 7 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "app/api/v1/jobs/notification-retry/route.ts",
    },

    admin_unanswered_quote: {
        businessEvent: "A quote request went unanswered",
        copy: {
            title: { el: "Αναπάντητο αίτημα προσφοράς", en: "Unanswered quote request" },
            message: { el: "Ένα αίτημα προσφοράς πελάτη έμεινε αναπάντητο.", en: "A customer's quote request went unanswered." },
        },
        triggerCondition: "renewal_quote_requested escalation threshold crossed",
        category: "admin",
        priority: "normal",
        channels: EMAIL_LED,
        recipients: ["admin"],
        transactional: true,
        requiredAction: "chase_advisor",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 7 * DAY,
        audit: "activity_log",
        status: "live",
        emittedBy: "app/api/v1/jobs/notification-retry/route.ts",
    },

    scheduled_review_due: {
        businessEvent: "A periodic cover review is due",
        copy: {
            title: { el: "Ώρα για έλεγχο της κάλυψής σας", en: "Time for a cover review" },
            message: { el: "Ένας περιοδικός έλεγχος της κάλυψής σας είναι έτοιμος να ξεκινήσει.", en: "A periodic review of your cover is due." },
        },
        advisorCopy: {
            title: { el: "Έλεγχος κάλυψης: {client}", en: "Cover review: {client}" },
            message: { el: "Άνοιξε έλεγχος κάλυψης για τον πελάτη. Δείτε τον φάκελό του.", en: "A cover review opened for this client. Open their record to see it." },
        },
        triggerCondition: "No emitter yet — needs a review cadence per customer",
        category: "advisory",
        priority: "normal",
        channels: EMAIL_LED,
        recipients: ["owner", "advisor"],
        transactional: false,
        requiredAction: "book_review",
        escalation: null,
        retry: STANDARD_RETRY,
        expiresAfterHours: 14 * DAY,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/services/risk-review/service.ts",
        note: "The cadence policy that blocked this now exists in lib/services/risk-review/policy.ts: annual as the backstop, quarterly only where assessment coverage is too thin to score honestly, and the decade birthday because `age` gates two risks and refines four more. Reactive triggers (life events, renewals) open reviews of their own with heavier weights, and a cooldown keeps a busy fortnight to one conversation.",
    },

    // ── Analytics mirror (not notifications) ─────────────────────────────────
    //
    // These share the table because a migration was once too expensive, and they
    // were written with `channel: 'in_app'`, a machine code as the title and a
    // JSON blob as the body — so `conv_checkout_completed` was rendered to
    // customers as a notification and counted on their unread badge. The
    // `analytics` channel keeps the shared store without the lie.

    conv_review_activity: analyticsEvent("An insurance review action was completed"),
    conv_checkout_started: analyticsEvent("Checkout was started"),
    conv_checkout_completed: analyticsEvent("Checkout completed"),
    conv_checkout_cancelled: analyticsEvent("Checkout was abandoned"),
    conv_limit_hit: analyticsEvent("A plan limit was reached"),
    conv_free_ai_call_blocked: analyticsEvent("A free-tier AI call was blocked"),
    conv_protection_profile_completed: analyticsEvent("A protection profile was completed"),
    conv_first_policy_uploaded: analyticsEvent("A first policy was uploaded"),
    conv_risk_assessment_completed: analyticsEvent("A risk assessment was completed"),
    conv_paid_ai_call_started: analyticsEvent("A paid AI call started"),
    conv_paid_ai_call_completed: analyticsEvent("A paid AI call completed"),
    conv_proposal_accepted: analyticsEvent("A proposal was accepted (funnel mirror)"),
}

function analyticsEvent(businessEvent: string): NotificationEventDefinition {
    return {
        businessEvent,
        triggerCondition: "recordConversionEvent() — server-side funnel mirror",
        // Machine mirror — every notification surface filters `analytics`
        // rows out, so there is no reader to write copy for. `null` is only
        // legal here; the bus-invariants guard enforces that.
        copy: null,
        category: "analytics",
        priority: "low",
        channels: ["analytics"],
        recipients: ["owner"],
        transactional: true,
        requiredAction: null,
        escalation: null,
        retry: NO_RETRY,
        expiresAfterHours: null,
        audit: "notification_event",
        status: "live",
        emittedBy: "lib/journey/conversion-events.ts",
        emittedDynamically: true,
    }
}

// ── Lookup ───────────────────────────────────────────────────────────────────

export type NotificationEventType = keyof typeof NOTIFICATION_EVENTS

export function getEventDefinition(eventType: string): NotificationEventDefinition | null {
    return NOTIFICATION_EVENTS[eventType] ?? null
}

export function isKnownEvent(eventType: string): boolean {
    return eventType in NOTIFICATION_EVENTS
}

/** Events that reach a customer, i.e. everything except the analytics mirror. */
export function deliverableEvents(): [string, NotificationEventDefinition][] {
    return Object.entries(NOTIFICATION_EVENTS).filter(([, d]) => d.category !== "analytics")
}

/**
 * Does this event reach the user through a channel they can switch off?
 *
 * Transactional events do not, by design, and the settings screen must not offer
 * a switch that the dispatcher will ignore — the last iteration of this product
 * shipped three toggles that wrote keys no sender ever read.
 */
export function isSuppressible(eventType: string): boolean {
    const def = getEventDefinition(eventType)
    if (!def) return false
    return !def.transactional && def.category !== "analytics"
}

/** Retry delay for a given attempt number (1 = the first retry). */
export function retryDelayMinutes(policy: RetryPolicy, attempt: number): number {
    if (policy.backoff === "none") return 0
    if (policy.backoff === "linear") return policy.baseDelayMinutes * attempt
    return policy.baseDelayMinutes * Math.pow(2, Math.max(0, attempt - 1))
}
