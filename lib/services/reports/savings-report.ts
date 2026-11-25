/**
 * Savings Report Generator
 *
 * Deterministic HTML generation for savings report export (Pro feature).
 * Produces a print-ready HTML page from analysis result JSON.
 * Users can print to PDF via browser (Ctrl+P / Cmd+P).
 */

import { getTranslations } from "@/lib/i18n"
import { normalizeBranch } from "@/lib/insurance/taxonomy"
import { formatCurrency, resolveLocale } from "@/lib/i18n/format"
import { displayInsurerName, displayPolicyNumber } from "@/lib/wallet/policy-identity"
import { excludeUnderReview, provenanceCitation } from "@/lib/gaps/provenance"
import type { Composition } from "@/lib/gaps/composition"
import type { RecordStatusResult } from "@/lib/wallet/record-status"
import type { ProvenanceLine } from "@/lib/gaps/findings-provenance"
import { englishDeferredFor } from "@/lib/wallet/english-translation"

/** Resolve a dotted i18n key ("dashboard.home.recPriorityCritical") from the store. */
function resolveReportKey(language: "en" | "el", key: string): string {
    const resolved = key
        .split(".")
        .reduce<any>((node, part) => (node == null ? node : node[part]), getTranslations(language))
    return typeof resolved === "string" ? resolved : key
}

// The report names no severity: provenance (B3) is the only class a finding
// carries here, and findings still under review are omitted (see below).

interface SavingsOpportunity {
    action: { en: string; el: string } | string
    rationale: { en: string; el: string } | string
    estimatedAnnualSavingsEur: number | null
    confidence: number
}

interface GapResult {
    slug: string
    explanation?: { en: string; el: string } | string
    suggestion?: { en: string; el: string } | string
    severity?: string
}

/**
 * The gaps the RULES decided, passed in by the caller from GapInstance rows.
 *
 * This used to be derived here as `resultJson.gapResults.filter(g => g.isDetected)`.
 * That field no longer exists — the model does not get to say whether a gap was
 * detected (lib/services/ai/ai-service.interface.ts) — so the filter silently
 * matched nothing and this section of every report went out empty.
 *
 * Dropping the filter would have been worse than the bug: `gapResults` is a bag
 * of AI PROSE keyed by slug, not a detection list, so rendering all of it would
 * print gaps the rules never found. The decided set has to come from the rows.
 */
export interface DecidedGapForReport {
    slug: string
    severity?: string
}

function localized(val: any, lang: "en" | "el" = "en"): string {
    if (!val) return ""
    if (typeof val === "string") return val
    return val[lang] || val.en || val.el || ""
}

/**
 * Optional agent branding for the report header/footer. All string values are
 * escaped before interpolation; `brandColor` is validated as a hex before it
 * ever reaches the stylesheet (never interpolate raw untrusted CSS).
 */
export interface AgentReportBranding {
    agencyName?: string | null
    logoUrl?: string | null
    brandColor?: string | null
    website?: string | null
    phone?: string | null
}

/** The B2C default heading color — also the fallback when no valid brandColor. */
const DEFAULT_HEADING_COLOR = "#16213e"

/**
 * Accept ONLY a `#RGB` / `#RRGGBB` hex. Anything else returns null so the
 * caller falls back to the default — untrusted branding text never lands in CSS.
 */
function sanitizeHexColor(input?: string | null): string | null {
    if (!input) return null
    const value = input.trim()
    return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value) ? value : null
}

