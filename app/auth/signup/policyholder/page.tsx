import { publicCheckoutAvailability } from "@/lib/pricing/stripe-mode"
import { SignUpFormPage } from "../SignupForm"
import { registrationsOpen } from "@/lib/auth/registration-gate"

export default async function PolicyholderSignUpPage() {
    return <SignUpFormPage fixedRole="policyholder" checkoutBlock={publicCheckoutAvailability().reason} registrationsOpen={await registrationsOpen()} />
}
