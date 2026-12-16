import { logger } from "@/lib/logger"
import { withApiGuard } from "@/lib/api-guard"
import { displayPersonName } from "@/lib/wallet/policy-identity"
import { db as prisma } from "@/lib/db"
import { NextResponse } from "next/server"
import { notifyCounterparty } from "@/lib/notifications"
import { createSignedUrlForStoredObject, isOwnedStorageUrl, resolveSupabaseStorageObject } from "@/lib/supabase/storage-download"
import { deleteFile, uploadFile } from "@/lib/storage"
import { validateUploadFile } from "@/lib/security/file-upload"
import { documentLabel } from "@/components/collaboration/types"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"

// Only the two participants can retrieve this response, while connected.
// The object prefix is assigned by PATCH, never supplied by a browser.
export const GET = withApiGuard(
    { auth: { mode: "user" } },
    async ({ auth, params }) => {
        const { id } = params as { id: string }
        if (!id) return NextResponse.json({ error: "Missing request" }, { status: 400 })
        const userId = auth!.dbUser.id
        const request = await prisma.documentRequest.findFirst({
            where: {
                id, status: "uploaded",
                relationship: { status: "active", OR: [{ agentUserId: userId }, { policyholderUserId: userId }] },
            },
            select: { uploadedDocumentUrl: true },
        })
        const url = request?.uploadedDocumentUrl
        const object = url && isOwnedStorageUrl(url) ? resolveSupabaseStorageObject(url) : null
        const prefix = `requests/${id}/`
        if (!url || object?.bucket !== "uploads" || !object.objectPath.startsWith(prefix)
            || !/^[a-f0-9-]{36}\.[a-z0-9]+$/i.test(object.objectPath.slice(prefix.length))) {
            return NextResponse.json({ error: "Document unavailable" }, { status: 404 })
        }
        const extension = object.objectPath.split(".").pop()
        const signed = await createSignedUrlForStoredObject(url, 60, `document.${extension}`)
        if (!signed) return NextResponse.json({ error: "Document unavailable" }, { status: 404 })
        return NextResponse.redirect(signed, { headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } })
    }
)

export const PATCH = withApiGuard(
    {
        auth: { mode: "user" },
        rateLimit: { limit: 20, windowMs: 60 * 1000, key: ({ auth }) => `response:${auth!.dbUser.id}` },
    },
    async ({ req, auth, params }) => {
        const { id } = params as { id: string }
        if (!id) return NextResponse.json({ error: "Missing request" }, { status: 400 })
        const userId = auth!.dbUser.id
        const documentRequest = await prisma.documentRequest.findFirst({
            where: {
                id, status: "pending",
                relationship: { status: "active", OR: [{ agentUserId: userId }, { policyholderUserId: userId }] },
            },
            include: { relationship: true },
        })
        if (!documentRequest) return NextResponse.json({ error: "Not found" }, { status: 404 })

        if (documentRequest.relationship.agentUserId === userId) {
            const body = await req.json().catch(() => null)
            if (!["expired", "cancelled"].includes(body?.status)) {
                return NextResponse.json({ error: "Invalid status" }, { status: 400 })
            }
            const result = await prisma.documentRequest.updateMany({
                where: { id, status: "pending", relationship: { status: "active", agentUserId: userId } },
                data: { status: body.status },
            })
            return NextResponse.json(result)
        }

        // Bind fresh bytes to the request. Accepting a client-provided URL
        // would let an unrelated object be presented as a response.
        const form = await req.formData().catch(() => null)
        const file = form?.get("file")
        if (!(file instanceof File) || !(await validateUploadFile(file, { category: "document" })).ok) {
            return NextResponse.json({ error: "Invalid file" }, { status: 400 })
        }
        const fileUrl = await uploadFile(file, `requests/${id}`)
        const locale = resolveUserLanguage(auth!.dbUser.preferredLanguage)
        const labelEl = documentLabel(documentRequest.documentType, "el")
        const label = documentLabel(documentRequest.documentType, locale)
        const completed = await prisma.$transaction(async tx => {
            const result = await tx.documentRequest.updateMany({
                where: { id, status: "pending", relationship: { status: "active", policyholderUserId: userId } },
                data: { uploadedDocumentUrl: fileUrl, status: "uploaded", completedAt: new Date() },
            })
            if (!result.count) return false
            await tx.collaborationMessage.create({
                data: {
                    threadId: documentRequest.threadId, senderUserId: userId, messageType: "system",
                    body: locale === "el" ? `Ανέβηκε · ${label}` : `Document uploaded · ${label}`,
                },
            })
            await tx.collaborationThread.update({
                where: { id: documentRequest.threadId },
                data: { status: "resolved", lastActivityAt: new Date() },
            })
            return true
        }).catch(async error => {
            if (!await deleteFile(fileUrl)) logger("error", "Document response cleanup failed", { requestId: id })
            throw error
        })
        if (!completed) {
            if (!await deleteFile(fileUrl)) logger("error", "Document response cleanup failed", { requestId: id })
            return NextResponse.json({ error: "Request closed" }, { status: 409 })
        }

        // Named, not «ο πελάτης»: an advisor with a book needs to know WHICH
        // client answered (PW-BRIDGE-01 I-16, tier 2).
        const uploaderName = displayPersonName(auth!.dbUser.name)
        await notifyCounterparty({
            userId: documentRequest.relationship.agentUserId,
            eventType: "document_uploaded",
            title: {
                el: "Ο πελάτης ανέβασε το έγγραφο που ζητήσατε",
                en: "Your client uploaded the requested document",
            },
            message: {
                el: `${uploaderName || "Ο πελάτης"} ανέβασε: ${labelEl}.`,
                en: `${uploaderName || "Your client"} uploaded: ${documentLabel(documentRequest.documentType, "en")}.`,
            },
            relatedObjectType: "thread",
            relatedObjectId: documentRequest.threadId,
        })
        return NextResponse.json({ id, status: "uploaded" })
    }
)
