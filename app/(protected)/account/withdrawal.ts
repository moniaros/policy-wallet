"use server"

import { createHash } from "node:crypto"
import { z } from "zod"
import { getAuthenticatedUserOrNull } from "@/lib/auth-helpers"
import { db, isUniqueConstraintViolation } from "@/lib/db"
import { sendWithdrawalReceipts } from "@/lib/email/form-emails"
import { formatDateTime } from "@/lib/i18n/format"
import { describeContract, withdrawalCopy } from "@/lib/billing/withdrawal-copy"

const inputSchema = z.object({
    id: z.string().min(1).max(128),
    name: z.string().trim().min(1).max(150).regex(/^[^\r\n<>]+$/),
    email: z.email(),
    language: z.enum(["el", "en"]),
    confirmed: z.literal(true),
})

type Result = { status: "failed" } | { status: "sent" | "recorded" | "pending"; receipt: string }

// A declaration is a customer instruction for review. Never refund a card,
// change a Stripe subscription or alter insurance policies in this action.
export async function submitWithdrawal(input: unknown): Promise<Result> {
    const parsed = inputSchema.safeParse(input)
    if (!parsed.success) return { status: "failed" }
    const auth = await getAuthenticatedUserOrNull()
    if (!auth || auth.dbUser.email !== parsed.data.email) return { status: "failed" }
    const { id, name, email, language } = parsed.data
    const userId = auth.dbUser.id
    const sub = await db.subscription.findFirst({
        where: { id, userId, provider: "stripe", stripeSubscriptionId: { not: null }, plan: { planType: "policyholder" } },
        select: { id: true, createdAt: true, plan: { select: { displayName: true } } },
    })
    if (!sub) return { status: "failed" }

    const copy = withdrawalCopy[language]
    const contract = describeContract({ id, started: sub.createdAt.toISOString(), plan: sub.plan.displayName }, language)
    const declaration = [copy.statement, `${copy.name}: ${name}`, `${copy.contract}: ${contract}`, `${copy.email}: ${email}`].join("\n")
    // One claim per contract, including concurrent confirmations. Keep the
    // declaration in the two inboxes and the download, out of technical logs.
    const key = "withdrawal_" + createHash("sha256").update(userId + ":" + id).digest("hex")
    const digest = createHash("sha256").update(declaration).digest("hex")
    const timestamp = new Date()
    const receiptAt = (time: Date) => [copy.receipt, declaration, `${copy.time}: ${formatDateTime(time, language, { day: "numeric", month: "long", second: "2-digit", timeZoneName: "long" })}`].join("\n\n")
    try {
        await db.activityLog.create({ data: {
            id: key, timestamp, adminUserId: userId, adminEmail: "billing", targetUserId: userId,
            actionType: "SUBSCRIPTION_WITHDRAWAL", description: "Customer submitted a subscription withdrawal",
            metadata: { subscriptionId: id, digest, language, status: "pending" },
        } })
    } catch (error) {
        if (!isUniqueConstraintViolation(error)) return { status: "failed" }
        const previous = await db.activityLog.findFirst({
            where: { id: key, targetUserId: userId, actionType: "SUBSCRIPTION_WITHDRAWAL" },
            select: { timestamp: true, metadata: true },
        })
        const meta = previous?.metadata as { digest?: string; status?: string } | null
        if (!previous || meta?.digest !== digest) return { status: "failed" }
        const status = meta.status === "sent" || meta.status === "recorded" ? meta.status : "pending"
        return { status, receipt: receiptAt(previous.timestamp) }
    }
    const receipt = receiptAt(timestamp)
    const status = await sendWithdrawalReceipts(receipt, copy.receipt, auth.dbUser.emailVerified ? email : null)
    await db.activityLog.update({
        where: { id: key }, data: { metadata: { subscriptionId: id, digest, language, status } },
    }).catch(() => undefined)
    return { status, receipt }
}
