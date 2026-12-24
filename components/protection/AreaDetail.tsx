import { createElement } from "react"
import Link from "next/link"
import { ArrowLeft, ChevronRight, ClipboardList, FileText, MessageCircleQuestion, ShieldCheck } from "lucide-react"

import { CardHead } from "@/components/dashboard/home/CardHead"
import { IMPORTANCE_TONE } from "@/components/onboarding/protection-profile/ProtectionMapCard"
import { WorkspacePage } from "@/components/ui/WorkspacePage"
import { ActionLink } from "@/components/protection/ActionLink"
import { AreaOpenedBeacon, LimitsLockedBeacon } from "@/components/protection/AssessmentBeacons"
import { AreaQuestionFlow, type AnswerInput, type AnswerResult, type QuestionFlowCopy } from "@/components/protection/AreaQuestionFlow"
import {
    alignmentLine,
    type AreaDetailModel,
    type AreaPolicyLineView,
    type AreaRiskView,
    type MitigationView,
    type PreventionFromPolicyView,
} from "@/components/protection/area-detail-model"
import type { getTranslations } from "@/lib/i18n"
import { AREAS } from "@/lib/protection/domains"
import { protectionDomainIcon } from "@/lib/services/protection-profile/domain-icons"
import { cn } from "@/lib/utils"
import { TONE_PILL } from "@/lib/wallet/policy-status-view"

type AttentionCopy = ReturnType<typeof getTranslations>["protection"]["attention"]

export interface AreaDetailProps {
    model: AreaDetailModel
    copy: AttentionCopy
    flowCopy: QuestionFlowCopy
    onAnswer: (input: AnswerInput) => Promise<AnswerResult>
}

/** A whole row opens its policy: the same «Προβολή ασφαλιστηρίου» button under every row was five buttons for one list. */
const ROW_LINK = "-mx-2 flex min-h-14 items-center gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"

const sectionTitle = "text-sm font-semibold text-foreground"

/** One part of the explanation triplet, honouring the density the person chose (§F). */
function Explanation({ heading, body, density, always }: { heading: string; body: string; density: AreaDetailModel["explanation"]["density"]; always?: boolean }) {
    if (always || density === "expanded") {
        return (
            <div>
                <h2 className={sectionTitle}>{heading}</h2>
                <p className="mt-1 text-sm leading-relaxed text-foreground [overflow-wrap:anywhere]">{body}</p>
            </div>
        )
    }
    return (
        <details className={cn(density === "minimal" && "text-muted-foreground")}>
            <summary className={cn("cursor-pointer select-none", sectionTitle)}>{heading}</summary>
            <p className="mt-1 text-sm leading-relaxed text-foreground [overflow-wrap:anywhere]">{body}</p>
        </details>
    )
}

function RiskRow({ risk, copy, density, open }: { risk: AreaRiskView; copy: AttentionCopy; density: AreaDetailModel["explanation"]["density"]; open: boolean }) {
    const body = (
        <div className="mt-2 space-y-2 text-caption leading-relaxed text-foreground/80">
            <p className="[overflow-wrap:anywhere]">
                <span className="sr-only">{copy.detail.riskExplain}: </span>
                {risk.explanation}
            </p>
            {risk.applicable ? (
                <>
                    <p className="[overflow-wrap:anywhere]">
                        <span className="font-semibold text-foreground">{copy.detail.riskWhy}: </span>
                        {risk.why}
                    </p>
                    <p className="[overflow-wrap:anywhere]">
                        <span className="font-semibold text-foreground">{copy.detail.riskImpact}: </span>
                        {risk.impact}
                    </p>
                </>
            ) : (
                <p className="[overflow-wrap:anywhere]">{risk.why}</p>
            )}
            {risk.eligibilityNote ? (
                <p className="[overflow-wrap:anywhere]">
                    <span className="font-semibold text-foreground">{copy.detail.riskEligibility}: </span>
                    {risk.eligibilityNote}
                </p>
            ) : null}
        </div>
    )
    const head = (
        <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="text-sm font-semibold text-foreground [overflow-wrap:anywhere]">{risk.name}</span>
            <span className="text-caption text-muted-foreground" data-risk-status={risk.status}>
                {risk.statusWord}
            </span>
        </span>
    )
    if (density === "expanded") {
        return (
            <li className="pw-subcard p-3" data-risk={risk.id}>
                {head}
                {body}
            </li>
        )
    }
    return (
        <li className="pw-subcard p-3" data-risk={risk.id}>
            <details open={open || undefined}>
                <summary className="cursor-pointer select-none">{head}</summary>
                {body}
            </details>
        </li>
    )
}

