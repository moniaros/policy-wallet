"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { SearchX } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"

/**
 * The 404 INSIDE the signed-in app — shown when a protected page calls
 * `notFound()`: a policy that was deleted, a reminder for a policy that is not
 * (or no longer) the reader's, a questionnaire sent to someone else.
 *
 * The root `app/not-found.tsx` is right for an unknown public URL, but its one
 * button opens the public homepage. A person who tapped an old reminder was
 * moved out of their own account to the marketing site (journeys audit
 * 2026-11-25, B8). This one renders inside the app shell, in the reader's
 * language, and leads back into the account: `/dashboard` sends every role to
 * its own home.
 */
export default function ProtectedNotFound() {
    const { t } = useLanguage()
    const router = useRouter()
    const copy = t.appNotFound

    return (
        <main className="mx-auto flex max-w-md flex-col items-center px-4 py-16 text-center">
            <div className="pw-card-chip mb-5" aria-hidden="true">
                <SearchX className="h-5 w-5" strokeWidth={1.75} />
            </div>
            <h1 className="text-h3 font-semibold tracking-tight text-foreground">{copy.title}</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{copy.body}</p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <Link href="/dashboard" className="pw-primary-button min-h-11 justify-center">
                    {copy.home}
                </Link>
                <button type="button" onClick={() => router.back()} className="pw-soft-button min-h-11">
                    {copy.back}
                </button>
            </div>
        </main>
    )
}
