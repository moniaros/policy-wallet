/**
 * Gemini 3 thinking level, per pipeline step — per-step environment overrides.
 *
 * Gemini 3 thinks at `high` unless told otherwise, and thinking tokens are
 * billed as output: about 65% of extraction cost is output
 * (platform-costs-2026-11-25 §0.2, B4). Structured transcription and
 * translation may not need `high`. Whether they do is an accuracy question,
 * so overrides are configured independently:
 *
 *   GEMINI_THINKING_LEVEL_EXTRACTION
 *   GEMINI_THINKING_LEVEL_GAP
 *   GEMINI_THINKING_LEVEL_CLARITY
 *   GEMINI_THINKING_LEVEL_TRANSLATION
 *   GEMINI_THINKING_LEVEL_CLASSIFICATION
 *
 * each one of `minimal | low | medium | high`. Unset uses the model-specific
 * default supplied by the caller, if any. A
 * value that is not a level is ignored, with a warning, rather than failing a
 * customer's analysis on a typo. Read per call rather than parsed with
 * lib/env.ts at boot, so a bad value can never stop the app from starting.
 *
 * The levels are a Gemini 3 setting: a model pinned through
 * GEMINI_MODEL_* or /admin/ai/settings must be a Gemini 3 model for a level to
 * be honoured. Set them only after the extraction eval (B1's gate) has
 * compared field accuracy and reasoning tokens at the new level.
 */
import { logger } from "@/lib/logger"

export const GEMINI_THINKING_LEVELS = ["minimal", "low", "medium", "high"] as const
export type GeminiThinkingLevel = (typeof GEMINI_THINKING_LEVELS)[number]

export const GEMINI_THINKING_ENV = {
    extraction: "GEMINI_THINKING_LEVEL_EXTRACTION",
    gap: "GEMINI_THINKING_LEVEL_GAP",
    clarity: "GEMINI_THINKING_LEVEL_CLARITY",
    translation: "GEMINI_THINKING_LEVEL_TRANSLATION",
    classification: "GEMINI_THINKING_LEVEL_CLASSIFICATION",
} as const

export type GeminiThinkingStep = keyof typeof GEMINI_THINKING_ENV

/** The configured level for a step, or null when none (or an invalid one) is set. */
export function geminiThinkingLevel(step: GeminiThinkingStep): GeminiThinkingLevel | null {
    const name = GEMINI_THINKING_ENV[step]
    const raw = process.env[name]?.trim().toLowerCase()
    if (!raw) return null
    if ((GEMINI_THINKING_LEVELS as readonly string[]).includes(raw)) return raw as GeminiThinkingLevel
    logger("warn", "Ignoring an unknown Gemini thinking level", { variable: name, allowed: GEMINI_THINKING_LEVELS })
    return null
}

/**
 * Spread into a Gemini `generateObject` call: `providerOptions` when a level is
 * configured for the step or a model-specific fallback applies.
 */
export function geminiThinkingOptions(step: GeminiThinkingStep, fallback?: GeminiThinkingLevel): {
    providerOptions?: { google: { thinkingConfig: { thinkingLevel: GeminiThinkingLevel } } }
} {
    const thinkingLevel = geminiThinkingLevel(step) ?? fallback
    return thinkingLevel ? { providerOptions: { google: { thinkingConfig: { thinkingLevel } } } } : {}
}
