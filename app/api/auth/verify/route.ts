import { db } from "@/lib/db"
import { NextResponse } from "next/server"
import { withApiGuard } from "@/lib/api-guard"
import { z } from "zod"
import { normalizeEmail } from "@/lib/identity/normalize-email"

const verifyEmailPayloadSchema = z.object({
    token: z.string().min(1),
    email: z.string().email(),
})

export const POST = withApiGuard(
    {
        auth: { mode: "public" },
        validation: { body: verifyEmailPayloadSchema },
        rateLimit: {
            limit: 10,
            windowMs: 15 * 60 * 1000,
            key: ({ ip }) => `auth:verify-email:${ip}`,
        },
    },
    async ({ body }) => {
        try {
            const { token, email } = body!

            // 1. Find the verification token in database
            const verificationRecord = await db.verificationToken.findUnique({
                where: {
                    identifier_token: {
                        identifier: email,
                        token: token
                    }
                }
            })

            if (!verificationRecord) {
                return NextResponse.json(
                    { success: false, error: 'Invalid or expired verification link' },
                    { status: 400 }
                )
            }

            // 2. Check if token has expired (15 minutes)
            if (new Date() > verificationRecord.expires) {
                // Delete expired token
                await db.verificationToken.delete({
                    where: {
                        identifier_token: {
                            identifier: email,
                            token: token
                        }
                    }
                })

                return NextResponse.json(
                    { success: false, error: 'Verification link has expired. Please request a new one.' },
                    { status: 400 }
                )
            }

            // 3. Mark user as verified in local database
            await db.user.update({
                where: { email: normalizeEmail(email) },
                data: { emailVerified: new Date() }
            })

            // 4. Also update Supabase Auth to mark email as verified
            const { createAdminClient, lookupSupabaseAuthUserByEmail } = await import("@/lib/supabase/admin")
            const supabaseAdmin = createAdminClient()

            // Get the user by email from Supabase Auth — PAGINATED. The bare
            // listUsers() this replaced read the first page only, so past ~50
            // accounts the confirmation silently never reached Supabase.
            const lookup = await lookupSupabaseAuthUserByEmail(email)

            if (lookup.status !== "unavailable") {
                const user = lookup.status === "found" ? lookup.user : null
                if (user) {
                    // Update user to mark email as confirmed
                    const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(
                        user.id,
                        {
                            email_confirm: true,
                            user_metadata: {
                                ...user.user_metadata,
                                email_verified: true
                            }
                        }
                    )

                    if (updateError) {
                        console.error('Error confirming email in Supabase:', updateError)
                    }
                }
            } else {
                console.error('Supabase auth lookup unavailable; email confirmation not synced')
            }

            // 5. Delete the used token
            await db.verificationToken.delete({
                where: {
                    identifier_token: {
                        identifier: email,
                        token: token
                    }
                }
            })

            return NextResponse.json({
                success: true,
                message: 'Email verified successfully'
            })
        } catch (error) {
            console.error('Verification API error:', error)
            return NextResponse.json(
                { success: false, error: 'Internal server error' },
                { status: 500 }
            )
        }
    }
)
