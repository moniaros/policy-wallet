"use client"

import { createContext } from "react"

/** Keep server credentials and WebAuthn verification out of the sign-in bundle. */
export const PasskeyAvailability = createContext(false)

export function SignInFeatures({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
    return <PasskeyAvailability.Provider value={enabled}>{children}</PasskeyAvailability.Provider>
}
