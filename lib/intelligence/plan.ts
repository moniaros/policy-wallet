// The published final price in euro cents. A different Stripe amount must
// never produce a working checkout, even while the public page is cached.
export const MONTHLY_EUR_CENTS = 4900
export const BUSINESS_SOFTWARE_TAX_CODE = "txcd_10103001"
export const SERVICE = "policywallet_insurance_intelligence"

export function monthlyAmount(locale: "el" | "en") {
    return new Intl.NumberFormat(locale === "el" ? "el-GR" : "en-IE", {
        style: "currency",
        currency: "EUR",
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
    }).format(MONTHLY_EUR_CENTS / 100)
}
