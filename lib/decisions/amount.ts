/**
 * Euros and cents from what someone typed: «1.138,27», «1,138.27», «420 €».
 * A single separator followed by one or two digits is the decimal one; anything
 * else groups thousands. Null when it holds no number.
 */
export function parseAmount(text: string): number | null {
    const clean = text.replace(/[^\d.,]/g, "")
    if (!/\d/.test(clean)) return null
    const cents = clean.match(/[.,](\d{1,2})$/)
    const whole = (cents ? clean.slice(0, cents.index) : clean).replace(/\D/g, "")
    return Math.min(10_000_000, Number(whole || 0) + (cents ? Number(cents[1].padEnd(2, "0")) / 100 : 0))
}
