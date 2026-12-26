import type { CoverAnswer } from "@/lib/loss-check/model"
import type { LossResult } from "@/lib/risk/loss-test"
import type { LossEvent } from "@/lib/risk/policy-facts"
import type { Treatment } from "@/lib/risk/decisions"

interface EventCopy {
    lead: string
    /** What the amount field asks for, and what the policy's figure is called. */
    amount?: string
    amountHint?: string
    limit: string
    /** Three questions a policy schedule or an insurer can answer. */
    ask: [string, string, string]
    /** One concrete step for each decision. «Avoid» is left out where nobody can. */
    steps: Partial<Record<Treatment, string>>
}

type Copy = {
    title: string; lead: string; privacy: string
    pick: string; change: string; amounts: string; policy: string; household: string
    covers: Record<CoverAnswer, string>
    fields: Record<"income" | "savings" | "mortgage" | "loans" | "share" | "whole" | "years" | "months" | "ownShare" | "ownShareHint" | "perMonth" | "waitingDays" | "savingsHint" | "limitHint", string>
    result: Record<"title" | "cost" | "policies" | "savings" | "left" | "between" | "nothing" | "savingsEnough" | "savingsLeft" | "months" | "onlyCost" | "coverDecides" | "limitDecides" | "underinsured" | "share" | "basis", string>
    needs: Record<LossResult["needs"][number], string>
    ask: Record<"title" | "lead" | "quoteTitle" | "quoteLead" | "copy" | "copied" | "failed" | "opening" | "quoteOpening", string>
    decide: Record<"title" | "lead" | "when" | "week" | "month" | "quarter" | "calendar" | "calendarTitle" | "calendarText" | "later", string>
    choices: Record<Treatment, { name: string; lead: string }>
    compare: Record<"title" | "lead", string>
    keep: Record<"title" | "lead" | "create" | "signin" | "note", string>
    how: { title: string; items: [string, string][] }
    events: Record<LossEvent, EventCopy>
}

