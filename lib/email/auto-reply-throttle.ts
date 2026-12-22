import { db } from "@/lib/db"
import * as Sentry from "@sentry/nextjs"

const QUIET_PERIOD_MS = 24 * 60 * 60 * 1000

/**
 * Whether a public form may mail its automatic reply to `email`.
 *
 * Anybody can type anybody's address, so the reply goes out once per form and
 * then not again until that address has been quiet for a day. The submissions
 * themselves are the record: the reply belongs to the first one in the window.
 * If that cannot be read, nothing is sent; the submission is already saved.
 */
export async function mayAutoReply(formType: "contact" | "newsletter", email: string, submissionId: string): Promise<boolean> {
    try {
        const first = await db.formSubmission.findFirst({
            where: { formType, email, createdAt: { gte: new Date(Date.now() - QUIET_PERIOD_MS) } },
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            select: { id: true },
        })
        return first?.id === submissionId
    } catch (error) {
        Sentry.captureException(error, { tags: { context: "form_auto_reply_throttle" } })
        return false
    }
}
