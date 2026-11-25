import { z } from "zod"
import { NextResponse } from "next/server"
import { createHash } from "crypto"
import { db } from "@/lib/db"
import { rateLimit } from "@/lib/rate-limit"
import { sendEmail } from "@/lib/email/email-service"
import { normalizeEmail } from "@/lib/identity/normalize-email"
import { rowIsClaimed } from "@/lib/auth/account-claim"
import { sendClaimLink } from "@/lib/auth/claim-email"
import { existingIdentityFor, resetClaimedAccountPassword, RESET_ROW_SELECT } from "@/lib/auth/password-reset"

const OTP_IDENTIFIER_PREFIX = "password_reset_otp:"

const languageSchema = z.enum(["el", "en"]).optional().default("el")

const requestOtpSchema = z.object({
    action: z.literal("request_otp"),
    email: z.string().trim().email().transform((value) => value.toLowerCase()),
    language: languageSchema,
})

const resetWithOtpSchema = z.object({
    action: z.literal("reset_with_otp"),
    email: z.string().trim().email().transform((value) => value.toLowerCase()),
    otp: z.string().trim().regex(/^\d{6}$/),
    password: z.string().min(8).max(128),
    language: languageSchema,
})

const bodySchema = z.union([requestOtpSchema, resetWithOtpSchema])

function getOtpIdentifier(email: string) {
    return `${OTP_IDENTIFIER_PREFIX}${email}`
}

function hashOtp(otp: string): string {
    return createHash("sha256").update(otp).digest("hex")
}

function generateOtpCode() {
    return Math.floor(100000 + Math.random() * 900000).toString()
}