/** The public loss test, for someone without an account. */
export const lossCheckCopy: Record<"el" | "en", Copy> = {
    el: {
        title: "Αν συμβεί κάτι, πόσα θα πληρώσετε εσείς;",
        lead: "Διαλέξτε ένα γεγονός και γράψτε τα δικά σας ποσά. Θα δείτε τι θα κόστιζε, τι πληρώνει το ασφαλιστήριό σας και τι μένει σε εσάς.",
        privacy: "Χωρίς λογαριασμό. Τα ποσά δεν φεύγουν από τη συσκευή σας όσο χρησιμοποιείτε τη σελίδα.",
        pick: "Τι θέλετε να δοκιμάσετε;", change: "Άλλο γεγονός", amounts: "Τα δικά σας ποσά", policy: "Τι αναφέρει το ασφαλιστήριό σας;", household: "Χρήματα στην άκρη",
        covers: { yes: "Το καλύπτει", no: "Δεν το καλύπτει", unsure: "Δεν ξέρω", none: "Δεν έχω ασφαλιστήριο" },
        fields: {
            income: "Ετήσιο εισόδημα", savings: "Αποταμιεύσεις", mortgage: "Στεγαστικό δάνειο", loans: "Άλλα δάνεια",
            share: "Ζημιά στο κτίριο", whole: "Ολική", years: "Χρόνια εισοδήματος", months: "Μήνες",
            ownShare: "Απαλλαγή", ownShareHint: "Το μέρος που πληρώνετε εσείς: 300 ή 2%", perMonth: "Πληρώνει τον μήνα", waitingDays: "Ημέρες αναμονής",
            savingsHint: "Προαιρετικό", limitHint: "Αφήστε το κενό αν δεν το ξέρετε",
        },
        result: {
            title: "Θα πληρώνατε εσείς", cost: "Κόστος", policies: "Πληρώνει το ασφαλιστήριο", savings: "Από τις αποταμιεύσεις", left: "Πέρα από τις αποταμιεύσεις", between: "{min} έως {max}",
            nothing: "Με αυτά τα ποσά το πληρώνει όλο το ασφαλιστήριο, εφόσον ισχύουν οι όροι του.", savingsEnough: "Φτάνουν οι αποταμιεύσεις σας, αλλά τελειώνουν εκεί.", savingsLeft: "Φτάνουν οι αποταμιεύσεις σας. Θα σας έμεναν τουλάχιστον {amount}.", months: "Όσο το εισόδημά σας για {months} μήνες.",
            onlyCost: "Απαντήστε τι αναφέρει το ασφαλιστήριό σας για να δείτε πόσα θα πληρώνατε εσείς.",
            coverDecides: "Το αν υπάρχει αυτή η κάλυψη αλλάζει το αποτέλεσμα έως {amount}.",
            limitDecides: "Το ποσό έως το οποίο πληρώνει αλλάζει το αποτέλεσμα έως {amount}.",
            underinsured: "Το κτίριο είναι ασφαλισμένο για λιγότερο από το κόστος ανακατασκευής. Η αποζημίωση μπορεί να μειωθεί αναλογικά (ν. 2496/1997, άρθρο 17).",
            share: "Το ποσοστό απαλλαγής μπορεί να υπολογίζεται στο κεφάλαιο ή στη ζημιά. Υπολογίστηκαν και τα δύο.",
            basis: "Υπολογισμός μόνο από όσα γράψατε. Δεν χρησιμοποιούμε εκτιμήσεις της αγοράς ούτε πιθανότητες. Την τελική αποζημίωση την ορίζουν οι όροι του ασφαλιστηρίου.",
        },
        needs: { amount: "Γράψτε ένα ποσό για να δείτε το αποτέλεσμα.", income: "Γράψτε το ετήσιο εισόδημα για να δείτε το αποτέλεσμα.", incomeOrDebt: "Γράψτε το εισόδημα ή τα δάνεια για να δείτε το αποτέλεσμα." },
        ask: {
            title: "Τι να ψάξετε στο ασφαλιστήριο", lead: "Ή ρωτήστε την ασφαλιστική σας εταιρεία ή τον ασφαλιστή σας.",
            quoteTitle: "Τι να ρωτήσετε πριν πάρετε ασφάλιση", quoteLead: "Για κάθε προσφορά που συγκρίνετε, ζητήστε γραπτή απάντηση.", quoteOpening: "Καλησπέρα σας. Πριν αποφασίσω για την προσφορά σας, θα ήθελα γραπτή απάντηση στα παρακάτω:",
            copy: "Αντιγραφή ερωτήσεων", copied: "Αντιγράφηκαν", failed: "Δεν αντιγράφηκαν. Επιλέξτε το κείμενο με το χέρι.",
            opening: "Καλησπέρα σας. Θα ήθελα να μου απαντήσετε γραπτά στα παρακάτω για το ασφαλιστήριό μου:",
        },
        decide: {
            title: "Τι θα κάνετε για αυτόν τον κίνδυνο;", lead: "Υπάρχουν λίγοι τρόποι να τον χειριστείτε. Διαλέξτε έναν και βάλτε ημερομηνία να το ξαναδείτε.",
            when: "Να το ξαναδείτε σε", week: "1 εβδομάδα", month: "1 μήνα", quarter: "3 μήνες", calendar: "Προσθήκη στο ημερολόγιο",
            calendarTitle: "PolicyWallet · Επανέλεγχος", calendarText: "Δείτε αν προχώρησε αυτό που είχατε αποφασίσει στη δοκιμή ζημιάς.",
            later: "Η υπενθύμιση δεν αναφέρει το γεγονός ούτε ποσά.",
        },
        choices: {
            reduce: { name: "Μικρότερη ζημιά", lead: "Μέτρα πριν συμβεί" }, transfer: { name: "Ασφάλιση", lead: "Την πληρώνει άλλος" },
            retain: { name: "Δικά σας χρήματα", lead: "Την πληρώνετε εσείς" }, avoid: { name: "Αποφυγή", lead: "Φεύγει η αιτία" },
        },
        compare: { title: "Όσα δοκιμάσατε", lead: "Πρώτο αυτό που μπορεί να σας κοστίσει περισσότερο." },
        keep: {
            title: "Συνεχίστε με τα πραγματικά σας έγγραφα", lead: "Στον λογαριασμό σας η ίδια δοκιμή χρησιμοποιεί όσα διαβάσαμε στα ασφαλιστήριά σας. Εκεί κρατάτε και μία απόφαση για κάθε κίνδυνο, με ημερομηνία επανελέγχου.",
            create: "Κρατήστε τα ποσά σε λογαριασμό", signin: "Έχω λογαριασμό",
            note: "Με αυτά τα κουμπιά τα ποσά μένουν στη συσκευή σας έως 7 ημέρες και μεταφέρονται στον λογαριασμό σας μόλις συνδεθείτε. Όσα είπατε για το ασφαλιστήριο δεν μεταφέρονται.",
        },
        how: {
            title: "Πώς γίνεται ο υπολογισμός", items: [
                ["Μόνο δικά σας ποσά", "Δεν συμπληρώνουμε μέσους όρους. Αν λείπει ένα ποσό, το ζητάμε."],
                ["Το «δεν ξέρω» μένει ανοιχτό", "Βλέπετε και την καλή και την κακή περίπτωση, γιατί κανείς δεν έχει ελέγξει ακόμη τι ισχύει."],
                ["Χωρίς πιθανότητες", "Η σελίδα δείχνει πόσο θα κόστιζε ένα γεγονός, όχι πόσο πιθανό είναι."],
            ],
        },
        events: {
            earthquake: {
                lead: "Ζημιά στο σπίτι", amount: "Κόστος ανακατασκευής", amountHint: "Πόσο κοστίζει να ξαναχτιστεί, όχι η εμπορική του αξία", limit: "Ασφαλισμένο κεφάλαιο κτιρίου",
                ask: ["Αναφέρεται ο σεισμός στις καλύψεις ή στις εξαιρέσεις;", "Για ποιο ποσό είναι ασφαλισμένο το κτίριο;", "Ποια είναι η απαλλαγή για σεισμό και πάνω σε ποιο ποσό υπολογίζεται;"],
                steps: { reduce: "Έλεγχος του κτιρίου από πολιτικό μηχανικό.", transfer: "Γραπτή προσφορά με σεισμό, για ολόκληρο το κόστος ανακατασκευής.", retain: "Ένα ποσό στην άκρη, τουλάχιστον όσο η απαλλαγή.", avoid: "Μετακόμιση σε άλλο κτίριο." },
            },
            flood: {
                lead: "Νερό από βροχή ή ποτάμι", amount: "Κόστος ανακατασκευής", amountHint: "Πόσο κοστίζει να ξαναχτιστεί, όχι η εμπορική του αξία", limit: "Ασφαλισμένο κεφάλαιο κτιρίου",
                ask: ["Αναφέρεται η πλημμύρα ή μόνο η διαρροή σωλήνων;", "Καλύπτονται υπόγειοι χώροι και αποθήκες;", "Ποια είναι η απαλλαγή για πλημμύρα;"],
                steps: { reduce: "Καθαρές υδρορροές και πολύτιμα αντικείμενα μακριά από το υπόγειο.", transfer: "Γραπτή προσφορά που αναφέρει την πλημμύρα με το όνομά της.", retain: "Ένα ποσό στην άκρη για επισκευές και αντικείμενα.", avoid: "Άλλη χρήση για τους χώρους που πλημμυρίζουν." },
            },
            fire: {
                lead: "Φωτιά στο σπίτι ή από δάσος", amount: "Κόστος ανακατασκευής", amountHint: "Πόσο κοστίζει να ξαναχτιστεί, όχι η εμπορική του αξία", limit: "Ασφαλισμένο κεφάλαιο κτιρίου",
                ask: ["Καλύπτεται και η πυρκαγιά από δάσος;", "Για ποιο ποσό είναι ασφαλισμένο το κτίριο;", "Καλύπτεται το ενοίκιο άλλου σπιτιού όσο διαρκούν οι επισκευές;"],
                steps: { reduce: "Ανιχνευτές καπνού, πυροσβεστήρας και καθαρός χώρος γύρω από το σπίτι.", transfer: "Γραπτή προσφορά για ολόκληρο το κόστος ανακατασκευής.", retain: "Ένα ποσό στην άκρη για τις πρώτες εβδομάδες.", avoid: "Απομάκρυνση υλικών που παίρνουν εύκολα φωτιά." },
            },
            car: {
                lead: "Ατύχημα με δική σας ευθύνη", amount: "Αξία του οχήματος", amountHint: "Πόσο θα κόστιζε σήμερα ένα ίδιο", limit: "Πληρώνει έως",
                ask: ["Υπάρχει κάλυψη ιδίων ζημιών ή μόνο αστική ευθύνη;", "Πώς ορίζεται η αξία του οχήματος σε ολική ζημιά;", "Ποια είναι η απαλλαγή σε κάθε ζημιά;"],
                steps: { reduce: "Τακτικός έλεγχος σε φρένα και ελαστικά.", transfer: "Γραπτή προσφορά με ίδιες ζημιές, δίπλα στη σημερινή.", retain: "Ένα ποσό στην άκρη για αντικατάσταση.", avoid: "Λιγότερες διαδρομές ή ζωή χωρίς δικό σας όχημα." },
            },
            death: {
                lead: "Το εισόδημα σταματά, τα δάνεια μένουν", limit: "Ποσό που πληρώνει",
                ask: ["Ποιοι αναφέρονται ως δικαιούχοι;", "Πληρώνει σε ασθένεια ή μόνο σε ατύχημα;", "Η ασφάλιση του δανείου πληρώνει όλο το υπόλοιπο ή ένα μέρος;"],
                steps: { reduce: "Μικρότερο υπόλοιπο στα δάνεια.", transfer: "Γραπτή προσφορά για το ποσό που μένει ακάλυπτο.", retain: "Αποταμιεύσεις που αρκούν για όσους βασίζονται σε εσάς." },
            },
            workStop: {
                lead: "Μήνες χωρίς εισόδημα", limit: "Πληρώνει τον μήνα",
                ask: ["Πληρώνει σε ασθένεια ή μόνο σε ατύχημα;", "Μετά από πόσες ημέρες ξεκινά και πόσους μήνες διαρκεί;", "Μειώνεται αν υπάρχει παροχή από ασφαλιστικό φορέα ή εργοδότη;"],
                steps: { reduce: "Λιγότερα σταθερά έξοδα κάθε μήνα.", transfer: "Γραπτή προσφορά για μηνιαίο εισόδημα σε ασθένεια και ατύχημα.", retain: "Αποταμιεύσεις για τους μήνες που δοκιμάσατε." },
            },
            hospital: {
                lead: "Λογαριασμός σε ιδιωτικό νοσοκομείο", amount: "Λογαριασμός νοσοκομείου", amountHint: "Ένα ποσό από προσφορά ή παλιό λογαριασμό", limit: "Πληρώνει έως",
                ask: ["Ποιο είναι το ανώτατο ποσό τον χρόνο;", "Πόσα πληρώνει ο ασφαλισμένος σε κάθε νοσηλεία;", "Ποια νοσοκομεία περιλαμβάνονται και τι εξαιρείται;"],
                steps: { reduce: "Οι προληπτικές εξετάσεις που δικαιούστε.", transfer: "Γραπτή προσφορά με ανώτατο ποσό, απαλλαγή και νοσοκομεία.", retain: "Ένα ποσό στην άκρη για την απαλλαγή ή για νοσηλεία." },
            },
            liability: {
                lead: "Κάποιος ζητά αποζημίωση από εσάς", amount: "Ποσό που ζητούν", amountHint: "Για παράδειγμα, από διαρροή στο κάτω διαμέρισμα", limit: "Πληρώνει έως",
                ask: ["Υπάρχει αστική ευθύνη στην ασφάλεια σπιτιού;", "Ποια μέλη της οικογένειας και ποια κατοικίδια περιλαμβάνονται;", "Πληρώνονται και τα έξοδα δικηγόρου;"],
                steps: { reduce: "Συντήρηση σε σωλήνες, μπαλκόνια και τέντες.", transfer: "Γραπτή προσφορά για αστική ευθύνη, μόνη της ή μαζί με το σπίτι.", retain: "Ένα ποσό στην άκρη για μικρές ζημιές.", avoid: "Τέλος στη δραστηριότητα που μπορεί να βλάψει άλλους." },
            },
            cyber: {
                lead: "Χρήματα που χάθηκαν διαδικτυακά", amount: "Ποσό που χάθηκε", amountHint: "Για παράδειγμα, το υπόλοιπο ενός λογαριασμού", limit: "Πληρώνει έως",
                ask: ["Καλύπτονται πληρωμές που εγκρίθηκαν μετά από εξαπάτηση;", "Μέσα σε πόσο χρόνο δηλώνεται το περιστατικό;", "Τι πληρώνει πρώτα η τράπεζα;"],
                steps: { reduce: "Διπλός έλεγχος στη σύνδεση και μικρότερα όρια συναλλαγών.", transfer: "Γραπτή προσφορά που αναφέρει τις ηλεκτρονικές απάτες.", retain: "Λίγα χρήματα στον λογαριασμό που χρησιμοποιείτε κάθε μέρα.", avoid: "Κλείσιμο λογαριασμών και καρτών που δεν χρησιμοποιείτε." },
            },
            business: {
                lead: "Τα έξοδα τρέχουν με κλειστή πόρτα", amount: "Σταθερά έξοδα τον μήνα", amountHint: "Ενοίκιο, μισθοί, δόσεις", limit: "Πληρώνει έως",
                ask: ["Καλύπτεται η απώλεια εσόδων ή μόνο οι υλικές ζημιές;", "Για πόσους μήνες πληρώνει;", "Ποια γεγονότα την ενεργοποιούν;"],
                steps: { reduce: "Αντίγραφα αρχείων και δεύτερος προμηθευτής.", transfer: "Γραπτή προσφορά για διακοπή εργασιών, με μήνες και ποσό.", retain: "Αποθεματικό για τους μήνες που δοκιμάσατε.", avoid: "Διακοπή της δραστηριότητας με τον μεγαλύτερο κίνδυνο." },
            },
        },
    },
    en: {
        title: "If something goes wrong, how much would you pay?",
        lead: "Pick an event and type your own amounts. See what it would cost, what your policy pays and what is left to you.",
        privacy: "No account needed. The amounts do not leave your device while you use this page.",
        pick: "What would you like to test?", change: "Another event", amounts: "Your amounts", policy: "What does your policy say?", household: "Money set aside",
        covers: { yes: "It is covered", no: "It is not covered", unsure: "I don't know", none: "I have no policy" },
        fields: {
            income: "Income per year", savings: "Savings", mortgage: "Mortgage", loans: "Other loans",
            share: "Damage to the building", whole: "Total", years: "Years of income", months: "Months",
            ownShare: "Deductible", ownShareHint: "The part you pay: 300 or 2%", perMonth: "Pays per month", waitingDays: "Waiting days",
            savingsHint: "Optional", limitHint: "Leave it empty if you don't know",
        },
        result: {
            title: "You would pay", cost: "Cost", policies: "Paid by the policy", savings: "From your savings", left: "Beyond your savings", between: "{min} to {max}",
            nothing: "With these amounts the policy pays it all, as long as its terms are met.", savingsEnough: "Your savings are enough, but this uses them all.", savingsLeft: "Your savings are enough. At least {amount} would remain.", months: "As much as {months} months of your income.",
            onlyCost: "Say what your policy states to see how much you would pay.",
            coverDecides: "Whether you have this cover changes the result by up to {amount}.",
            limitDecides: "How much the policy pays up to changes the result by up to {amount}.",
            underinsured: "The building is insured for less than it costs to rebuild. The payment may be reduced in proportion (Law 2496/1997, article 17).",
            share: "A percentage deductible may apply to the sum insured or to the loss. Both were worked out.",
            basis: "Worked out only from what you typed. We use no market estimates or probabilities. The final payment depends on the policy terms.",
        },
        needs: { amount: "Type an amount to see the result.", income: "Type your income per year to see the result.", incomeOrDebt: "Type your income or loans to see the result." },
        ask: {
            title: "What to look for in the policy", lead: "Or ask your insurance company or your agent.",
            quoteTitle: "What to ask before taking out insurance", quoteLead: "Get a written answer for every quote you compare.", quoteOpening: "Hello. Before I decide on your quote, please could you answer these questions in writing:",
            copy: "Copy the questions", copied: "Copied", failed: "Not copied. Select the text by hand.",
            opening: "Hello. Please could you answer these questions about my policy in writing:",
        },
        decide: {
            title: "What will you do about this risk?", lead: "There are only a few ways to handle it. Pick one and set a date to look at it again.",
            when: "Look at it again in", week: "1 week", month: "1 month", quarter: "3 months", calendar: "Add to calendar",
            calendarTitle: "PolicyWallet · Review", calendarText: "See whether what you decided in the loss test has moved forward.",
            later: "The reminder does not mention the event or any amounts.",
        },
        choices: {
            reduce: { name: "A smaller loss", lead: "Steps before it happens" }, transfer: { name: "Insurance", lead: "Someone else pays it" },
            retain: { name: "Your own money", lead: "You pay it" }, avoid: { name: "Avoid it", lead: "The cause goes away" },
        },
        compare: { title: "What you have tested", lead: "The one that could cost you most comes first." },
        keep: {
            title: "Carry on with your real documents", lead: "In your account the same test uses what we read in your policies. You also keep one decision for each risk there, with a review date.",
            create: "Keep the amounts in an account", signin: "I have an account",
            note: "With these buttons the amounts stay on your device for up to 7 days and move to your account once you sign in. What you said about the policy is not carried over.",
        },
        how: {
            title: "How this is worked out", items: [
                ["Only your own amounts", "We do not fill in averages. If an amount is missing, we ask for it."],
                ["“I don't know” stays open", "You see both the good case and the bad one, because nobody has checked yet which applies."],
                ["No probabilities", "This page shows what an event would cost, not how likely it is."],
            ],
        },
        events: {
            earthquake: {
                lead: "Damage to your home", amount: "Cost to rebuild", amountHint: "What building it again costs, not its market value", limit: "Sum insured for the building",
                ask: ["Is earthquake listed under the covers or the exclusions?", "What amount is the building insured for?", "What is the earthquake deductible, and which amount is it worked out on?"],
                steps: { reduce: "A check of the building by a civil engineer.", transfer: "A written quote with earthquake, for the full cost to rebuild.", retain: "Money set aside, at least as much as the deductible.", avoid: "A move to another building." },
            },
            flood: {
                lead: "Water from rain or a river", amount: "Cost to rebuild", amountHint: "What building it again costs, not its market value", limit: "Sum insured for the building",
                ask: ["Is flood listed, or only burst pipes?", "Are basements and storage rooms covered?", "What is the deductible for flood?"],
                steps: { reduce: "Clear gutters, and valuables kept out of the basement.", transfer: "A written quote that names flood.", retain: "Money set aside for repairs and belongings.", avoid: "A different use for rooms that flood." },
            },
            fire: {
                lead: "A fire at home or a wildfire", amount: "Cost to rebuild", amountHint: "What building it again costs, not its market value", limit: "Sum insured for the building",
                ask: ["Is wildfire covered too?", "What amount is the building insured for?", "Is rent for another home covered during repairs?"],
                steps: { reduce: "Smoke alarms, an extinguisher and cleared ground around the house.", transfer: "A written quote for the full cost to rebuild.", retain: "Money set aside for the first weeks.", avoid: "Removal of materials that catch fire easily." },
            },
            car: {
                lead: "An accident that was your fault", amount: "Value of the vehicle", amountHint: "What the same one would cost today", limit: "Pays up to",
                ask: ["Is there own damage cover, or only third-party liability?", "How is the vehicle's value set after a total loss?", "What is the deductible for each claim?"],
                steps: { reduce: "Regular checks of brakes and tyres.", transfer: "A written quote with own damage, next to today's policy.", retain: "Money set aside for a replacement.", avoid: "Fewer trips, or life without your own vehicle." },
            },
            death: {
                lead: "The income stops, the loans remain", limit: "Amount it pays",
                ask: ["Who is named as beneficiary?", "Does it pay for illness, or only for an accident?", "Does the loan insurance pay the whole balance or part of it?"],
                steps: { reduce: "A smaller balance on the loans.", transfer: "A written quote for the amount left uncovered.", retain: "Savings that are enough for those who depend on you." },
            },
            workStop: {
                lead: "Months without income", limit: "Pays per month",
                ask: ["Does it pay for illness, or only for an accident?", "After how many days does it start, and for how many months?", "Is it reduced by benefits from social security or an employer?"],
                steps: { reduce: "Lower fixed costs each month.", transfer: "A written quote for a monthly income in illness and accident.", retain: "Savings for the months you tested." },
            },
            hospital: {
                lead: "A private hospital bill", amount: "Hospital bill", amountHint: "An amount from a quote or an old bill", limit: "Pays up to",
                ask: ["What is the most it pays in a year?", "How much does the insured person pay for each stay?", "Which hospitals are included and what is excluded?"],
                steps: { reduce: "The preventive check-ups you are entitled to.", transfer: "A written quote with the limit, the deductible and the hospitals.", retain: "Money set aside for the deductible or for a stay." },
            },
            liability: {
                lead: "Someone claims compensation from you", amount: "Amount claimed", amountHint: "For example, a leak into the flat below", limit: "Pays up to",
                ask: ["Does the home policy include personal liability?", "Which family members and pets are included?", "Are lawyer's fees paid too?"],
                steps: { reduce: "Upkeep of pipes, balconies and awnings.", transfer: "A written quote for liability, alone or with the home.", retain: "Money set aside for small claims.", avoid: "An end to the activity that could harm others." },
            },
            cyber: {
                lead: "Money lost online", amount: "Amount lost", amountHint: "For example, the balance of an account", limit: "Pays up to",
                ask: ["Are payments approved after being tricked covered?", "How soon must the incident be reported?", "What does the bank pay first?"],
                steps: { reduce: "Two-step sign-in and lower transaction limits.", transfer: "A written quote that names online fraud.", retain: "Little money in the account you use every day.", avoid: "Unused accounts and cards closed." },
            },
            business: {
                lead: "Costs continue behind a closed door", amount: "Fixed costs per month", amountHint: "Rent, wages, instalments", limit: "Pays up to",
                ask: ["Is lost income covered, or only material damage?", "For how many months does it pay?", "Which events trigger it?"],
                steps: { reduce: "Backups of files and a second supplier.", transfer: "A written quote for business interruption, with months and amount.", retain: "A reserve for the months you tested.", avoid: "An end to the activity with the highest risk." },
            },
        },
    },
}
