import type { Metadata } from "next"
import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { getTranslations } from "@/lib/i18n"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"

type Dictionary = ReturnType<typeof getTranslations>

/**
 * The browser tab of a signed-in page, in the reader's language, from the same
 * label its menu entry uses. Without one a page inherits the public site's
 * title, so an advisor's six open tabs all read the same marketing line.
 *
 * `export const generateMetadata = pageTitle((t) => t.nav.renewals)`
 *
 * Never a person's name or a policy number: tab titles reach browser history.
 */
export function pageTitle(label: (t: Dictionary) => string): () => Promise<Metadata> {
    return async () => {
        const session = await getAuthenticatedUserOrNull()
        return { title: label(getTranslations(resolveUserLanguage(session?.dbUser.preferredLanguage))) }
    }
}
