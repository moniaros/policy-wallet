/**
 * Output-token caps for the schema-bound pipeline calls.
 *
 * Until Nov 2026 extraction, gap prose and clarity ran with NO output bound
 * («Extraction/gaps/clarity … stay uncapped», model-router.ts). Output is about
 * two thirds of an extraction's cost, and a Gemini 3 response that loops runs to
 * the model's 65,536-token ceiling: ~€1 for one call, billed whether or not the
 * JSON validates (docs/audits/platform-costs-2026-11-25.md A4).
 *
 * The figures are generous multiples of what production measured — extraction
 * averaged ~7k output tokens including thinking (§0.2); gap and clarity
 * responses a few thousand at most — because thinking tokens count against the
 * same budget and a cap that truncates a genuine schedule fails validation.
 * They are STARTING values: re-derive them from §7 query 1 (p99 output per
 * operation) once the database answers. A response cut at the cap ends with
 * finishReason "length"; call-metering logs it.
 */
export const EXTRACTION_MAX_OUTPUT_TOKENS = 16_000
export const GAP_ANALYSIS_MAX_OUTPUT_TOKENS = 8_000
export const CLARITY_MAX_OUTPUT_TOKENS = 8_000
