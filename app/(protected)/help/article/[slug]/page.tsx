import { getHelpAudience } from "@/lib/help-audience"
import { ArticleClient } from "./ArticleClient"

/** Server shell: which role is reading decides where the article's «open» action leads. */
export default async function HelpArticlePage() {
    return <ArticleClient audience={await getHelpAudience()} />
}