export function generateSavingsReportHtml(
    resultJson: Record<string, any>,
    generatedAt: string,
    language: "en" | "el" = "en",
    branding?: AgentReportBranding,
    decidedGaps: DecidedGapForReport[] = [],
    /** B0.3: which run the gaps come from, and whether the latest attempt is that run. */
    provenance: ProvenanceLine | null = null,
    /** V3: the run predates the catalogue plan — what was checked cannot be stated. Never a composition in a report. */
    prePlan: { dateLabel: string | null } | null = null,
    /** Goal 4: the catalogue moved on after this run — the findings stand, dated, and a new analysis would include the added checks. */
    staleCatalogue: { dateLabel: string | null } | null = null,
    /**
     * B2: what the rules actually checked, two lines with their denominators —
     * the SAME measurement the policy page renders (PW-BRIDGE-01 C-04). A report
     * that lists findings without it implies a completeness the app never claims.
     * When a real composition is passed it also carries its own stale sentence,
     * so the standalone `staleCatalogue` caveat is suppressed to avoid saying it
     * twice.
     */
    composition: Composition | null = null,
    /**
     * B1: where the work on this record has got to (PW-BRIDGE-01 C-03). A report
     * whose underlying record is «Προς επιβεβαίωση» must say so — an advisor
     * hands this to a customer, and the values in it may still be the machine's
     * reading of the document rather than anything a person has checked.
     */
    recordStatus: RecordStatusResult | null = null
): string {
    const loc = (val: any) => localized(val, language)
    const metadata = resultJson.metadata ?? {}
    const savings: SavingsOpportunity[] = resultJson.savingsOpportunities ?? []
    // Rules decide WHICH gaps exist; the stored AI output only supplies the words.
    // Defaulting to [] keeps a caller that forgets to pass them honest-empty
    // rather than silently reprinting the prose bag as if it were findings.
    const prose = new Map<string, any>(
        ((resultJson.gapResults ?? []) as any[]).map((g) => [g.slug, g])
    )
    // Findings still under provenance review never reach a report (B3); the
    // report says so without counting them.
    const classifiedGaps = excludeUnderReview(decidedGaps, (d) => d.slug)
    const underReviewOmitted = classifiedGaps.length < decidedGaps.length
    const gaps: GapResult[] = classifiedGaps.map((d) => ({
        slug: d.slug,
        severity: d.severity,
        explanation: prose.get(d.slug)?.explanation,
        suggestion: prose.get(d.slug)?.suggestion,
    }))
    const summary = resultJson.plainLanguageSummary
    const snapshot = resultJson.coverageSnapshot

    const totalSavings = savings.reduce(
        (sum, s) => sum + (s.estimatedAnnualSavingsEur ?? 0),
        0
    )

    const formatDate = (iso: string) => {
        try {
            // This pinned "en-GB" while every label above it switched on
            // `language` — so a Greek branded report went out to the client with
            // Greek headings and English dates. Athens-pinned like every other
            // contractual-date render (raw zone shifts the day at Athens midnight).
            const dateLocale = resolveLocale(language)
            return new Date(iso).toLocaleDateString(dateLocale, {
                year: "numeric",
                month: "long",
                day: "numeric",
                timeZone: "Europe/Athens",
            })
        } catch {
            return iso
        }
    }

    // ── Optional agent branding ──────────────────────────────────────
    // When `branding` is absent every value below collapses to "" / the
    // default color, so the emitted HTML is byte-identical to the B2C report.
    const agencyName = branding?.agencyName?.trim() || ""
    const logoUrl = branding?.logoUrl?.trim() || ""
    const website = branding?.website?.trim() || ""
    const phone = branding?.phone?.trim() || ""
    const hasBranding = Boolean(branding && (agencyName || logoUrl))
    const accent = sanitizeHexColor(branding?.brandColor) || DEFAULT_HEADING_COLOR
    const headingColor = hasBranding ? "var(--pw-accent)" : DEFAULT_HEADING_COLOR

    const brandingStyleVars = hasBranding
        ? `\n  :root { --pw-accent: ${accent}; }` +
          `\n  .agency-header { display: flex; align-items: center; gap: 14px; margin-bottom: 20px; padding-bottom: 16px; border-bottom: 2px solid var(--pw-accent); }` +
          `\n  .agency-header img { max-height: 52px; max-width: 180px; object-fit: contain; }` +
          `\n  .agency-name { font-size: 18px; font-weight: 700; color: var(--pw-accent); }` +
          `\n  .agency-contact { font-size: 12px; color: #666; margin-top: 2px; }` +
          `\n  .powered-by { font-weight: 600; color: var(--pw-accent); margin-bottom: 6px; }`
        : ""

    // Static report labels: this is a client-facing (and agent-branded) document,
    // so every heading must follow `language`, not just the dates + disclaimer.
    const L = (el: string, en: string) => (language === "el" ? el : en)
    // B6: a run whose owner reads Greek keeps its prose in Greek on the English
    // side too. An English report says so, rather than presenting Greek
    // paragraphs under English headings without a word.
    const englishDeferredBlock = englishDeferredFor(language, resultJson.remediation?.englishTranslation)
        ? `<div class="section-caveat">${escapeHtml(resolveReportKey(language, "analysis.translationDeferred"))}: ${escapeHtml(resolveReportKey(language, "analysis.translationDeferredHint"))}</div>`
        : ""
    // B0.3: a client-facing document names the run its findings came from and
    // states a failed latest attempt, with or without findings to list.
    const provenanceBlock = provenance
        ? `<h2>${escapeHtml(resolveReportKey(language, "gapProvenance.label"))}</h2>\n<div class="section-caveat" data-provenance-state="${escapeHtml(provenance.state)}">${escapeHtml(provenance.text)}</div>`
        : ""
    // ── The two lines the app renders, in the report (C-04) ──────────────
    //
    // Same translation keys as components/gaps/CoverageComposition, so the
    // wording cannot drift between the screen and the document. `pre_plan`,
    // `unauthored` and `no_run` are already covered by the caveats below; only a
    // real composition adds anything here.
    const compositionBlock = (() => {
        if (composition?.kind !== "composition") return ""
        const key = (k: string) => resolveReportKey(language, `composition.${k}`)
        const fill = (t: string, vars: Record<string, string | number>) =>
            Object.entries(vars).reduce((acc, [k, v]) => acc.split(`{${k}}`).join(String(v)), t)
        const { coverage, recording } = composition
        const lines: string[] = []
        if (coverage.checked > 0) {
            const lead = coverage.checked === 1 ? key("coverageCheckedOne") : fill(key("coverageChecked"), { checked: coverage.checked })
            const detail =
                coverage.indeterminate === coverage.checked
                    ? fill(key("allIndeterminate"), { count: coverage.indeterminate })
                    : [
                          fill(key("covered"), { count: coverage.covered }),
                          fill(key("notCovered"), { count: coverage.notCovered }),
                          ...(coverage.indeterminate > 0 ? [fill(key("indeterminate"), { count: coverage.indeterminate })] : []),
                      ].join(" · ")
            lines.push(`<p data-fact="composition.coverage"><strong>${escapeHtml(lead)}</strong> ${escapeHtml(detail)}</p>`)
        }
        if (recording.checked > 0) {
            const lead = recording.checked === 1 ? key("recordingCheckedOne") : fill(key("recordingChecked"), { checked: recording.checked })
            const detail = [
                fill(key("recorded"), { count: recording.recorded }),
                fill(key("notRecorded"), { count: recording.notRecorded }),
            ].join(" · ")
            lines.push(`<p data-fact="composition.recording"><strong>${escapeHtml(lead)}</strong> ${escapeHtml(detail)}</p>`)
        }
        if (lines.length === 0) return ""
        if (composition.stale) {
            const stale = composition.stale.runDateLabel
                ? fill(key("staleCatalogue"), { date: composition.stale.runDateLabel })
                : key("staleCatalogueNoDate")
            lines.push(`<p class="section-caveat" data-fact="composition.stale" data-composition-state="stale_catalogue">${escapeHtml(stale)}</p>`)
        }
        lines.push(`<p class="section-caveat">${escapeHtml(key("reviewFraming"))}</p>`)
        return `<div data-fact="composition.lines" data-catalogue-version="${escapeHtml(composition.catalogueVersion)}">${lines.join("\n")}</div>`
    })()

    // ── Where the record itself has got to (C-03) ────────────────────────
    //
    // An advisor hands this document to a customer. If the values in it are
    // still the machine's reading, unconfirmed by any person, the document has
    // to say so — the app already does, on both sides.
    const recordStateBlock = (() => {
        if (!recordStatus || recordStatus.status === "confirmed") {
            if (recordStatus?.status === "confirmed" && recordStatus.confirmedBy === "agent") {
                return `<div class="section-caveat" data-fact="record.status">${escapeHtml(resolveReportKey(language, "recordStatus.confirmedByAgent"))}</div>`
            }
            return ""
        }
        const labelKey: Record<string, string> = {
            under_examination: "recordStatus.underExamination",
            needs_data: "recordStatus.needsData",
            awaiting_confirmation: "recordStatus.awaitingConfirmation",
            inactive: "recordStatus.inactive",
        }
        const label = resolveReportKey(language, labelKey[recordStatus.status] ?? "recordStatus.underExamination")
        const framing = resolveReportKey(language, "recordStatus.describesRecord")
        return `<div class="section-caveat" data-fact="record.status" data-record-status="${escapeHtml(recordStatus.status)}">${escapeHtml(label)} — ${escapeHtml(framing)}</div>`
    })()

    const preparedByLabel = L("Ετοιμάστηκε από", "Prepared by")
    const reportTitle = L("Έκθεση Εξοικονόμησης &amp; Κάλυψης", "Savings &amp; Coverage Report")
    const contactBits = [website, phone].filter(Boolean).map((b) => escapeHtml(b)).join(" · ")
    const headerBlock = hasBranding
        ? `<div class="agency-header">${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(agencyName)}">` : ""}<div>${agencyName ? `<div class="agency-name">${escapeHtml(agencyName)}</div>` : ""}${contactBits ? `<div class="agency-contact">${contactBits}</div>` : ""}</div></div>
