import { z } from "zod"
import { NextResponse, after } from "next/server"
import { createHmac, randomInt, randomUUID } from "crypto"
import { db } from "@/lib/db"
import { rateLimit } from "@/lib/rate-limit"
import { sendEmail } from "@/lib/email/email-service"
import { normalizeEmail } from "@/lib/identity/normalize-email"
import { getOtpFailureIdentifier, getPasswordResetOtpIdentifier } from "@/lib/tokens"
import { rowIsClaimed } from "@/lib/auth/account-claim"
import { sendClaimLink } from "@/lib/auth/claim-email"
import { existingIdentityFor, passwordFitsAuthProvider, resetClaimedAccountPassword, RESET_ROW_SELECT } from "@/lib/auth/password-reset"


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
    // At most what the auth provider can store (lib/auth/password-reset.ts).
    password: z.string().min(8).max(128).refine(passwordFitsAuthProvider),
    language: languageSchema,
})

const bodySchema = z.union([requestOtpSchema, resetWithOtpSchema])

/**
 * Wrong guesses are counted PER ADDRESS in the database, across every IP,
 * instance and code (security review of #422, H-2): the limiter below is per
 * (IP, address) and per instance, and a code stayed live after a wrong guess,
 * so a spread of IPs could walk the 10^6 space. Five wrong guesses in the
 * window clear every live code for the address.
 */
const OTP_MAX_WRONG_GUESSES = 5
const OTP_FAILURE_WINDOW_MS = 15 * 60 * 1000

/**
 * Salted with the address: the token column is unique across ALL rows, so a
 * bare hash of a 6-digit code collided whenever two addresses drew the same
 * code — and a hash shared across addresses is a lookup table. Keyed with the
 * server's secret: six digits are few enough that anyone could compute every
 * unkeyed hash and look for a match (security scan 2026-12-22).
 */
function hashOtp(identifier: string, otp: string): string {
    const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET
    if (!secret) throw new Error("AUTH_SECRET/NEXTAUTH_SECRET is required to store reset codes")
    return createHmac("sha256", secret).update(`${identifier}:${otp}`).digest("hex")
}

function generateOtpCode() {
    return randomInt(0, 1_000_000).toString().padStart(6, "0")
}

/** Counts this guess and returns how many the window holds, this one included. */
async function recordGuess(email: string): Promise<number> {
    await db.verificationToken.create({
        data: {
            identifier: getOtpFailureIdentifier(email),
            token: getOtpFailureIdentifier(randomUUID()),
            expires: new Date(Date.now() + OTP_FAILURE_WINDOW_MS),
        },
    })
    return db.verificationToken.count({
        where: { identifier: getOtpFailureIdentifier(email), expires: { gt: new Date() } },
    })
}

/** One answer for every address — known, unclaimed or unknown (review of #422, M-1). */
function otpRequestAccepted() {
    return NextResponse.json({
        success: true,
        code: "otp_sent",
        message: "Αν το email υπάρχει, θα λάβετε κωδικό OTP.",
    })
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

        const email = parsedBody.email
        const language = parsedBody.language
        // The work — and the mail — happen AFTER the answer, so neither the body
        // nor the time it takes tells a known address from an unknown one or an
        // advisor's unclaimed customer from an account (review of #422, M-1).
        after(async () => {
            try {
                const existingUser = await db.user.findUnique({
                    where: { email: normalizeEmail(email) },
                    select: { id: true, termsVersionAccepted: true },
                })
                if (!existingUser) return
                if (!rowIsClaimed(existingUser)) {
                    // An account nobody has completed (lib/auth/account-claim.ts):
                    // a code could only set a password; completing it needs the
                    // person's own terms, which the claim link asks for.
                    await sendClaimLink(email, language)
                    return
                }
                const otp = generateOtpCode()
                const identifier = getPasswordResetOtpIdentifier(email)
                const token = hashOtp(identifier, otp)
                await db.verificationToken.create({
                    data: { identifier, token, expires: new Date(Date.now() + 10 * 60 * 1000) },
                })
                // One live code per address: the newest. Concurrent requests
                // each left a live code, multiplying a guesser's odds (H-2).
                await db.verificationToken.deleteMany({ where: { identifier, token: { not: token } } })
                const sent = await sendResetOtpEmail(email, otp, language)
                if (!sent.success) console.error("[reset-password] code mail not sent", { code: "otp_send_failed" })
            } catch (error) {
                console.error("[reset-password] request_otp failed", { name: error instanceof Error ? error.name : "unknown" })
            }
        })
        return otpRequestAccepted()
    }

    const resetRate = await rateLimit(`auth:otp-reset-submit:${ip}:${parsedBody.email}`, 8, 15 * 60 * 1000)
    if (!resetRate.success) return resetRate.error!

    const identifier = getPasswordResetOtpIdentifier(parsedBody.email)
    // The guess is counted BEFORE it is compared: a burst of parallel guesses
    // all passed a check that read the count first. A correct code clears the
    // count at the end.
    const guesses = await recordGuess(parsedBody.email)
    if (guesses > OTP_MAX_WRONG_GUESSES) {
        await db.verificationToken.deleteMany({ where: { identifier } }).catch(() => { })
        return NextResponse.json(
            { success: false, code: "otp_expired", message: "Ο κωδικός OTP έληξε. Ζητήστε νέο κωδικό." },
            { status: 400 }
        )
    }
    const record = await db.verificationToken.findFirst({
        where: {
            identifier,
            token: hashOtp(identifier, parsedBody.otp),
        },
    })

    if (!record) {
        // Counted per address in the database; the fifth wrong guess in the
        // window clears every live code for it (review of #422, H-2).
        if (guesses >= OTP_MAX_WRONG_GUESSES) {
            await db.verificationToken.deleteMany({ where: { identifier } }).catch(() => { })
        }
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

    await db.verificationToken.deleteMany({ where: { identifier: { in: [identifier, getOtpFailureIdentifier(parsedBody.email)] } } }).catch(() => { })

    return NextResponse.json({
        success: true,
        code: "password_updated",
        message: "Ο κωδικός σας ενημερώθηκε επιτυχώς.",
    })
}
