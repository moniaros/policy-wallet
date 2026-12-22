import { exportReceivedReviewEntry, exportReviewEntries } from "@/lib/services/export-review-entries"
import { db } from "@/lib/db"
import { toSubjectQualificationView } from "@/lib/medic/subject-view"
import { readGapHistory } from "@/lib/gaps/gap-rows"
import { getSiteOrigin } from "@/lib/seo/site"
import { DOCUMENT_DOWNLOAD_TERMS, exportPolicyRecord } from "@/lib/services/export-policy-records"

function toIso(value: Date | null | undefined) {
    return value ? value.toISOString() : null
}

export async function buildUserDataExportPayload(userId: string) {
    const [
        user,
        policies,
        subscriptions,
        invoices,
        tokenPurchases,
        consentAudits,
        deletionRequests,
        detectedGaps,
        protectionScore,
        recommendations,
        lifeEventInstances,
        riskProfileVersions,
        advisorRelationships,
        accessGrants,
        analysisRuns,
        advisorOpportunities,
        notificationHistory,
        pushDevices,
        riskReviews,
        businessEvents,
        notificationSettings,
        questionnaireResponses,
        collaborationMessages,
        questionnairesReceived,
        collaborationThreads,
        referralsMade,
        exportRequests,
        protectionProfile,
        healthBenefitUsages,
        healthRiskAssessments,
        walletMemberships,
        policyNotes,
        healthShares,
        partnerReferrals,
        documentRequests,
    ] = await Promise.all([
        db.user.findUnique({
            where: { id: userId },
            select: {
                id: true,
                email: true,
                // Whether `email` is a synthetic placeholder because the person
                // gave none (lib/identity/synthetic-email.ts) — disclosed with
                // the address it explains.
                contactEmailMissing: true,
                name: true,
                phoneNumber: true,
                preferredLanguage: true,
                roles: true,
                createdAt: true,
                updatedAt: true,
                termsVersionAccepted: true,
                privacyVersionAccepted: true,
                cookieConsentVersion: true,
                consentUpdatedAt: true,
                consentLocale: true,
                // Art. 15(1) is a copy of the personal data undergoing processing.
                // This selected `preferences` and the timestamps — so a subject
                // access request returned everything EXCEPT what the person had
                // actually told us: date of birth, income, mortgage and loans,
                // occupation, driving record, and the special-category health
                // fields the risk wizard collects under Art. 9 (chronic
                // conditions, family medical history, height, weight, smoking,
                // activity level, gender). Those are precisely the data someone
                // exercises this right over.
                policyholderProfile: {
                    select: {
                        preferences: true,
                        maritalStatus: true,
                        dependentsCount: true,
                        employmentStatus: true,
                        ownsHome: true,
                        mortgageAmount: true,
                        hasPets: true,
                        petsCount: true,
                        vehiclesCount: true,
                        dateOfBirth: true,
                        annualIncome: true,
                        occupation: true,
                        riskTolerance: true,
                        hasLoans: true,
                        loanAmount: true,
                        travelsFrequently: true,
                        smokingStatus: true,
                        lifeEvents: true,
                        gender: true,
                        heightCm: true,
                        weightKg: true,
                        chronicConditions: true,
                        familyMedicalHistory: true,
                        drivingRecord: true,
                        activityLevel: true,
                        // Life Context Risk Assessment factors. Same Art. 15
                        // reasoning as the fields above: these are things the
                        // person told us about their household, property,
                        // business and finances, so they are exactly what a
                        // subject access request is for. `answeredFields` is
                        // included deliberately — it records what we asked, which
                        // is itself personal data about the exchange.
                        childrenCount: true,
                        residenceType: true,
                        propertiesOwned: true,
                        rentsOutProperty: true,
                        ownsBoat: true,
                        ownsBusiness: true,
                        businessEmployees: true,
                        savingsAmount: true,
                        valuablesValue: true,
                        activities: true,
                        cyberExposure: true,
                        retirementPlanning: true,
                        isBuildingManager: true,
                        coverHeldElsewhere: true,
                        answeredFields: true,
                        // Sept 2026: how far the household leans on this
                        // income, and WHO wrote each fact and how precisely
                        // (fact_provenance) — the record of the exchange is
                        // itself personal data, like answeredFields above.
                        incomeDependency: true,
                        factProvenance: true,
                        createdAt: true,
                        updatedAt: true,
                    },
                },
                agentProfile: {
                    select: {
                        verificationStatus: true,
                        agencyName: true,
                        licenseNumber: true,
                        submittedAt: true,
                        createdAt: true,
                        updatedAt: true,
                    },
                },
            },
        }),
        db.policy.findMany({
            where: { ownerUserId: userId },
            select: {
                id: true,
                policyNumber: true,
                insurerName: true,
                lineOfBusiness: true,
                startDate: true,
                endDate: true,
                status: true,
                premiumAmount: true,
                premiumCurrency: true,
                coverageSummary: true,
                createdAt: true,
                updatedAt: true,
                // What was READ from the documents — insured persons,
                // beneficiaries, vehicle, coverages and, on health policies,
                // health data. The bulk of what the product holds about the
                // person, and absent from the export until Nov 2026 (A14).
                acordData: true,
                documents: {
                    select: {
                        id: true,
                        fileName: true,
                        fileSize: true,
                        source: true,
                        processingStatus: true,
                        uploadedAt: true,
                    },
                },
            },
            orderBy: { createdAt: "desc" },
        }),
        db.subscription.findMany({
            where: { userId },
            select: {
                id: true,
                planId: true,
                provider: true,
                status: true,
                currentPeriodStart: true,
                currentPeriodEnd: true,
                autoRenew: true,
                createdAt: true,
                updatedAt: true,
            },
            orderBy: { createdAt: "desc" },
        }),
        db.invoice.findMany({
            where: { userId },
            select: {
                id: true,
                invoiceNumber: true,
                amount: true,
                taxAmount: true,
                totalAmount: true,
                currency: true,
                status: true,
                billingDate: true,
                paidAt: true,
            },
            orderBy: { billingDate: "desc" },
        }),
        db.tokenPurchase.findMany({
            where: { userId },
            select: {
                id: true,
                tokensPurchased: true,
                amountEur: true,
                status: true,
                createdAt: true,
            },
            orderBy: { createdAt: "desc" },
        }),
        db.consentAudit.findMany({
            where: { userId },
            select: {
                id: true,
                consentType: true,
                policyVersion: true,
                locale: true,
                source: true,
                categories: true,
                accepted: true,
                acceptedAt: true,
            },
            orderBy: { acceptedAt: "desc" },
        }),
        db.deletionRequest.findMany({
            where: { userId },
            select: {
                id: true,
                status: true,
                requestedAt: true,
                reviewedAt: true,
                completedAt: true,
                legalBasis: true,
                retentionNotes: true,
                createdAt: true,
            },
            orderBy: { createdAt: "desc" },
        }),
        // Derived personal data — assessments and profiling outputs the product
        // holds about this person. Art. 15 covers what is inferred, not only what
        // was submitted, and these are the conclusions the product acts on.
        readGapHistory({
            where: { policy: { ownerUserId: userId } },
            select: {
                id: true,
                policyId: true,
                severity: true,
                status: true,
                aiExplanation: true,
                aiSuggestion: true,
                detectedAt: true,
            },
            orderBy: { detectedAt: "desc" },
            take: 200,
        }),
        db.protectionScore.findUnique({
            where: { userId },
            select: {
                overallScore: true,
                categoryScores: true,
                gapCount: true,
                expectedLines: true,
                actualLines: true,
                computedAt: true,
            },
        }),
        db.recommendationInstance.findMany({
            where: { userId },
            select: {
                id: true,
                lineOfBusiness: true,
                ruleId: true,
                title: true,
                description: true,
                urgency: true,
                status: true,
                createdAt: true,
            },
            orderBy: { createdAt: "desc" },
            take: 200,
        }),
        // Life events are among the most personal data the product holds —
        // marriage, divorce, a birth, a change in health. Art. 15(1) is a copy
        // of the personal data undergoing processing, and these are exactly what
        // someone exercises that right over.
        db.lifeEventInstance.findMany({
            where: { userId },
            select: {
                id: true,
                definitionId: true,
                occurredAt: true,
                discoveredAt: true,
                source: true,
                confidence: true,
                magnitude: true,
                status: true,
                appliedPatch: true,
            },
            orderBy: { occurredAt: "desc" },
            take: 500,
        }),
        // The assessment history. Derived rather than declared, but it is a
        // record OF this person and disclosable on the same basis.
        db.riskProfileVersion.findMany({
            where: { userId },
            select: {
                version: true,
                computedAt: true,
                trigger: true,
                overallScore: true,
                indeterminate: true,
                openFindingCount: true,
                categoryScores: true,
            },
            orderBy: { version: "desc" },
            take: 200,
        }),
        // Who can see this person's policies, and which advisor is linked to
        // them — relationships are personal data about the subject too.
        db.customerRelationship.findMany({
            where: { policyholderUserId: userId },
            select: { id: true, agentUserId: true, status: true, createdAt: true },
            orderBy: { createdAt: "desc" },
        }),
        db.accessGrant.findMany({
            where: { granterUserId: userId },
            select: { id: true, granteeUserId: true, scope: true, permissions: true, status: true, grantedAt: true, revokedAt: true },
            orderBy: { grantedAt: "desc" },
        }),
        db.policyAnalysisRun.findMany({
            where: { userId },
            select: {
                id: true,
                policyId: true,
                provider: true,
                model: true,
                status: true,
                runAttempt: true,
                failureCode: true,
                failureMessage: true,
                blockedReason: true,
                startedAt: true,
                finishedAt: true,
                createdAt: true,
                remediationSummary: true,
            },
            orderBy: { createdAt: "desc" },
            take: 100,
        }),
        // What an advisor concluded about this person's needs: the opportunity
        // pipeline and its MEDIC qualification snapshot. Personal data about the
        // subject (need, € at risk, how far the decision has got), so Art. 15(1)
        // covers it — the fact that the agent may RETAIN it under their own IDD
        // basis (erasure decision, audit H1) is a separate right. Reached via
        // the relationship, since Opportunity carries no userId of its own.
        db.opportunity.findMany({
            where: { relationship: { policyholderUserId: userId } },
            select: {
                id: true,
                status: true,
                lineOfBusiness: true,
                estimatedPremium: true,
                quotedPremium: true,
                wonPremium: true,
                currency: true,
                medic: true,
                medicScore: true,
                medicUpdatedAt: true,
                createdAt: true,
            },
            orderBy: { createdAt: "desc" },
            take: 200,
        }),

        // Everything we have SENT this person, and whether they read it. If a
        // record is personal enough to erase on request — and these are — it is
        // personal enough to disclose on request. The asymmetry was the bug.
        db.notificationEvent.findMany({
            where: { userId },
            select: {
                id: true,
                eventType: true,
                channel: true,
                title: true,
                message: true,
                status: true,
                priority: true,
                createdAt: true,
                sentAt: true,
                readAt: true,
            },
            orderBy: { createdAt: "desc" },
            take: 1000,
        }),
        // Registered push subscriptions. The endpoint identifies a specific
        // browser on a specific device; the encryption keys are deliberately
        // NOT disclosed — they are a credential, and Art. 15(4) does not oblige
        // us to hand back material that would let anyone push to that device.
        db.pushDevice.findMany({
            where: { userId },
            select: {
                id: true,
                userAgent: true,
                createdAt: true,
                lastSeenAt: true,
                failureCount: true,
            },
            orderBy: { createdAt: "desc" },
        }),
        // When we asked this person to review their cover, why, and what the
        // review concluded.
        db.riskReview.findMany({
            where: { userId },
            select: {
                id: true,
                trigger: true,
                status: true,
                openedAt: true,
                dueAt: true,
                completedAt: true,
                scoreAtOpen: true,
                scoreAtClose: true,
                findingsAtOpen: true,
                outcome: true,
            },
            orderBy: { openedAt: "desc" },
            take: 200,
        }),
        // The event log: the product's own record of what happened to this
        // person and when.
        db.businessEvent.findMany({
            where: { subjectUserId: userId },
            select: {
                id: true,
                name: true,
                aggregateType: true,
                occurredAt: true,
                recordedAt: true,
                payload: true,
            },
            orderBy: { occurredAt: "desc" },
            take: 1000,
        }),
        // Delivery preferences, including quiet hours and timezone — which
        // describe someone's daily routine.
        db.userNotificationSettings.findUnique({
            where: { userId },
            select: {
                timezone: true,
                quietHoursEnabled: true,
                quietHoursStart: true,
                quietHoursEnd: true,
                maxPerDay: true,
                digestMode: true,
                updatedAt: true,
            },
        }),
        // Answers the person gave us themselves, which can include health
        // questions under Art. 9. Erased on request but never disclosed.
        db.questionnaireResponse.findMany({
            where: { userId },
            select: {
                id: true,
                instanceId: true,
                answers: true,
                submittedAt: true,
            },
            orderBy: { submittedAt: "desc" },
            take: 200,
        }),

        // Messages this person WROTE in a shared-policy thread. Authored content
        // is their personal data as squarely as anything they filled into a
        // form; the eraser already scrubs it, so withholding it here was the
        // asymmetry, not a policy.
        db.collaborationMessage.findMany({
            where: { senderUserId: userId },
            select: {
                id: true,
                threadId: true,
                messageType: true,
                body: true,
                isPrivate: true,
                createdAt: true,
            },
            orderBy: { createdAt: "desc" },
            take: 1000,
        }),
        // Questionnaires ADDRESSED to this person: which template, when, and
        // whether they answered. The answers themselves are disclosed above as
        // questionnaireResponses; this is the envelope around them, and the
        // eraser deletes it, so Art. 15 has to show it.
        db.questionnaireInstance.findMany({
            where: { sentToUserId: userId },
            select: {
                id: true,
                templateId: true,
                status: true,
                sentAt: true,
                completedAt: true,
            },
            orderBy: { sentAt: "desc" },
            take: 200,
        }),
        // Threads this person opened. The subject line is free text they wrote
        // and the eraser scrubs it, so the same disclosure rule applies as for
        // message bodies. Participants and other people's messages are not
        // included — those are someone else's data.
        db.collaborationThread.findMany({
            where: { createdByUserId: userId },
            select: {
                id: true,
                subject: true,
                category: true,
                status: true,
                priority: true,
                createdAt: true,
            },
            orderBy: { createdAt: "desc" },
            take: 500,
        }),
        // Referrals this person made. The referred address is someone ELSE's
        // personal data, so it is disclosed only as a domain-less status — the
        // subject learns what we hold about their referrals without our handing
        // them a third party's contact details.
        db.referral.findMany({
            where: { referrerUserId: userId },
            select: { id: true, status: true, creditsEarned: true, creditedAt: true, createdAt: true },
            orderBy: { createdAt: "desc" },
            take: 500,
        }),
        // The accountability trail of this person's own data requests. Retained
        // for five years, so it must also be disclosable — `deletionRequest`
        // already was, and this is its twin.
        db.dataExportRequest.findMany({
            where: { userId },
            select: {
                id: true,
                status: true,
                requestSource: true,
                requestedAt: true,
                completedAt: true,
                expiresAt: true,
            },
            orderBy: { requestedAt: "desc" },
            take: 200,
        }),
        // Layer 1 of the needs model — the person's own statements from the
        // first-stage onboarding: why they came, what would hurt most, how sure
        // they feel, what changed and what is coming. Declared, not derived,
        // and exactly what Art. 15 is exercised over.
        db.protectionProfile.findUnique({
            where: { userId },
            select: {
                intent: true,
                riskConcerns: true,
                commitments: true,
                confidenceLevel: true,
                uncertaintyReasons: true,
                recentChanges: true,
                futureConsiderations: true,
                guidancePreference: true,
                priorityAreas: true,
                answers: true,
                answeredSteps: true,
                unsureSteps: true,
                uploadChoice: true,
                startedAt: true,
                completedAt: true,
                skippedAt: true,
                summaryViewedAt: true,
            },
        }),
        // Spec v2 §9 — the person's own health-benefit tracker and self-assessments (Art. 9).
        db.healthBenefitUsage.findMany({
            where: { userId },
            select: { policyKey: true, benefit: true, year: true, status: true, note: true, intent: true, intentAt: true, remindAt: true, remindedAt: true, completedAt: true, createdAt: true },
            orderBy: { year: "desc" },
        }),
        db.healthRiskAssessment.findMany({
            where: { userId },
            select: { consentVersion: true, answers: true, scores: true, createdAt: true },
            orderBy: { createdAt: "desc" },
        }),
        // Spec v2 §13 — family-wallet memberships, both directions, counterpart named.
        db.walletMembership.findMany({
            where: { OR: [{ walletOwnerUserId: userId }, { memberUserId: userId }] },
            select: { status: true, acceptedAt: true, endedAt: true, walletOwnerUserId: true, memberUserId: true, owner: { select: { name: true } }, member: { select: { name: true } } },
        }),
        db.policyNote.findMany({ where: { userId }, select: { policyId: true, body: true, createdAt: true, updatedAt: true } }),
        db.healthShare.findMany({ where: { userId }, select: { scope: true, status: true, snapshot: true, consentVersion: true, createdAt: true, revokedAt: true, lastViewedAt: true, agent: { select: { name: true } } } }),
        db.partnerReferral.findMany({ where: { userId }, select: { method: true, createdAt: true, offer: { select: { slug: true } } } }),
        // Documents an advisor asked this person for, and what they sent.
        db.documentRequest.findMany({
            where: { relationship: { policyholderUserId: userId } },
            select: {
                id: true,
                threadId: true,
                documentType: true,
                instruction: true,
                urgency: true,
                status: true,
                dueDate: true,
                createdAt: true,
                completedAt: true,
                uploadedDocumentUrl: true,
                relationship: { select: { status: true } },
            },
            orderBy: { createdAt: "desc" },
            take: 500,
        }),
    ])

    if (!user) {
        throw new Error("User not found")
    }

    const agentReviewRevisions = await db.agentReviewRevision.findMany({ where: { userId }, orderBy: { createdAt: "asc" } })
    const reviewEntries = await db.reviewEntry.findMany({ where: { userId }, orderBy: { updatedAt: "desc" }, select: { kind: true, details: true, policyId: true, createdAt: true, updatedAt: true, attachment: true, recipient: { select: { name: true } } } })
    const receivedReviewEntries = await db.reviewEntry.findMany({ where: { recipientId: userId }, select: { kind: true, details: true, createdAt: true, updatedAt: true } })
    const preventionBenefitUses = await db.preventionBenefitUse.findMany({ where: { userId } })
    const preventionProgress = await db.preventionProgress.findMany({ where: { userId } })
    const preventionCheckIns = await db.preventionCheckIn.findMany({ where: { userId } })
    return {
        reviewEntries: exportReviewEntries(reviewEntries),
        receivedReviewEntries: receivedReviewEntries.map(exportReceivedReviewEntry),
        preventionProgress, preventionCheckIns, preventionBenefitUses,
        agentReviewRevisions,
        generatedAt: new Date().toISOString(),
        generatedBy: "self_service_export",
        user: {
            ...user,
            createdAt: toIso(user.createdAt),
            updatedAt: toIso(user.updatedAt),
            consentUpdatedAt: toIso(user.consentUpdatedAt),
            policyholderProfile: user.policyholderProfile
                ? {
                      ...user.policyholderProfile,
                      createdAt: toIso(user.policyholderProfile.createdAt),
                      updatedAt: toIso(user.policyholderProfile.updatedAt),
                  }
                : null,
            agentProfile: user.agentProfile
                ? {
                      ...user.agentProfile,
                      submittedAt: toIso(user.agentProfile.submittedAt),
                      createdAt: toIso(user.agentProfile.createdAt),
                      updatedAt: toIso(user.agentProfile.updatedAt),
                  }
                : null,
        },
        // Each policy with its extracted data and an authorised link to each
        // document (lib/services/export-policy-records.ts).
        policies: policies.map((policy) => exportPolicyRecord(policy, getSiteOrigin())),
        documentDownloads: DOCUMENT_DOWNLOAD_TERMS,
        // Derived data — what the product concluded about this person.
        detectedGaps: detectedGaps.map((gap) => ({
            ...gap,
            detectedAt: toIso(gap.detectedAt),
        })),
        protectionScore: protectionScore
            ? { ...protectionScore, computedAt: toIso(protectionScore.computedAt) }
            : null,
        lifeEvents: lifeEventInstances.map((event) => ({
            ...event,
            occurredAt: toIso(event.occurredAt),
            discoveredAt: toIso(event.discoveredAt),
            magnitude: event.magnitude ? Number(event.magnitude) : null,
        })),
        riskProfileVersions: riskProfileVersions.map((v) => ({
            ...v,
            computedAt: toIso(v.computedAt),
        })),
        recommendations: recommendations.map((rec) => ({
            ...rec,
            createdAt: toIso(rec.createdAt),
        })),
        advisorRelationships: advisorRelationships.map((rel) => ({
            ...rel,
            createdAt: toIso(rel.createdAt),
        })),
        accessGrants: accessGrants.map((grant) => ({
            ...grant,
            grantedAt: toIso(grant.grantedAt),
            revokedAt: toIso(grant.revokedAt),
        })),
        notificationHistory: notificationHistory.map((n) => ({
            ...n,
            createdAt: toIso(n.createdAt),
            sentAt: toIso(n.sentAt),
            readAt: toIso(n.readAt),
        })),
        pushDevices: pushDevices.map((d) => ({
            ...d,
            createdAt: toIso(d.createdAt),
            lastSeenAt: toIso(d.lastSeenAt),
        })),
        riskReviews: riskReviews.map((r) => ({
            ...r,
            openedAt: toIso(r.openedAt),
            dueAt: toIso(r.dueAt),
            completedAt: toIso(r.completedAt),
        })),
        businessEvents: businessEvents.map((e) => ({
            ...e,
            occurredAt: toIso(e.occurredAt),
            recordedAt: toIso(e.recordedAt),
        })),
        healthBenefitUsages: healthBenefitUsages.map((u) => ({
            ...u,
            completedAt: u.completedAt ? toIso(u.completedAt) : null,
            createdAt: toIso(u.createdAt),
        })),
        healthRiskAssessments: healthRiskAssessments.map((a) => ({ ...a, createdAt: toIso(a.createdAt) })),
        partnerReferrals: partnerReferrals.map((r) => ({ offer: r.offer.slug, method: r.method, createdAt: toIso(r.createdAt) })),
        healthShares: healthShares.map((h) => ({ advisor: h.agent.name, scope: h.scope, status: h.status, snapshot: h.snapshot, consentVersion: h.consentVersion, createdAt: toIso(h.createdAt), revokedAt: h.revokedAt ? toIso(h.revokedAt) : null, lastViewedAt: h.lastViewedAt ? toIso(h.lastViewedAt) : null })),
        policyNotes: policyNotes.map((n) => ({ ...n, createdAt: toIso(n.createdAt), updatedAt: toIso(n.updatedAt) })),
        walletMemberships: walletMemberships.map((m) => ({
            role: m.walletOwnerUserId === userId ? "owner" : "member",
            counterpart: m.walletOwnerUserId === userId ? m.member.name : m.owner.name,
            status: m.status,
            acceptedAt: toIso(m.acceptedAt),
            endedAt: m.endedAt ? toIso(m.endedAt) : null,
        })),
        protectionProfile: protectionProfile
            ? {
                  ...protectionProfile,
                  startedAt: toIso(protectionProfile.startedAt),
                  completedAt: protectionProfile.completedAt ? toIso(protectionProfile.completedAt) : null,
                  skippedAt: protectionProfile.skippedAt ? toIso(protectionProfile.skippedAt) : null,
                  summaryViewedAt: protectionProfile.summaryViewedAt ? toIso(protectionProfile.summaryViewedAt) : null,
              }
            : null,
        notificationSettings: notificationSettings
            ? { ...notificationSettings, updatedAt: toIso(notificationSettings.updatedAt) }
            : null,
        questionnaireResponses: questionnaireResponses.map((q) => ({
            ...q,
            submittedAt: toIso(q.submittedAt),
        })),
        collaborationMessages: collaborationMessages.map((m) => ({
            ...m,
            createdAt: toIso(m.createdAt),
        })),
        questionnairesReceived: questionnairesReceived.map((q) => ({
            ...q,
            sentAt: toIso(q.sentAt),
            completedAt: toIso(q.completedAt),
        })),
        collaborationThreads: collaborationThreads.map((t) => ({
            ...t,
            createdAt: toIso(t.createdAt),
        })),
        documentRequests: documentRequests.map(({ uploadedDocumentUrl, relationship, ...r }) => ({
            ...r,
            dueDate: toIso(r.dueDate),
            createdAt: toIso(r.createdAt),
            completedAt: toIso(r.completedAt),
            fileHeld: Boolean(uploadedDocumentUrl),
            // The route that hands the file over answers only while connected.
            downloadUrl:
                uploadedDocumentUrl && r.status === "uploaded" && relationship.status === "active"
                    ? `${getSiteOrigin()}/api/v1/collaboration/document-requests/${encodeURIComponent(r.id)}`
                    : null,
        })),
        referralsMade: referralsMade.map((r) => ({
            ...r,
            creditedAt: toIso(r.creditedAt),
            createdAt: toIso(r.createdAt),
        })),
        dataExportRequests: exportRequests.map((r) => ({
            ...r,
            requestedAt: toIso(r.requestedAt),
            completedAt: toIso(r.completedAt),
            expiresAt: toIso(r.expiresAt),
        })),
        analysisArtifacts: analysisRuns.map((run) => ({
            ...run,
            startedAt: toIso(run.startedAt),
            finishedAt: toIso(run.finishedAt),
            createdAt: toIso(run.createdAt),
        })),
        // Art. 15(4): the qualification snapshot's third-party names (spouse,
        // accountant…) are withheld; everything about the subject is disclosed.
        advisorOpportunities: advisorOpportunities.map((opp) => ({
            id: opp.id,
            status: opp.status,
            lineOfBusiness: opp.lineOfBusiness,
            estimatedPremium: opp.estimatedPremium ? opp.estimatedPremium.toString() : null,
            quotedPremium: opp.quotedPremium ? opp.quotedPremium.toString() : null,
            wonPremium: opp.wonPremium ? opp.wonPremium.toString() : null,
            currency: opp.currency,
            qualificationScore: opp.medicScore,
            qualificationUpdatedAt: toIso(opp.medicUpdatedAt),
            qualification: toSubjectQualificationView(opp.medic),
            createdAt: toIso(opp.createdAt),
        })),
        billing: {
            subscriptions: subscriptions.map((subscription) => ({
                ...subscription,
                currentPeriodStart: toIso(subscription.currentPeriodStart),
                currentPeriodEnd: toIso(subscription.currentPeriodEnd),
                createdAt: toIso(subscription.createdAt),
                updatedAt: toIso(subscription.updatedAt),
            })),
            invoices: invoices.map((invoice) => ({
                ...invoice,
                billingDate: toIso(invoice.billingDate),
                paidAt: toIso(invoice.paidAt),
            })),
            tokenPurchases: tokenPurchases.map((purchase) => ({
                ...purchase,
                createdAt: toIso(purchase.createdAt),
            })),
        },
        compliance: {
            consents: consentAudits.map((consent) => ({
                ...consent,
                acceptedAt: toIso(consent.acceptedAt),
            })),
            deletionRequests: deletionRequests.map((request) => ({
                ...request,
                requestedAt: toIso(request.requestedAt),
                reviewedAt: toIso(request.reviewedAt),
                completedAt: toIso(request.completedAt),
                createdAt: toIso(request.createdAt),
            })),
        },
    }
}
