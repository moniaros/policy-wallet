import { connection } from "next/server"
import { passkeysEnabled } from "@/lib/auth/passkeys"
import { SignInFeatures } from "./PasskeyAvailability"

export default async function SignInLayout({ children }: { children: React.ReactNode }) {
    await connection()
    return <SignInFeatures enabled={passkeysEnabled()}>{children}</SignInFeatures>
}