/** The code, in the reader's language (journeys audit B12: it was Greek-only). */
async function sendResetOtpEmail(email: string, otp: string, language: "el" | "en") {
    const el = language === "el"
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto;">
        <h2 style="color: #0f172a;">${el ? "Επαναφορά κωδικού PolicyWallet" : "Reset your PolicyWallet password"}</h2>
        <p>${el ? "Χρησιμοποιήστε τον παρακάτω κωδικό OTP για να ορίσετε νέο κωδικό:" : "Use this one-time code to set a new password:"}</p>
        <div style="margin: 20px 0; font-size: 28px; font-weight: 700; letter-spacing: 6px; color: #0f172a;">${otp}</div>
        <p>${el ? "Ο κωδικός ισχύει για 10 λεπτά." : "The code is valid for 10 minutes."}</p>
        <p style="color: #64748b; font-size: 12px;">${el ? "Αν δεν ζητήσατε επαναφορά, αγνοήστε αυτό το email." : "If you did not ask for a reset, ignore this email."}</p>
      </div>
    `

    const text = el
        ? `Κωδικός OTP επαναφοράς PolicyWallet: ${otp}. Ισχύει για 10 λεπτά.`
        : `PolicyWallet password reset code: ${otp}. Valid for 10 minutes.`

    return sendEmail({
        to: email,
        subject: el ? "Κωδικός επαναφοράς κωδικού - PolicyWallet" : "Your password reset code - PolicyWallet",
        html,
        text,
    })
}

export async function POST(req: Request) {
    const ip = req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip") || "anonymous"

    let parsedBody: z.infer<typeof bodySchema>
    try {
        const json = await req.json()
        parsedBody = bodySchema.parse(json)
    } catch {
        return NextResponse.json(
            { success: false, code: "invalid_request", message: "Μη έγκυρο αίτημα επαναφοράς κωδικού." },
            { status: 400 }
        )
    }

    if (parsedBody.action === "request_otp") {
        const rate = await rateLimit(`auth:otp-reset-request:${ip}:${parsedBody.email}`, 5, 15 * 60 * 1000)
        if (!rate.success) return rate.error!

        try {
            const existingUser = await db.user.findUnique({
                where: { email: normalizeEmail(parsedBody.email) },
                select: { id: true, termsVersionAccepted: true },
            })

            if (existingUser && !rowIsClaimed(existingUser)) {
                // An account nobody has completed (lib/auth/account-claim.ts):
                // a code here could only set a password — completing it needs
                // the person's own terms acceptance, which the claim link asks
                // for. Same answer as any other address, so this tells nobody
                // that the address is an advisor's customer.
                await sendClaimLink(parsedBody.email, parsedBody.language)
                return NextResponse.json({
                    success: true,
                    code: "otp_sent",
                    message: "Αν το email υπάρχει, θα λάβετε κωδικό OTP.",
                })
            }

            if (!existingUser) {
                return NextResponse.json({
                    success: true,
                    code: "otp_sent",
                    message: "Αν το email υπάρχει, θα λάβετε κωδικό OTP.",
                })
            }

            const otp = generateOtpCode()
            const identifier = getOtpIdentifier(parsedBody.email)
            const expires = new Date(Date.now() + 10 * 60 * 1000)

            await db.verificationToken.deleteMany({ where: { identifier } })
            await db.verificationToken.create({
                data: {
                    identifier,
                    token: hashOtp(otp),
                    expires,
                },
            })

            const sent = await sendResetOtpEmail(parsedBody.email, otp, parsedBody.language)
            if (!sent.success) {
                return NextResponse.json(
                    { success: false, code: "otp_send_failed", message: "Αποτυχία αποστολής OTP. Παρακαλώ δοκιμάστε ξανά." },
                    { status: 500 }
                )
            }

            return NextResponse.json({
                success: true,
                code: "otp_sent",
                message: "Στάλθηκε κωδικός OTP στο email σας.",
            })
        } catch (error) {
            console.error("request_otp failed", error)
            return NextResponse.json(
                { success: false, code: "otp_send_failed", message: "Παρουσιάστηκε σφάλμα κατά την αποστολή OTP." },
                { status: 500 }
            )
        }
    }

    const resetRate = await rateLimit(`auth:otp-reset-submit:${ip}:${parsedBody.email}`, 8, 15 * 60 * 1000)
    if (!resetRate.success) return resetRate.error!

    const identifier = getOtpIdentifier(parsedBody.email)
    const record = await db.verificationToken.findFirst({
        where: {
            identifier,
            token: hashOtp(parsedBody.otp),
        },
    })

    if (!record) {
        return NextResponse.json(
            { success: false, code: "otp_invalid", message: "Ο κωδικός OTP δεν είναι έγκυρος." },
            { status: 400 }
        )
    }

    if (new Date() > record.expires) {
        await db.verificationToken.deleteMany({ where: { identifier } }).catch(() => { })
        return NextResponse.json(
            { success: false, code: "otp_expired", message: "Ο κωδικός OTP έληξε. Ζητήστε νέο κωδικό." },
            { status: 400 }
        )
    }

    // The code travelled through the inbox. The same rules as the emailed
    // link (lib/auth/password-reset.ts): a claimed row's password is set — and
    // its identity REPLACED when the address was never proven, so whoever
    // registered it first loses every session (security review 2026-11-25, H1).
    // An unclaimed row is completed only through the claim link, which asks
    // for the person's own terms.
    const row = await db.user.findUnique({ where: { email: normalizeEmail(parsedBody.email) }, select: RESET_ROW_SELECT })
    if (!row) {
        return NextResponse.json(
            { success: false, code: "account_not_found", message: "Δεν βρέθηκε λογαριασμός για αυτό το email." },
            { status: 400 }
        )
    }
    const identity = await existingIdentityFor(parsedBody.email)
    if (identity.status === "unavailable") {
        return NextResponse.json(
            { success: false, code: "service_unavailable", message: "Η υπηρεσία επαναφοράς δεν είναι διαθέσιμη." },
            { status: 503 }
        )
    }
    if (!rowIsClaimed(row) || identity.status === "absent") {
        await db.verificationToken.deleteMany({ where: { identifier } }).catch(() => { })
        await sendClaimLink(parsedBody.email, parsedBody.language)
        return NextResponse.json(
            { success: false, code: "claim_link_sent", message: "Στάλθηκε σύνδεσμος για την ολοκλήρωση του λογαριασμού." },
            { status: 409 }
        )
    }

    const reset = await resetClaimedAccountPassword({
        row,
        email: parsedBody.email,
        password: parsedBody.password,
        language: parsedBody.language,
        existingIdentityId: identity.id,
    })
    if (!reset.success) {
        return NextResponse.json(
            { success: false, code: "update_failed", message: "Αποτυχία ενημέρωσης κωδικού. Δοκιμάστε ξανά." },
            { status: 500 }
        )
    }

    await db.verificationToken.deleteMany({ where: { identifier } }).catch(() => { })

    return NextResponse.json({
        success: true,
        code: "password_updated",
        message: "Ο κωδικός σας ενημερώθηκε επιτυχώς.",
    })
}
