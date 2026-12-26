import type { LossEvent } from "@/lib/risk/policy-facts"

/** What other pages need of the public loss test: its events by name and the way in. Small, because the site's shared shell loads it. */
export const lossBandCopy: Record<"el" | "en", Record<"title" | "lead" | "open" | "amount", string> & { names: Record<LossEvent, string> }> = {
    el: {
        title: "Πόσα θα έμεναν σε εσάς;",
        lead: "Γράψτε το κόστος και τι αναφέρει το ασφαλιστήριό σας. Βλέπετε αμέσως τι δεν καλύπτεται, χωρίς λογαριασμό.",
        open: "Κάντε τη δοκιμή",
        amount: "Πόσα θα έμεναν σε εσάς",
        names: {
            earthquake: "Σεισμός",
            flood: "Πλημμύρα",
            fire: "Πυρκαγιά",
            car: "Ολική ζημιά οχήματος",
            death: "Απώλεια ζωής",
            workStop: "Αδυναμία εργασίας",
            hospital: "Νοσηλεία",
            liability: "Ζημιά σε τρίτο",
            cyber: "Ηλεκτρονική απάτη",
            business: "Διακοπή επιχείρησης",
        },
    },
    en: {
        title: "How much would be left to you?",
        lead: "Type the cost and what your policy states. See at once what is not covered, with no account.",
        open: "Run the test",
        amount: "How much would be left to you",
        names: {
            earthquake: "Earthquake",
            flood: "Flood",
            fire: "Fire",
            car: "Vehicle written off",
            death: "Death",
            workStop: "Unable to work",
            hospital: "Hospital stay",
            liability: "Harm to someone else",
            cyber: "Online fraud",
            business: "Business closed",
        },
    },
}

/** Said once, in the account, after the amounts arrive. */
export const lossClaimCopy = {
    el: { kept: "Κρατήσαμε τα ποσά από τη δοκιμή ζημιάς.", open: "Άνοιγμα" },
    en: { kept: "We kept your amounts from the loss test.", open: "Open" },
} as const
