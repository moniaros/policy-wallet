/** Multiple numbers, extensions and instructions remain readable without guessing what to dial.
 * The standalone offline renderer in public/sw.js follows the same rule. */
export function assistancePhoneHref(number: string | null | undefined): string | undefined {
    const digits = number?.replace(/[\s().-]+/g, "")
    return digits && /^\+?\d{3,15}$/.test(digits) ? "tel:" + digits : undefined
}
