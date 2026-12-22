import { publicCheckoutAvailability } from "@/lib/pricing/stripe-mode"
import { SignUpFormPage } from "../SignupForm"
import { registrationsOpen } from "@/lib/auth/registration-gate"
import { describeInvite } from "@/lib/invites/describe-invite"

export default async function PolicyholderSignUpPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
    const { token } = await searchParams
    const [open, invitation] = await Promise.all([registrationsOpen(), describeInvite(token)])
    return <SignUpFormPage fixedRole="policyholder" checkoutBlock={publicCheckoutAvailability().reason} registrationsOpen={open} invitation={invitation} />
}
