import type { Locale } from "./market"

const requests = {
    "intelligence-agency": {
        el: "Θα ήθελα προσφορά για συνδρομή του γραφείου μου στην ανάλυση της ασφαλιστικής αγοράς. Παρακαλώ ενημερώστε με για το κόστος ανά αριθμό χρηστών και τη διάρκεια της άδειας.",
        en: "Please send a quote for Insurance Intelligence for my agency, including pricing by number of users and the licence term.",
    },
    "intelligence-solo": {
        el: "Θα ήθελα προσφορά για ατομική συνδρομή στην ανάλυση της ασφαλιστικής αγοράς. Παρακαλώ ενημερώστε με για το κόστος και τη διάρκεια.",
        en: "Please send a quote for an individual Insurance Intelligence licence, including the price and term.",
    },
    "intelligence-report": {
        el: "Θα ήθελα οικονομική προσφορά για ειδική αναφορά με ανάλυση επιλεγμένων κλάδων και ασφαλιστικών εταιρειών.",
        en: "Please quote for a custom Insurance Intelligence report on selected business lines and insurers.",
    },
}

export type IntelligenceInterest = keyof typeof requests

export function quoteHref(language: Locale, interest: IntelligenceInterest) {
    return (language === "en" ? "/en/contact" : "/contact") + "?interest=" + interest
}

// Only fixed, translated templates can be inserted into a contact form.
export function quoteMessage(language: Locale, interest: unknown) {
    if (typeof interest !== "string" || !Object.hasOwn(requests, interest)) return ""
    const message = requests[interest as IntelligenceInterest][language]
    return language === "el" ? "Insurance Intelligence\n\n" + message : message
}
