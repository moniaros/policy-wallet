import { getTranslations } from "@/lib/i18n"
import { EMERGENCY_SERVICES, findIncident, type EmergencyService } from "@/lib/incidents/catalogue"

const SERVICES: readonly EmergencyService[] = ["any", "ambulance", "police", "fire"]

/**
 * Everything the no-connection page says that is not about this person: labels, the
 * public emergency numbers and the general first steps after a crash, the one incident
 * that most often happens where there is no signal. The service worker (public/sw.js)
 * keeps it beside the card, so it must stay plain data.
 */
export function offlineCopy(language: "el" | "en") {
    const { offline, incident } = getTranslations(language)
    const crash = findIncident("crash")!
    return {
        ...offline,
        emergency: {
            title: incident.dangerTitle,
            numbers: SERVICES.map((id) => ({
                number: EMERGENCY_SERVICES[id].number,
                label: EMERGENCY_SERVICES[id].label[language],
            })),
        },
        steps: {
            title: crash.title[language],
            source: incident.stepsSource,
            items: crash.steps.map((step) => step[language]),
        },
    }
}
export type OfflineCopy = ReturnType<typeof offlineCopy>
