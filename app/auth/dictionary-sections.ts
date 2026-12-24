import { getTranslations } from "@/lib/i18n"
import type { Language } from "@/lib/i18n/types"

/** The dictionary sections the sign-in and sign-up pages read. */
export const AUTH_SECTIONS = ["auth", "errors", "common"] as const

export function authSections(language: Language) {
    const { auth, errors, common } = getTranslations(language)
    return { auth, errors, common } satisfies Record<(typeof AUTH_SECTIONS)[number], unknown>
}
