import { headers } from "next/headers"
import { connection } from "next/server"
import { isAdminHost } from "@/lib/auth/admin-host"
import { passkeysEnabled } from "@/lib/auth/passkeys"
import { SignInFeatures } from "./PasskeyAvailability"

export default async function SignInLayout({ children }: { children: React.ReactNode }) {
    await connection()
    const adminOnly = isAdminHost((await headers()).get("host"))
    return <SignInFeatures enabled={passkeysEnabled()} adminOnly={adminOnly}>{children}</SignInFeatures>
}
