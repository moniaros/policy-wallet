export function isPreventionReminder(event: string) {
    return event === "benefit_reminder" || event === "prevention_reminder"
}

// Use the same timezone and DST rules on initial and delayed delivery.
// Import lazily because the orchestrator itself calls the dispatcher.
export async function reminderQuietUntil(userId: string, now: Date) {
    const { getDeliverySettings, nextAllowedTime } = await import("./orchestrator")
    return nextAllowedTime(now, await getDeliverySettings(userId))
}
