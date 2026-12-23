import { pageTitle } from "@/lib/i18n/page-title"
import { getHelpAudience } from "@/lib/help-audience"
import { ArticleClient } from "./ArticleClient"

/** Server shell: which role is reading decides where the article's «open» action leads. */
export const generateMetadata = pageTitle((t) => t.help.pageTitle)

export default async function HelpArticlePage() {
    return <ArticleClient audience={await getHelpAudience()} />
}
