"use client"

import { createContext } from "react"

/** Keep server credentials and WebAuthn verification out of the sign-in bundle. */
export const PasskeyAvailability = createContext(false)

/** True on admin.policywallet.gr, where the page is the admin login and nothing else. */
export const AdminSignIn = createContext(false)

export function SignInFeatures({ enabled, adminOnly, children }: { enabled: boolean; adminOnly: boolean; children: React.ReactNode }) {
    return (
        <PasskeyAvailability.Provider value={enabled}>
            <AdminSignIn.Provider value={adminOnly}>{children}</AdminSignIn.Provider>
        </PasskeyAvailability.Provider>
    )
}
