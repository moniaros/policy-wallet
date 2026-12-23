import { pageTitle } from "@/lib/i18n/page-title"
import { getGuideSummaries } from '@/lib/guides/content'
import { getHelpAudience } from '@/lib/help-audience'
import { HelpClient } from './HelpClient'

export const generateMetadata = pageTitle((t) => t.help.pageTitle)

/**
 * Server shell: resolves the compact guide index here so the ~60KB `guides`
 * module (bodies, FAQs, sources) never ships to the client — only the slug,
 * bilingual title + summary and reading time cross into the browser. Same
 * discipline the glossary hints follow.
 */
export default async function HelpPage() {
    return <HelpClient guideSummaries={getGuideSummaries()} audience={await getHelpAudience()} />
}
