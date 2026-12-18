import { recordConversionEvent } from "@/lib/journey/conversion-events"

export const events = [
    "benefit_discovered",
    "step_done",
    "reminder_on",
    "benefit_used",
    "comparison",
    "overlap",
    "report",
    "saving",
    "question",
    "claim",
    "invite",
    "digest",
    "preview",
    "upgrade",
] as const
export type Metric = (typeof events)[number]
export async function metric(userId: string, kind: Metric) {
    await recordConversionEvent(userId, "review_activity", { source: "insurance_review", kind })
}
