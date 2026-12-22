import { db } from "@/lib/db"
import { v4 as uuidv4 } from "uuid"

const PASSWORD_RESET_IDENTIFIER_PREFIX = "password_reset:"
const PASSWORD_RESET_OTP_IDENTIFIER_PREFIX = "password_reset_otp:"

export function getPasswordResetIdentifier(email: string) {
    return `${PASSWORD_RESET_IDENTIFIER_PREFIX}${email.trim().toLowerCase()}`
}

export function getPasswordResetOtpIdentifier(email: string) {
    return `${PASSWORD_RESET_OTP_IDENTIFIER_PREFIX}${email}`
}

/** Wrong guesses against a mailed code, counted per address. */
export function getOtpFailureIdentifier(email: string) {
    return `password_reset_otp_failure:${email}`
}

/** Every identifier a link or code mailed to this address is stored under. */
export function emailTokenIdentifiers(email: string): string[] {
    return [email, getPasswordResetIdentifier(email), getPasswordResetOtpIdentifier(email), getOtpFailureIdentifier(email)]
}

/** A requested change of sign-in address: the account that asked, and the address it wants. */
export const emailChangePrefix = (userId: string) => `email_change:${userId}:`

/** One pending change per account, for an hour. A new request replaces the last. */
export async function generateEmailChangeToken(userId: string, newEmail: string) {
    await clearEmailChange(userId)
    return db.verificationToken.create({
        data: {
            identifier: `${emailChangePrefix(userId)}${newEmail}`,
            token: uuidv4(),
            expires: new Date(Date.now() + 3600 * 1000),
        },
    })
}

export async function clearEmailChange(userId: string) {
    await db.verificationToken.deleteMany({ where: { identifier: { startsWith: emailChangePrefix(userId) } } })
}

/** The address this account is waiting to confirm, if any. */
export async function pendingEmailChange(userId: string): Promise<string | null> {
    const pending = await db.verificationToken.findFirst({
        where: { identifier: { startsWith: emailChangePrefix(userId) }, expires: { gt: new Date() } },
        select: { identifier: true },
    })
    return pending ? pending.identifier.slice(emailChangePrefix(userId).length) : null
}

/** Spend the link, once, for the account that asked for it. */
export async function consumeEmailChangeToken(userId: string, newEmail: string, token: string): Promise<boolean> {
    const spent = await db.verificationToken.deleteMany({
        where: { identifier: `${emailChangePrefix(userId)}${newEmail}`, token, expires: { gt: new Date() } },
    })
    return spent.count === 1
}

export async function generateVerificationToken(email: string) {
    const token = uuidv4()
    const expires = new Date(new Date().getTime() + 3600 * 1000) // 1 hour

    // Stage a candidate. Only retire earlier links once the mail service accepts it.
    const verificationToken = await db.verificationToken.create({
        data: {
            identifier: email,
            token,
            expires
        }
    })

    return verificationToken
}

export async function generatePasswordResetToken(email: string) {
    const token = uuidv4()
    const expires = new Date(new Date().getTime() + 30 * 60 * 1000) // 30 minutes
    const identifier = getPasswordResetIdentifier(email)

    await db.verificationToken.deleteMany({ where: { identifier } })

    return db.verificationToken.create({
        data: {
            identifier,
            token,
            expires,
        },
    })
}

export async function validatePasswordResetToken(email: string, token: string) {
    const identifier = getPasswordResetIdentifier(email)
    const record = await db.verificationToken.findFirst({
        where: {
            identifier,
            token,
        },
    })

    if (!record) {
        return { success: false as const, error: "Invalid reset link." }
    }

    if (new Date() > record.expires) {
        await db.verificationToken.delete({
            where: {
                identifier_token: {
                    identifier,
                    token,
                },
            },
        }).catch(() => { })
        return { success: false as const, error: "Reset link has expired." }
    }

    return { success: true as const }
}

export async function consumePasswordResetToken(email: string, token: string) {
    const identifier = getPasswordResetIdentifier(email)

    await db.verificationToken.delete({
        where: {
            identifier_token: {
                identifier,
                token,
            },
        },
    }).catch(() => { })

    return { success: true as const }
}