/** One policy line: identity through policy-identity, status through the one pipeline, the limits word, and where it is listed. */
function PolicyLineRow({ line, copy }: { line: AreaPolicyLineView; copy: AttentionCopy }) {
    return (
        <li
            data-policy={line.policyId}
            data-detail={line.detail}
            data-answered-by={line.fromAreaLabel !== null ? "true" : undefined}
        >
            <Link href={line.href} className={ROW_LINK}>
                <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-sm font-semibold text-foreground [overflow-wrap:anywhere]">{line.label}</span>
                        <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-caption font-semibold", TONE_PILL[line.statusTone])}>
                            {line.statusWord}
                        </span>
                    </p>
                    <p className="mt-0.5 text-caption text-muted-foreground [overflow-wrap:anywhere]">
                        {line.lineLabel} · {line.limitsWord}
                    </p>
                    {line.fromAreaLabel !== null ? (
                        <p className="mt-0.5 text-caption text-muted-foreground [overflow-wrap:anywhere]">
                            {copy.detail.fromOtherArea.replace("{area}", line.fromAreaLabel)}
                        </p>
                    ) : null}
                </div>
                <span className="sr-only">{copy.detail.openPolicy}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
        </li>
    )
}

function MitigationRow({ item }: { item: MitigationView }) {
    return (
        <li className="pw-subcard p-3" data-mitigation={item.kind}>
            <p className="text-sm font-semibold text-foreground [overflow-wrap:anywhere]">{item.label}</p>
            <p className="mt-1 text-caption leading-relaxed text-foreground/80 [overflow-wrap:anywhere]">{item.detail}</p>
            <p className="mt-1 text-caption text-muted-foreground [overflow-wrap:anywhere]">{item.riskName}</p>
        </li>
    )
}

function PreventionFromPolicyRow({ item, copy, area }: { item: PreventionFromPolicyView; copy: AttentionCopy; area: string }) {
    return (
        <li className="pw-subcard p-3" data-prevention-source="policy">
            <p className="text-caption text-muted-foreground">
                {copy.detail.preventionFromPolicy} · {item.policyLabel}
                {item.recurring ? ` · ${copy.detail.preventionRecurring}` : null}
            </p>
            <p className="mt-1 text-sm leading-relaxed text-foreground [overflow-wrap:anywhere]">{item.text}</p>
            <ActionLink href={item.href} kind="prevention" area={area} className="pw-soft-button mt-2 bg-background shadow-sm !text-caption">
                {copy.detail.openPolicy}
            </ActionLink>
        </li>
    )
}

/**
 * The area detail — /protection/areas/[area] (docs/planning/
 * PERSONAL_RISK_PROFILE.md §D): why this is showing · what we do not know
 * yet · what happens next; the area's risks in the engine's own words; the
 * questions, one at a time; what the policies we have seen say (and only
 * that); and what can be done, prevention first. Mobile-first, one primary
 * button (the current question's continue), everything else soft.
 */