<h1>${reportTitle}</h1>
<p class="subtitle">${agencyName ? `${preparedByLabel} ${escapeHtml(agencyName)} · ` : ""}${formatDate(generatedAt)}</p>`
        : `<h1>${reportTitle}</h1>
<p class="subtitle">${L("Δημιουργήθηκε", "Generated")} ${formatDate(generatedAt)} ${L("από το", "by")} PolicyWallet</p>`

    const poweredByBlock = hasBranding
        ? `<p class="powered-by">Powered by PolicyWallet</p>\n  `
        : ""

    return `<!DOCTYPE html>
<html lang="${language}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${L("Έκθεση", "Savings Report")} — ${escapeHtml(displayPolicyNumber(metadata.policyNumber) || "Policy")}</title>
<style>${brandingStyleVars}
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1a1a2e; line-height: 1.6; padding: 40px; max-width: 800px; margin: 0 auto; }
  @media print { body { padding: 20px; } .no-print { display: none; } }
  h1 { font-size: 24px; margin-bottom: 4px; color: ${headingColor}; }
  h2 { font-size: 18px; margin: 28px 0 12px; color: ${headingColor}; border-bottom: 2px solid #e8e8f0; padding-bottom: 6px; }
  h3 { font-size: 15px; margin: 16px 0 8px; color: #0f3460; }
  .subtitle { color: #666; font-size: 14px; margin-bottom: 24px; }
  .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 24px; margin-bottom: 24px; font-size: 14px; }
  .meta-label { color: #888; }
  .meta-value { font-weight: 500; }
  .savings-total { background: #e8f5e9; border-radius: 8px; padding: 16px 20px; margin-bottom: 24px; }
  .savings-total .amount { font-size: 28px; font-weight: 700; color: #2e7d32; }
  .savings-total .label { color: #388e3c; font-size: 14px; }
  .savings-total .caveat { color: #444; font-size: 12px; margin-top: 8px; line-height: 1.5; }
  .savings-card { background: #f8f9fa; border-radius: 6px; padding: 14px 16px; margin-bottom: 10px; border-left: 4px solid #43a047; }
  .savings-card .action { font-weight: 600; font-size: 14px; }
  .savings-card .rationale { font-size: 13px; color: #555; margin-top: 4px; }
  .savings-card .estimate { font-size: 13px; color: #2e7d32; margin-top: 4px; font-weight: 500; }
  .gap-card { background: #fff3e0; border-radius: 6px; padding: 12px 16px; margin-bottom: 8px; border-left: 4px solid #ef6c00; }
  .gap-card.high, .gap-card.critical { border-left-color: #c62828; background: #fce4ec; }
  .gap-card .slug { font-weight: 600; font-size: 14px; }
  .gap-card .detail { font-size: 13px; color: #555; margin-top: 4px; }
  .badge { display: inline-block; font-size: 11px; padding: 2px 8px; border-radius: 10px; font-weight: 600; text-transform: uppercase; }
  .badge-high, .badge-critical { background: #ffcdd2; color: #b71c1c; }
  .badge-medium { background: #ffe0b2; color: #e65100; }
  .badge-low { background: #e8f5e9; color: #2e7d32; }
  .section-caveat { color: #444; font-size: 12px; margin: 0 0 12px; line-height: 1.5; }
  .coverage-list { font-size: 13px; columns: 2; column-gap: 24px; }
  .coverage-list li { margin-bottom: 4px; }
  .footer { margin-top: 40px; padding-top: 16px; border-top: 1px solid #e0e0e0; font-size: 12px; color: #999; }
  .print-btn { background: #1565c0; color: #fff; border: none; padding: 10px 20px; border-radius: 6px; cursor: pointer; font-size: 14px; margin-bottom: 24px; }
  .print-btn:hover { background: #0d47a1; }
</style>
</head>
<body>

<button class="print-btn no-print" onclick="window.print()">${L("Εκτύπωση / Αποθήκευση ως PDF", "Print / Save as PDF")}</button>

${headerBlock}

<div class="meta-grid">
  <span class="meta-label">${L("Ασφαλιστική", "Insurer")}</span><span class="meta-value">${escapeHtml(displayInsurerName(metadata.insurerName) || "—")}</span>
  <span class="meta-label">${L("Αριθμός ασφαλιστηρίου", "Policy Number")}</span><span class="meta-value">${escapeHtml(displayPolicyNumber(metadata.policyNumber) || "—")}</span>
  <span class="meta-label">${L("Τύπος", "Type")}</span><span class="meta-value">${escapeHtml(metadata.lineOfBusiness ? normalizeBranch(metadata.lineOfBusiness).label[language] : "—")}</span>
  <span class="meta-label">${L("Περίοδος", "Period")}</span><span class="meta-value">${escapeHtml(metadata.startDate ? formatDate(metadata.startDate) : "—")} ${L("έως", "to")} ${escapeHtml(metadata.endDate ? formatDate(metadata.endDate) : "—")}</span>
  <span class="meta-label">${L("Ασφάλιστρο", "Premium")}</span><span class="meta-value">${metadata.premiumAmount != null ? escapeHtml(formatCurrency(Number(metadata.premiumAmount), language, { currency: "EUR", decimals: 2 })) : "—"}</span>
</div>

${englishDeferredBlock}${summary ? `<h2>${L("Σύνοψη", "Summary")}</h2><p style="font-size:14px">${escapeHtml(loc(summary))}</p>` : ""}

<h2>${L("Ευκαιρίες Εξοικονόμησης", "Savings Opportunities")}</h2>
${savings.length === 0 ? `<p style='font-size:14px;color:#888'>${L("Δεν εντοπίστηκαν ευκαιρίες εξοικονόμησης.", "No savings opportunities identified.")}</p>` : ""}

${totalSavings > 0 ? `
<div class="savings-total">
  <div class="amount">${escapeHtml(formatCurrency(totalSavings, language, { currency: "EUR", decimals: 0 }))}</div>
  <div class="label">${L("Εκτιμώμενη ετήσια δυνατότητα εξοικονόμησης", "Estimated annual savings potential")}</div>
  <div class="caveat">${L(
      "Οι εκτιμήσεις προκύπτουν από ανάλυση AI του εγγράφου σας και είναι ενδεικτικές — τα πραγματικά ποσά εξαρτώνται από τις προσφορές των ασφαλιστών. Χαμηλότερο ασφάλιστρο μπορεί να σημαίνει μικρότερη κάλυψη: συγκρίνετε τις καλύψεις, όχι μόνο την τιμή. Αυθεντική πηγή παραμένει το ασφαλιστήριό σας.",
      "Estimates come from AI analysis of your document and are indicative — actual amounts depend on insurer quotes. A lower premium can mean less cover: compare the covers, not just the price. Your policy document remains the authoritative source."
  )}</div>
</div>
` : ""}

${savings.map((s) => `
<div class="savings-card">
  <div class="action">${escapeHtml(loc(s.action))}</div>
  <div class="rationale">${escapeHtml(loc(s.rationale))}</div>
  ${s.estimatedAnnualSavingsEur ? `<div class="estimate">${L("Ενδεικτική εκτίμηση", "Indicative estimate")}: ${escapeHtml(formatCurrency(Number(s.estimatedAnnualSavingsEur), language, { currency: "EUR", decimals: 0 }))}/${L("έτος", "year")}</div>` : ""}
</div>
`).join("")}

${provenanceBlock}
${recordStateBlock}
${compositionBlock}
${prePlan ? `<div class="section-caveat" data-composition-state="pre_plan">${escapeHtml(prePlan.dateLabel ? L(`Ευρήματα από την ανάλυση της ${prePlan.dateLabel}. Η ανάλυση αυτή προηγείται του σχεδίου ελέγχων, οπότε δεν μπορεί να δηλωθεί τι ακριβώς ελέγχθηκε — τα ευρήματα δεν αποτελούν πλήρη αξιολόγηση.`, `Findings from the analysis of ${prePlan.dateLabel}. That analysis predates the check plan, so what was checked cannot be stated — these findings are not a complete assessment.`) : L("Ευρήματα από παλαιότερη ανάλυση που προηγείται του σχεδίου ελέγχων: δεν μπορεί να δηλωθεί τι ακριβώς ελέγχθηκε.", "Findings from an earlier analysis that predates the check plan: what was checked cannot be stated."))}</div>` : ""}
${staleCatalogue && composition?.kind !== "composition" ? `<div class="section-caveat" data-composition-state="stale_catalogue">${escapeHtml(staleCatalogue.dateLabel ? L(`Η ανάλυση έγινε στις ${staleCatalogue.dateLabel}. Έχουν προστεθεί έλεγχοι από τότε — μια νέα ανάλυση θα τους περιλάβει.`, `This analysis ran on ${staleCatalogue.dateLabel}. Checks have been added since — a new analysis will include them.`) : L("Έχουν προστεθεί έλεγχοι μετά από αυτή την ανάλυση — μια νέα ανάλυση θα τους περιλάβει.", "Checks have been added since this analysis — a new analysis will include them."))}</div>` : ""}
${underReviewOmitted ? `<div class="section-caveat">${escapeHtml(L("Ευρήματα που είναι ακόμη υπό αξιολόγηση δεν περιλαμβάνονται σε αυτή την αναφορά· τα βλέπετε στο ασφαλιστήριο.", "Findings still under review are not included in this report; they are shown on the policy."))}</div>` : ""}
${gaps.length > 0 ? `
<h2>${L("Εντοπισμένα Κενά Κάλυψης", "Coverage Gaps Detected")} (${gaps.length})</h2>
${gaps.map((g) => `
<div class="gap-card">
  <div class="slug">${escapeHtml(g.slug.replace(/_/g, " "))}</div>
  ${(() => { const c = provenanceCitation(g.slug); return c ? `<div class="detail" data-fact="gap.citation">${escapeHtml(L("Νομοθετική απαίτηση", "Legal requirement"))} · ${escapeHtml(L(c.el, c.en))}</div>` : "" })()}
  ${g.explanation ? `<div class="detail">${escapeHtml(loc(g.explanation))}</div>` : ""}
  ${g.suggestion ? `<div class="detail"><strong>${L("Σύσταση", "Recommendation")}:</strong> ${escapeHtml(loc(g.suggestion))}</div>` : ""}
</div>
`).join("")}
` : ""}

${snapshot ? `
<h2>${L("Στιγμιότυπο Κάλυψης", "Coverage Snapshot")}</h2>
${snapshot.covered?.length ? `
<h3>${L("Καλύπτονται", "Covered")}</h3>
<ul class="coverage-list">${(snapshot.covered as string[]).map((c: string) => `<li>${escapeHtml(c)}</li>`).join("")}</ul>
` : ""}
${snapshot.notCovered?.length ? `
<h3>${L("Δεν καλύπτονται", "Not Covered")}</h3>
<ul class="coverage-list">${(snapshot.notCovered as string[]).map((c: string) => `<li>${escapeHtml(c)}</li>`).join("")}</ul>
` : ""}
${snapshot.exclusions?.length ? `
<h3>${L("Εξαιρέσεις", "Exclusions")}</h3>
<ul class="coverage-list">${(snapshot.exclusions as string[]).map((c: string) => `<li>${escapeHtml(c)}</li>`).join("")}</ul>
` : ""}
` : ""}

<div class="footer">
  ${poweredByBlock}${escapeHtml(getTranslations(language).common.aiAdviceDisclaimer)}
</div>

</body>
</html>`
}

function escapeHtml(str: string): string {
    return str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
}
