/** The risk tools an insurance agent has for a client, for the public agents page. */
export const agentRiskCopy = {
    el: {
        title: "Δείξτε στον πελάτη πόσα θα πλήρωνε, με δικά του ποσά",
        tools: [
            ["Δοκιμή ζημιάς", "Πόσο θα κόστιζε ένα γεγονός, τι αναφέρουν τα ασφαλιστήρια του πελάτη ότι πληρώνουν και τι μένει σε εκείνον."],
            ["Σχέδιο κινδύνων", "Μία απόφαση για κάθε κίνδυνο, με υπεύθυνο και ημερομηνία επανελέγχου. Εκτυπώνεται και ως αναφορά."],
            ["Πελάτες ανά περιοχή", "Μετά από σεισμό, πλημμύρα ή πυρκαγιά, βλέπετε ποιοι έχουν ασφαλισμένο κτίριο στην περιοχή και ποιους να καλέσετε πρώτα."],
        ],
        plans: "Σε όλα τα πλάνα ασφαλιστών.",
        open: "Δείτε τη δοκιμή ζημιάς",
    },
    en: {
        title: "Show clients what they would pay, in their own amounts",
        tools: [
            ["Loss test", "What an event would cost, what the client's policies state they pay and what is left to the client."],
            ["Risk plan", "One decision for each risk, with a person responsible and a review date. It also prints as a report."],
            ["Clients by area", "After an earthquake, flood or fire, see who has an insured building in the area and who to call first."],
        ],
        plans: "On every agent plan.",
        open: "See the loss test",
    },
} as const