export function AreaDetail({ model, copy, flowCopy, onAnswer }: AreaDetailProps) {
    const density = model.explanation.density
    const hasMitigations =
        model.mitigations.prevention.length + model.mitigations.retain.length + model.mitigations.transfer.length + model.preventionFromPolicies.length > 0
    const caveat = model.findings.find((f) => f.caveat)?.caveat ?? null

    return (
        <WorkspacePage
            measure="wide"
            back={
                <Link href="/protection?lens=risk" className="pw-inline-action mb-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline dark:text-mint">
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    {copy.detail.back}
                </Link>
            }
            title={
                <span className="flex items-center gap-3">
                    {createElement(protectionDomainIcon(AREAS[model.area].priorityId), {
                        className: "h-6 w-6 shrink-0 text-primary dark:text-mint",
                        "aria-hidden": true,
                    })}
                    <span className="min-w-0 [overflow-wrap:anywhere]">{model.label}</span>
                </span>
            }
            lead={
                <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-caption font-semibold", IMPORTANCE_TONE[model.importance])}>
                    {model.importanceWord}
                </span>
            }
        >
            <AreaOpenedBeacon area={model.area} importance={model.importance} alignment={model.alignment} confidence={model.confidence} />
            {/* Three blocks: a phone reads verdict → questions → policies and actions,
                a desktop keeps the questions beside them. */}
            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr] lg:gap-6">
              <div className="min-w-0 space-y-4">
                {/* The verdict words and the triplet. */}
                <section className="pw-card pw-pad" data-area={model.area} data-alignment={model.alignment}>
                    {/* The verdict and its caveats on ONE line, never behind a disclosure. */}
                    <p className="text-body font-semibold leading-snug text-foreground [overflow-wrap:anywhere]" data-alignment-line>
                        {alignmentLine(model, copy)}
                    </p>
                    <p className="mt-1 text-caption leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{model.confidenceWord}</p>
                    <div className="mt-4 space-y-3 border-t border-border pt-4">
                        <Explanation heading={copy.headings.why} body={model.explanation.why} density={density} />
                        <Explanation heading={copy.headings.unknown} body={model.explanation.unknown} density={density} always />
                        <Explanation heading={copy.headings.next} body={model.explanation.next} density={density} />
                    </div>
                </section>

                {/* The risks, in the catalogue's own words. */}
                {model.risks.length > 0 ? (
                    <section className="pw-card pw-pad" aria-labelledby="area-risks-heading">
                        <CardHead icon={ShieldCheck} title={copy.detail.risksTitle} id="area-risks-heading" />
                        <ul className="mt-4 space-y-2">
                            {model.risks.map((risk) => (
                                <RiskRow key={risk.id} risk={risk} copy={copy} density={density} open={model.explainFirst} />
                            ))}
                        </ul>
                    </section>
                ) : null}

              </div>
              <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
                {/* «Βοηθήστε μας να καταλάβουμε» — one question at a time. */}
                <section className="pw-card pw-pad" aria-labelledby="area-questions-heading">
                    <CardHead icon={MessageCircleQuestion} title={copy.detail.questionsTitle} id="area-questions-heading" />
                    {model.questions.length > 0 ? <p className="mt-2 text-caption leading-relaxed text-muted-foreground">{copy.detail.questionsLead}</p> : null}
                    <AreaQuestionFlow
                        area={model.area}
                        questions={model.questions}
                        unknownFactorCount={model.unknownFactorCount}
                        copy={flowCopy}
                        onAnswer={onAnswer}
                        headingId="area-questions-heading"
                    />
                </section>

              </div>
              <div className="min-w-0 space-y-4">
                {/* «Τι λένε τα ασφαλιστήριά σας» — only what we have seen. */}
                <section className="pw-card pw-pad" aria-labelledby="area-policies-heading">
                    <CardHead icon={FileText} title={copy.detail.policiesTitle} id="area-policies-heading" />
                    <p className="mt-2 text-caption leading-relaxed text-muted-foreground">{copy.detail.policiesLead}</p>

                    {model.lines.length + model.answeredBy.length > 0 ? (
                        <ul className="mt-1 divide-y divide-border">
                            {model.lines.map((line) => (
                                <PolicyLineRow key={line.policyId} line={line} copy={copy} />
                            ))}
                            {/* A held line listed under another area that answers one of
                                this area's risks — so «Φαίνεται να καλύπτεται» above never
                                sits over «Δεν έχουμε δει ασφαλιστήριο για αυτή την περιοχή». */}
                            {model.answeredBy.map((line) => (
                                <PolicyLineRow key={`answered-by:${line.policyId}`} line={line} copy={copy} />
                            ))}
                        </ul>
                    ) : null}

                    {/* The limits were not read and this tier cannot run the analysis
                        that reads them: a FACT about the account, with the upgrade
                        path as a text link — never a card that sells. */}
                    {model.limitsUnread && model.deepAnalysisLocked ? (
                        <div className="mt-3" data-limits-locked>
                            <LimitsLockedBeacon area={model.area} />
                            <p className="text-caption leading-relaxed text-foreground/80 [overflow-wrap:anywhere]">{copy.detail.upgradeHint}</p>
                            <Link
                                href="/upgrade?reason=feature_locked"
                                className="pw-inline-action inline-flex min-h-11 items-center gap-1 text-caption font-semibold text-primary hover:underline dark:text-mint"
                            >
                                {copy.detail.upgradeCta}
                            </Link>
                        </div>
                    ) : null}

                    {model.findings.length > 0 ? (
                        <div className="mt-4 border-t border-border pt-3">
                            <h3 className={sectionTitle}>{copy.detail.findingsTitle}</h3>
                            <ul className="mt-1 divide-y divide-border">
                                {model.findings.map((finding) => (
                                    <li key={finding.id} data-finding={finding.id}>
                                        <ActionLink href={finding.href} kind="review_finding" area={model.area} className={ROW_LINK}>
                                            <div className="min-w-0 flex-1">
                                                <p className="text-sm font-semibold text-foreground [overflow-wrap:anywhere]">{finding.title}</p>
                                                <p className="mt-0.5 text-caption text-muted-foreground [overflow-wrap:anywhere]">
                                                    <span data-severity={finding.severity}>{finding.severityLabel}</span>
                                                    {finding.policyLabel ? ` · ${finding.policyLabel}` : null}
                                                </p>
                                            </div>
                                            <span className="sr-only">{copy.detail.openPolicy}</span>
                                            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                                        </ActionLink>
                                    </li>
                                ))}
                            </ul>
                            {caveat ? <p className="mt-2 text-caption leading-relaxed text-muted-foreground">{caveat}</p> : null}
                        </div>
                    ) : null}

                    {/* W3-01 — need against cover. Published («shortfall» / «adequate»)
                        only when both sides carry evidence; otherwise it reads as the
                        question it is, naming what is missing or which side is weaker. */}
                    {model.needsCheck ? (
                        <div className="mt-4 border-t border-border pt-3" data-needs-check={model.needsCheck.verdict} data-published={model.needsCheck.published ? "true" : "false"}>
                            <h3 className={sectionTitle}>{copy.detail.needs.title}</h3>
                            <p className="mt-2 text-sm font-semibold leading-relaxed text-foreground [overflow-wrap:anywhere]">{model.needsCheck.headline}</p>
                            {model.needsCheck.lines.map((line, i) => (
                                <p key={i} className="mt-1 text-caption leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{line}</p>
                            ))}
                            {model.needsCheck.assumption ? (
                                <p className="mt-1 text-caption leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{model.needsCheck.assumption}</p>
                            ) : null}
                        </div>
                    ) : null}

                    {/* «Δεν έχουμε δει» only when nothing at all has been seen — not
                        over a lapsed line, not over a line from another area. The
                        first-policy ask stays while nothing of this area's own is in
                        force and nothing elsewhere answers it. */}
                    {model.lines.length === 0 && model.answeredBy.length === 0 ? (
                        <p className="mt-3 text-sm leading-relaxed text-foreground">
                            {copy.detail.noPolicies} {copy.caveats.absence_not_evidence}
                        </p>
                    ) : null}
                    {!model.anyHeld && model.answeredBy.length === 0 ? (
                        <div className="mt-3">
                            <ActionLink href="/wallet/add" kind="check_first_policy" area={model.area} className="pw-soft-button">
                                {copy.detail.addPolicy}
                            </ActionLink>
                        </div>
                    ) : null}
                </section>

                {/* «Τι μπορείτε να κάνετε» — prevention first, insurance one option among others. */}
                <section className="pw-card pw-pad" aria-labelledby="area-actions-heading">
                    <CardHead icon={ClipboardList} title={copy.detail.actionsTitle} id="area-actions-heading" />
                    {!hasMitigations ? (
                        <p className="mt-3 text-sm leading-relaxed text-foreground">{copy.detail.actionsNone}</p>
                    ) : (
                        <>
                            <p className="mt-2 text-caption leading-relaxed text-muted-foreground">{copy.detail.actionsLead}</p>

                            {model.mitigations.prevention.length + model.preventionFromPolicies.length > 0 ? (
                                <div className="mt-4" data-mitigation-group="prevention">
                                    <h3 className={sectionTitle}>{copy.detail.prevention}</h3>
                                    <p className="mt-1 text-caption leading-relaxed text-muted-foreground">{copy.detail.preventionLead}</p>
                                    <ul className="mt-2 space-y-2">
                                        {model.mitigations.prevention.map((item) => (
                                            <MitigationRow key={`${item.riskId}:${item.label}`} item={item} />
                                        ))}
                                        {model.preventionFromPolicies.map((item) => (
                                            <PreventionFromPolicyRow key={item.id} item={item} copy={copy} area={model.area} />
                                        ))}
                                    </ul>
                                </div>
                            ) : null}

                            {model.mitigations.retain.length > 0 ? (
                                <div className="mt-4" data-mitigation-group="retain">
                                    <h3 className={sectionTitle}>{copy.detail.retain}</h3>
                                    <ul className="mt-2 space-y-2">
                                        {model.mitigations.retain.map((item) => (
                                            <MitigationRow key={`${item.riskId}:${item.label}`} item={item} />
                                        ))}
                                    </ul>
                                </div>
                            ) : null}

                            {model.mitigations.transfer.length > 0 ? (
                                <div className="mt-4" data-mitigation-group="transfer">
                                    <h3 className={sectionTitle}>{copy.detail.transfer}</h3>
                                    <p className="mt-1 text-caption leading-relaxed text-muted-foreground">{copy.detail.transferLead}</p>
                                    <ul className="mt-2 space-y-2">
                                        {model.mitigations.transfer.map((item) => (
                                            <MitigationRow key={`${item.riskId}:${item.label}`} item={item} />
                                        ))}
                                    </ul>
                                    <ActionLink href="/agent" kind="contact_advisor" area={model.area} className="pw-soft-button mt-3">
                                        {copy.detail.discuss}
                                    </ActionLink>
                                </div>
                            ) : null}
                        </>
                    )}
                </section>
              </div>
            </div>
        </WorkspacePage>
    )
}
