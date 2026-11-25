/**
 * The owner's «a policy was removed» notice, in both languages.
 *
 * `deletePolicy` used to interpolate the raw identity columns —
 * «Το ασφαλιστήριο ${policyNumber} (${insurerName}) διαγράφηκε…» — and deleting
 * a failed upload, the most common reason to delete, put
 * `__PENDING_EXTRACTION__` / `Unknown Insurer` into it. Production's outbound
 * scrub then reduced it to a sentence that named no policy at all, and dev/test
 * threw after the row was gone (journeys audit 2026-11-25, A13).
 *
 * The name comes from `policyLabel` (the only module that knows the
 * placeholders). Without a readable insurer or number, the policy is named by
 * its branch and the day it was added — both always known — so the owner can
 * still tell WHICH policy went, which is the point of a notice that exists
 * because a managing agent can delete too.
 */
import { el, en } from "@/lib/i18n"
import { formatDate } from "@/lib/i18n/format"
import { normalizeBranch } from "@/lib/insurance/taxonomy"
import { policyLabel } from "@/lib/wallet/policy-identity"

export interface RemovedPolicyIdentity {
    insurerName: string | null
    policyNumber: string | null
    lineOfBusiness: string | null
    createdAt: Date
}

function fill(template: string, vars: Record<string, string>): string {
    return template.replace(/\{(\w+)\}/g, (_m, key: string) => vars[key] ?? "")
}

export function policyRemovedOwnerMessage(policy: RemovedPolicyIdentity): { el: string; en: string } {
    const label = policyLabel(policy)
    if (label) {
        return {
            el: fill(el.notifications.policyRemovedOwner.named, { label }),
            en: fill(en.notifications.policyRemovedOwner.named, { label }),
        }
    }
    const branch = normalizeBranch(policy.lineOfBusiness)
    const dates = { el: formatDate(policy.createdAt, "el"), en: formatDate(policy.createdAt, "en") }
    // An unrecognised line resolves to `other`, which names nothing.
    if (branch.id !== "other") {
        return {
            el: fill(el.notifications.policyRemovedOwner.branch, { branch: branch.genitiveEl, date: dates.el }),
            en: fill(en.notifications.policyRemovedOwner.branch, { branch: branch.label.en.toLowerCase(), date: dates.en }),
        }
    }
    return {
        el: fill(el.notifications.policyRemovedOwner.unnamed, { date: dates.el }),
        en: fill(en.notifications.policyRemovedOwner.unnamed, { date: dates.en }),
    }
}
