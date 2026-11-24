// Fictional document amounts, never plan prices, market averages or a quote.
const previous = 240
const renewal = 260
export const samplePremiums = [previous, renewal, renewal - previous] as const

export const policyholderExamples = {
    el: {
        heading: "Όταν συμβεί ζημιά ή έρθει η ανανέωση",
        claims: "Οδηγός ζημιάς",
        incident: "Χτύπησαν το παρκαρισμένο σας αυτοκίνητο. Τι χρειάζεστε για να μιλήσετε με την ασφαλιστική σας;",
        firstStep: "Στο ασφαλιστήριο του αυτοκινήτου, ανοίγετε τη «Δήλωση ζημιάς». Εκεί βλέπετε τι να φωτογραφίσετε και ποια στοιχεία να έχετε πρόχειρα.",
        contact: "Αν βρέθηκαν στο έγγραφο, θα δείτε τον αριθμό του ασφαλιστηρίου και τηλέφωνο επικοινωνίας. Αν λείπει το τηλέφωνο, αναζητήστε το στο πρωτότυπο ασφαλιστήριο.",
        filing: "Τη ζημιά τη δηλώνετε στην ασφαλιστική σας. Το PolicyWallet δεν στέλνει δήλωση.",
        claimsLink: "Δείτε το παράδειγμα ζημιάς",
        renewal: "Σύγκριση ανανέωσης",
        cost: "Πόσο άλλαξε η τιμή της ασφάλειάς σας;",
        compare: "Όταν το PolicyWallet έχει διαβάσει το παλιό και το νέο έγγραφο του ίδιου ασφαλιστηρίου, ανοίγετε τις «Ημερομηνίες & ανανέωση» και βλέπετε τα δύο ποσά δίπλα δίπλα.",
        amounts: ["Παλιό ασφάλιστρο", "Νέο ασφάλιστρο", "Διαφορά"],
        silence: "Αν η ανανέωση δεν αναφέρει τα τζάμια, αυτό από μόνο του δεν σημαίνει ότι σταματά η κάλυψη. Ρωτήστε τον ασφαλιστή σας τι ισχύει.",
        renewalLink: "Δείτε τη σύγκριση ποσών",
        sample: "Υποθετικά παραδείγματα για ασφάλιση αυτοκινήτου.",
    },
    en: {
        heading: "When you have a claim or your renewal arrives",
        claims: "Claim guide",
        incident: "Someone hit your parked car. What do you need when you call your insurer?",
        firstStep: "Open your car policy and go to “Making a claim”. You can see what to photograph and what details to have ready.",
        contact: "If found in the document, your policy number and a contact phone number appear here. If the phone number is missing, check your original policy.",
        filing: "You report the damage to your insurer. PolicyWallet does not file a claim.",
        claimsLink: "See the claim example",
        renewal: "Renewal comparison",
        cost: "How much has the price of your car insurance changed?",
        compare: "Once PolicyWallet has read both the previous document and the renewal for the same policy, open “Dates & renewal” to see the two amounts side by side.",
        amounts: ["Previous premium", "New premium", "Difference"],
        silence: "If the renewal doesn’t mention windscreen cover, that alone doesn’t mean the cover has ended. Ask your agent what applies.",
        renewalLink: "See how the amounts compare",
        sample: "Fictional examples of car insurance.",
    },
} as const
