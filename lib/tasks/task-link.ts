import { safeInternalPath } from "@/lib/auth/safe-redirect"

const PHONE = /^tel:\+?[\d().-]{2,20}$/

/**
 * Where a task may lead: a page of this app or, on a task people made for
 * themselves, a phone number (the insurer's assistance line from their policy).
 * A task someone else made reads as the platform's own instruction, so it never
 * leads to an address or a number that person chose. "" = not allowed.
 */
export function taskLink(url: string | null | undefined, madeForSelf: boolean): string {
    if (madeForSelf && url && PHONE.test(url)) return url
    return safeInternalPath(url, "")
}
