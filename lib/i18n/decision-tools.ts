import type { ClaimChoice, ClaimEvent, CoverReading, RenewalChoice } from "@/lib/decisions/records"

type Named = { name: string; lead: string }
type Copy = {
    entry: { title: string; lead: string; year: string; yearLead: string; claim: string; claimLead: string }
    form: Record<"save" | "saving" | "saved" | "failed" | "due" | "dueHelp" | "note" | "optional" | "between" | "unknown", string>
    renewal: Record<
        | "title" | "lead" | "back" | "endsIn" | "endsToday" | "ended" | "compare" | "compareLead" | "today" | "todayLead" | "offer" | "fromNotice" | "add" | "remove" | "name" | "namePlaceholder" | "premium" | "excess" | "excessHelp" | "limit" | "cover"
        | "quiet" | "quietLead" | "oneLoss" | "oneLossLead" | "lowest" | "same" | "dearer" | "cheaper" | "higherExcess" | "lowerExcess" | "limitLess" | "limitMore" | "coverLess" | "coverUnknown" | "needExcess" | "needPremium"
        | "stakes" | "stakesLead" | "stakesNone" | "decide" | "decideLead" | "clear" | "stopCar" | "stopOther" | "switchNote" | "open" | "taskTitle" | "taskOpen" | "ask" | "askLead" | "history" | "basis" | "cta" | "ctaLead" | "todo", string>
        & { choices: Record<RenewalChoice, Named>; covers: Record<CoverReading, string>; questions: string[] }
    claim: Record<
        | "title" | "lead" | "back" | "inputs" | "policy" | "what" | "damage" | "damageHelp" | "excess" | "excessFrom" | "excessUnknown" | "excessPercent" | "rise" | "riseHelp" | "years" | "yearOne" | "yearMany" | "result" | "pays" | "keeps" | "riseTotal" | "evenRise" | "limit" | "coinsurance" | "contents"
        | "always" | "alwaysThird" | "alwaysTime" | "alwaysNoTime" | "alwaysLater" | "decide" | "date" | "saved" | "savedLead" | "done" | "reopen" | "remove" | "finished" | "noPolicies" | "noPoliciesLead" | "addPolicy" | "basis" | "taskTitle" | "taskOpen" | "steps" | "cta" | "ctaLead" | "fill" | "overdue" | "dueOn", string>
        & { events: Record<ClaimEvent, string>; choices: Record<ClaimChoice, Named>
            verdicts: Record<"notCovered" | "belowExcess" | "claimAhead" | "selfAhead" | "depends" | "excessUnknown" | "riseUnknown", Named>; states: Record<"yes" | "no" | "unstated", string> }
    year: Record<
        | "title" | "lead" | "back" | "total" | "totalLead" | "perMonth" | "perMonthLead" | "heaviest" | "months" | "renewals" | "renewalsLead" | "decide" | "change" | "undecided" | "estimate" | "noPrice" | "unpriced" | "otherCurrency" | "undated" | "undatedLead" | "empty" | "emptyLead" | "add" | "basis" | "nothingDue", string>
    pays: Record<"title" | "lead" | "upTo" | "noLimit" | "excess" | "percentOfLoss" | "percentOfSum" | "percent" | "perMonth" | "noAmount" | "test" | "claim", string> & { states: Record<"yes" | "no" | "unstated", string> }
}

/** Renewal decision, claim check and insurance year. Facts and arithmetic; the choice is the reader's. */
export const decisionCopy: Record<"el" | "en", Copy> = {
    el: {
        entry: {
            title: "Αποφάσεις με αριθμούς", lead: "Οι υπολογισμοί γίνονται με τα ποσά των ασφαλιστηρίων σας και όσα συμπληρώνετε εσείς.",
            year: "Η ασφαλιστική χρονιά", yearLead: "Τι λήγει κάθε μήνα, πόσο κοστίζει και τι περιμένει απόφαση.",
            claim: "Αξίζει να δηλωθεί η ζημιά;", claimLead: "Τι θα πλήρωνε το ασφαλιστήριο και τι θα κόστιζε μια ακριβότερη ανανέωση.",
        },
        form: {
            save: "Αποθήκευση απόφασης", saving: "Αποθήκευση…", saved: "Αποθηκεύτηκε", failed: "Δεν αποθηκεύτηκε. Δοκιμάστε ξανά.",
            due: "Υπενθύμιση στις", dueHelp: "Θα εμφανιστεί στις ενέργειές σας.", note: "Σημείωση", optional: "προαιρετικό", between: "{min} έως {max}", unknown: "Δεν υπολογίζεται",
        },
        renewal: {
            title: "Απόφαση για την ανανέωση", lead: "Συγκρίνετε όσα πληρώνετε με όσα σας προσφέρουν και σημειώστε τι αποφασίσατε.", back: "Πίσω στο ασφαλιστήριο",
            endsIn: "Λήγει στις {date}, σε {days} ημέρες", endsToday: "Λήγει σήμερα, {date}", ended: "Έληξε στις {date}",
            compare: "Σύγκριση προσφορών", compareLead: "Η χαμηλότερη τιμή δεν είναι πάντα η φθηνότερη επιλογή. Δείτε και τη χρονιά με μία ζημιά.",
            today: "Σήμερα", todayLead: "Από το ασφαλιστήριο. Διορθώστε ό,τι έχει αλλάξει.", offer: "Προσφορά {n}", fromNotice: "Συμπληρώθηκε από το ειδοποιητήριο ανανέωσης που ανεβάσατε.",
            add: "Προσθήκη προσφοράς", remove: "Αφαίρεση", name: "Εταιρεία", namePlaceholder: "π.χ. όνομα εταιρείας", premium: "Ασφάλιστρο", excess: "Απαλλαγή", excessHelp: "Το μέρος της ζημιάς που πληρώνετε εσείς.",
            limit: "Κεφάλαιο ή όριο", cover: "Καλύψεις σε σχέση με σήμερα",
            quiet: "Περίοδος χωρίς ζημιά", quietLead: "Μόνο το ασφάλιστρο", oneLoss: "Περίοδος με μία ζημιά", oneLossLead: "Ασφάλιστρο και μία απαλλαγή", lowest: "Χαμηλότερο",
            same: "Ίδιο ασφάλιστρο με σήμερα.", dearer: "{amount} ακριβότερα από σήμερα.", cheaper: "{amount} φθηνότερα από σήμερα.",
            higherExcess: "Κερδίζετε {saves} σε κάθε ανανέωση και πληρώνετε {risks} περισσότερα σε κάθε ζημιά. Τα δύο εξισώνονται με μία ζημιά κάθε {terms} περιόδους ασφάλισης.",
            lowerExcess: "Πληρώνετε {saves} περισσότερα σε κάθε ανανέωση και {risks} λιγότερα σε κάθε ζημιά. Τα δύο εξισώνονται με μία ζημιά κάθε {terms} περιόδους ασφάλισης.",
            limitLess: "Το κεφάλαιο ή όριο είναι {amount} χαμηλότερο.", limitMore: "Το κεφάλαιο ή όριο είναι {amount} υψηλότερο.",
            coverLess: "Έχετε σημειώσει λιγότερες καλύψεις: η διαφορά τιμής δεν αφορά το ίδιο προϊόν.", coverUnknown: "Δεν έχει ελεγχθεί αν οι καλύψεις είναι ίδιες.",
            needExcess: "Χρειάζεται η απαλλαγή", needPremium: "Χρειάζεται το ασφάλιστρο",
            stakes: "Τι σταματά με τη λήξη", stakesLead: "Όσα αναφέρει το ασφαλιστήριο ότι καλύπτει σήμερα. Χωρίς νέο ασφαλιστήριο, δεν πληρώνονται για γεγονότα μετά τη λήξη.", stakesNone: "Δεν έχουν διαβαστεί καλύψεις με ποσά σε αυτό το ασφαλιστήριο. Δείτε τους όρους στο έγγραφο.",
            decide: "Τι αποφασίσατε;", decideLead: "Η απόφαση είναι δική σας σημείωση. Δεν στέλνεται στην ασφαλιστική ούτε στον σύμβουλό σας.", clear: "Καθαρισμός απόφασης",
            stopCar: "Η αστική ευθύνη είναι υποχρεωτική για κάθε όχημα που κυκλοφορεί.", stopOther: "Μετά τη λήξη δεν υπάρχει κάλυψη από αυτό το ασφαλιστήριο.",
            switchNote: "Κρατήστε το τωρινό ασφαλιστήριο ώσπου να έχετε στα χέρια σας το νέο, με ημερομηνία έναρξης.",
            open: "Χωρίς απόφαση", taskTitle: "Επιστροφή στην απόφαση ανανέωσης", taskOpen: "Άνοιγμα σύγκρισης",
            ask: "Ερωτήσεις πριν υπογράψετε", askLead: "Για την ασφαλιστική ή τον σύμβουλό σας.", history: "Ιστορικό τιμών και αλλαγές όρων",
            basis: "Υπολογισμός με τα ποσά που βλέπετε εδώ. Η «μία ζημιά» εννοεί ζημιά ίση ή μεγαλύτερη από την απαλλαγή. Δεν υπολογίζεται αύξηση τιμής μετά από αποζημίωση.",
            cta: "Σύγκριση και απόφαση ανανέωσης", ctaLead: "Βάλτε δίπλα δίπλα έως τρεις προσφορές.", todo: "Απόφαση για την ανανέωση",
            choices: {
                keep: { name: "Ανανεώνω όπως είναι", lead: "Ίδια εταιρεία, ίδιοι όροι" },
                negotiate: { name: "Ζητώ καλύτερους όρους", lead: "Περιμένω απάντηση. Η ανανέωση μένει ανοιχτή." },
                switch: { name: "Αλλάζω εταιρεία", lead: "Με μία από τις προσφορές" },
                stop: { name: "Δεν ανανεώνω", lead: "Η κάλυψη σταματά στη λήξη" },
            },
            covers: { unknown: "Δεν έχει ελεγχθεί", same: "Ίδιες", less: "Λιγότερες", more: "Περισσότερες" },
            questions: [
                "Ποιες καλύψεις, εξαιρέσεις και όρια αλλάζουν σε σχέση με σήμερα;",
                "Η απαλλαγή ισχύει ανά ζημιά ή ανά έτος;",
                "Πόσο αλλάζει το ασφάλιστρο μετά από μία αποζημίωση;",
                "Υπάρχει περίοδος αναμονής στο νέο ασφαλιστήριο;",
            ],
        },
        claim: {
            title: "Αξίζει να δηλωθεί η ζημιά;", lead: "Συγκρίνετε όσα θα πλήρωνε το ασφαλιστήριο με όσα μπορεί να κοστίσει μια ακριβότερη ανανέωση.", back: "Έγινε κάτι;",
            inputs: "Η ζημιά με αριθμούς", yearOne: "1 χρόνο", yearMany: "{count} χρόνια", policy: "Ασφαλιστήριο", what: "Τι συνέβη", damage: "Κόστος ζημιάς", damageHelp: "Από προσφορά συνεργείου, τεχνικού ή από λογαριασμό.",
            excess: "Απαλλαγή", excessFrom: "Από το ασφαλιστήριο.", excessUnknown: "Δεν διαβάστηκε στο ασφαλιστήριο. Συμπληρώστε την από τους όρους.", excessPercent: "Το ασφαλιστήριο αναφέρει {percent}, με ελάχιστο ή βάση που αλλάζει το ποσό. Υπολογίστε την από τους όρους.",
            rise: "Αύξηση ασφαλίστρου τον χρόνο", riseHelp: "Ρωτήστε την ασφαλιστική ή τον σύμβουλό σας. Αν δεν το ξέρετε, αφήστε το κενό.", years: "Για πόσα χρόνια",
            result: "Τι δείχνουν οι αριθμοί", pays: "Θα πλήρωνε το ασφαλιστήριο", keeps: "Θα πληρώνατε εσείς", riseTotal: "Ακριβότερες ανανεώσεις", evenRise: "Η δήλωση συμφέρει όσο η αύξηση μένει κάτω από {amount} τον χρόνο, για {years}.",
            limit: "Η ζημιά ξεπερνά το όριο του ασφαλιστηρίου.", coinsurance: "Αφαιρέθηκε και η συμμετοχή σας, {percent}.", contents: "Το ασφαλιστήριο αφορά μόνο το περιεχόμενο, όχι το κτίριο.",
            always: "Πριν αποφασίσετε", alwaysThird: "Αν υπάρχει τραυματισμός ή ζημιά σε άλλον, ενημερώστε την ασφαλιστική ανεξάρτητα από το ποσό.", alwaysTime: "Προθεσμία που αναφέρει το ασφαλιστήριο: {deadline}",
            alwaysNoTime: "Δεν διαβάστηκε προθεσμία δήλωσης σε αυτό το ασφαλιστήριο. Συνήθως υπάρχει: δείτε τους όρους.", alwaysLater: "Αν πληρώσετε εσείς και η ζημιά αποδειχθεί μεγαλύτερη, μια καθυστερημένη δήλωση μπορεί να μην γίνει δεκτή.",
            decide: "Τι αποφασίσατε;", date: "Ημερομηνία ζημιάς", saved: "Αποθηκευμένες ζημιές", savedLead: "Οι σημειώσεις σας για όσα συνέβησαν. Δεν έχουν σταλεί στην ασφαλιστική.",
            done: "Ολοκληρώθηκε", reopen: "Άνοιγμα ξανά", remove: "Διαγραφή", finished: "Κλειστή", noPolicies: "Δεν υπάρχει ασφαλιστήριο σε ισχύ", noPoliciesLead: "Ο υπολογισμός ξεκινά από όσα αναφέρει ένα ασφαλιστήριό σας.", addPolicy: "Προσθήκη ασφαλιστηρίου",
            basis: "Υπολογισμός με τα ποσά που δίνετε και όσα αναγράφει το ασφαλιστήριο. Αν καλύπτεται η ζημιά, το κρίνει η ασφαλιστική. Όπου η κάλυψη δεν αναφέρεται, το ποσό ξεκινά από το μηδέν.",
            taskTitle: "Επιστροφή στη ζημιά που σημειώσατε", taskOpen: "Άνοιγμα", steps: "Τηλέφωνα και πρώτα βήματα", cta: "Αξίζει να δηλωθεί η ζημιά;", ctaLead: "Υπολογίστε το πριν αποφασίσετε.", fill: "Συμπληρώστε το κόστος της ζημιάς για να δείτε το αποτέλεσμα.", overdue: "Πέρασε η ημερομηνία", dueOn: "Υπενθύμιση {date}",
            events: { car: "Ζημιά στο όχημά μου", fire: "Πυρκαγιά", flood: "Πλημμύρα", earthquake: "Σεισμός", hospital: "Νοσηλεία", liability: "Ζημιά σε τρίτο", cyber: "Ηλεκτρονική απάτη", other: "Κάτι άλλο" },
            choices: {
                claim: { name: "Θα δηλωθεί", lead: "Ειδοποιώ την ασφαλιστική" },
                self: { name: "Πληρώνω εγώ", lead: "Χωρίς δήλωση για αποζημίωση" },
                ask: { name: "Ρωτώ πρώτα", lead: "Περιμένω απάντηση για την αύξηση ή την κάλυψη" },
            },
            verdicts: {
                notCovered: { name: "Το ασφαλιστήριο αναφέρει ότι δεν καλύπτεται", lead: "Με αυτή την ανάγνωση δεν προκύπτει ποσό αποζημίωσης. Επιβεβαιώστε το με την ασφαλιστική." },
                belowExcess: { name: "Η ζημιά δεν ξεπερνά την απαλλαγή", lead: "Το ποσό βαραίνει ολόκληρο εσάς, με δήλωση ή χωρίς." },
                claimAhead: { name: "Η δήλωση κοστίζει λιγότερο κατά {amount}", lead: "Ακόμη και με την αύξηση που συμπληρώσατε." },
                selfAhead: { name: "Η πληρωμή από εσάς κοστίζει λιγότερο κατά {amount}", lead: "Η αύξηση που συμπληρώσατε ξεπερνά την αποζημίωση." },
                depends: { name: "Εξαρτάται από το αν ισχύει η κάλυψη", lead: "Το ασφαλιστήριο δεν δίνει καθαρή απάντηση. Ρωτήστε πρώτα την ασφαλιστική." },
                excessUnknown: { name: "Λείπει η απαλλαγή", lead: "Συμπληρώστε την από τους όρους. Μέχρι τότε το ποσό ξεκινά από το μηδέν." },
                riseUnknown: { name: "Λείπει η αύξηση του ασφαλίστρου", lead: "Μέχρι να τη μάθετε, δείτε πόση αύξηση αντέχει η δήλωση." },
            },
            states: { yes: "Αναφέρεται ως καλυμμένο", no: "Αναφέρεται ως μη καλυμμένο", unstated: "Δεν αναφέρεται καθαρά" },
        },
        year: {
            title: "Η ασφαλιστική χρονιά", lead: "Οι επόμενοι 12 μήνες: τι λήγει, πόσο κοστίζει αν μείνει ίδιο και τι περιμένει απόφαση.", back: "Τα ασφαλιστήριά μου",
            total: "Σύνολο 12 μηνών", totalLead: "Αν όλα ανανεωθούν στην ίδια τιμή", perMonth: "Ανά μήνα", perMonthLead: "Το σύνολο μοιρασμένο σε 12 μήνες", heaviest: "Ακριβότερος μήνας",
            months: "Μήνα με τον μήνα", renewals: "Ανανεώσεις", renewalsLead: "Με τη σειρά που λήγουν.", decide: "Απόφαση", change: "Αλλαγή", undecided: "Χωρίς απόφαση",
            estimate: "Επανάληψη της ίδιας διάρκειας", noPrice: "Χωρίς τιμή", unpriced: "Ανανεώσεις χωρίς καταγεγραμμένη τιμή, που δεν μετρούν στο σύνολο: {count}.", otherCurrency: "Ανανεώσεις σε άλλο νόμισμα, που δεν μετρούν στο σύνολο: {count}.",
            undated: "Χωρίς ημερομηνία λήξης", undatedLead: "Δεν μπορούν να μπουν στο ημερολόγιο μέχρι να συμπληρωθεί η λήξη τους.", empty: "Δεν υπάρχει ασφαλιστήριο σε ισχύ", emptyLead: "Μόλις προσθέσετε ένα, εδώ θα δείτε πότε λήγει και τι κοστίζει.", add: "Προσθήκη ασφαλιστηρίου",
            basis: "Τα ποσά είναι τα τελευταία που αναγράφουν τα ασφαλιστήρια. Οι δόσεις δεν εμφανίζονται ξεχωριστά και η νέα τιμή μπορεί να διαφέρει.", nothingDue: "Καμία λήξη",
        },
        pays: {
            title: "Τι πληρώνει όταν συμβεί κάτι", lead: "Όσα αναφέρει το ασφαλιστήριο για τα μεγάλα γεγονότα.", upTo: "έως {amount}", noLimit: "χωρίς ανώτατο όριο", excess: "απαλλαγή {amount}", percentOfLoss: "{percent} της ζημιάς", percentOfSum: "{percent} του κεφαλαίου", percent: "{percent}",
            perMonth: "{amount} τον μήνα", noAmount: "χωρίς ποσό στο ασφαλιστήριο", test: "Δοκιμή ζημιάς", claim: "Αξίζει να δηλωθεί η ζημιά;",
            states: { yes: "Καλύπτεται", no: "Δεν καλύπτεται", unstated: "Δεν αναφέρεται καθαρά" },
        },
    },
    en: {
        entry: {
            title: "Decisions with numbers", lead: "Worked out from your policies and the amounts you enter.",
            year: "Your insurance year", yearLead: "What ends each month, what it costs and what needs a decision.",
            claim: "Is the damage worth claiming?", claimLead: "What the policy would pay and what dearer renewals could cost.",
        },
        form: {
            save: "Save decision", saving: "Saving…", saved: "Saved", failed: "Not saved. Please try again.",
            due: "Remind me on", dueHelp: "It will appear in your actions.", note: "Note", optional: "optional", between: "{min} to {max}", unknown: "Cannot be worked out",
        },
        renewal: {
            title: "Renewal decision", lead: "Compare what you pay with what you are offered, and note what you decided.", back: "Back to the policy",
            endsIn: "Ends on {date}, in {days} days", endsToday: "Ends today, {date}", ended: "Ended on {date}",
            compare: "Compare offers", compareLead: "The lowest price is not always the cheapest choice. Look at a term with one loss too.",
            today: "Today", todayLead: "From the policy. Correct anything that has changed.", offer: "Offer {n}", fromNotice: "Filled in from the renewal notice you uploaded.",
            add: "Add an offer", remove: "Remove", name: "Insurer", namePlaceholder: "e.g. insurer name", premium: "Premium", excess: "Excess", excessHelp: "The part of a loss you pay yourself.",
            limit: "Sum insured or limit", cover: "Cover compared with today",
            quiet: "Term with no loss", quietLead: "The premium only", oneLoss: "Term with one loss", oneLossLead: "Premium plus one excess", lowest: "Lowest",
            same: "Same premium as today.", dearer: "{amount} more than today.", cheaper: "{amount} less than today.",
            higherExcess: "You save {saves} at each renewal and pay {risks} more at each loss. The two even out at one loss every {terms} policy terms.",
            lowerExcess: "You pay {saves} more at each renewal and {risks} less at each loss. The two even out at one loss every {terms} policy terms.",
            limitLess: "The sum insured or limit is {amount} lower.", limitMore: "The sum insured or limit is {amount} higher.",
            coverLess: "You marked less cover: the price difference is not for the same product.", coverUnknown: "Nobody has checked yet whether the cover is the same.",
            needExcess: "Needs the excess", needPremium: "Needs the premium",
            stakes: "What stops at the end date", stakesLead: "What the policy states it covers today. Without a new policy, events after the end date are not paid.", stakesNone: "No cover with amounts was read in this policy. See the terms in the document.",
            decide: "What did you decide?", decideLead: "The decision is your own note. It is not sent to the insurer or your advisor.", clear: "Clear decision",
            stopCar: "Third-party liability is compulsory for every vehicle on the road.", stopOther: "After the end date this policy gives no cover.",
            switchNote: "Keep the current policy until you hold the new one, with its start date.",
            open: "No decision", taskTitle: "Return to your renewal decision", taskOpen: "Open comparison",
            ask: "Questions before you sign", askLead: "For the insurer or your advisor.", history: "Price history and changed terms",
            basis: "Worked out from the amounts shown here. “One loss” means a loss equal to or larger than the excess. A price rise after a claim is not included.",
            cta: "Compare and decide on renewal", ctaLead: "Put up to three offers side by side.", todo: "Renewal decision",
            choices: {
                keep: { name: "Renew as it is", lead: "Same insurer, same terms" },
                negotiate: { name: "Ask for better terms", lead: "Waiting for an answer. The renewal stays open." },
                switch: { name: "Change insurer", lead: "With one of the offers" },
                stop: { name: "Do not renew", lead: "Cover stops at the end date" },
            },
            covers: { unknown: "Not checked", same: "The same", less: "Less", more: "More" },
            questions: [
                "Which covers, exclusions and limits change from today?",
                "Does the excess apply per loss or per year?",
                "How much does the premium change after a claim?",
                "Does the new policy have a waiting period?",
            ],
        },
        claim: {
            title: "Is the damage worth claiming?", lead: "Compare what the policy would pay with what dearer renewals could cost.", back: "Has something happened?",
            inputs: "The damage in figures", yearOne: "1 year", yearMany: "{count} years", policy: "Policy", what: "What happened", damage: "Cost of the damage", damageHelp: "From a garage or repair quote, or a bill.",
            excess: "Excess", excessFrom: "From the policy.", excessUnknown: "Not read in the policy. Fill it in from the terms.", excessPercent: "The policy states {percent}, with a minimum or a basis that changes the amount. Work it out from the terms.",
            rise: "Premium rise per year", riseHelp: "Ask the insurer or your advisor. Leave it empty if you do not know.", years: "For how many years",
            result: "What the numbers show", pays: "The policy would pay", keeps: "You would pay", riseTotal: "Dearer renewals", evenRise: "Claiming pays off while the rise stays below {amount} a year, over {years}.",
            limit: "The damage is above the policy's limit.", coinsurance: "Your co-payment of {percent} is taken off too.", contents: "The policy covers contents only, not the building.",
            always: "Before you decide", alwaysThird: "If anyone was hurt or someone else's property was damaged, tell the insurer whatever the amount.", alwaysTime: "Time limit stated in the policy: {deadline}",
            alwaysNoTime: "No reporting time limit was read in this policy. There usually is one: see the terms.", alwaysLater: "If you pay yourself and the damage turns out larger, a late claim may not be accepted.",
            decide: "What did you decide?", date: "Date of the damage", saved: "Saved damages", savedLead: "Your own notes of what happened. They have not been sent to the insurer.",
            done: "Mark as finished", reopen: "Reopen", remove: "Delete", finished: "Closed", noPolicies: "No policy in force", noPoliciesLead: "The check starts from what one of your policies states.", addPolicy: "Add a policy",
            basis: "Worked out from the amounts you enter and what the policy states. The insurer decides whether the damage is covered. Where cover is not stated, the amount starts from zero.",
            taskTitle: "Return to the damage you noted", taskOpen: "Open", steps: "Phone numbers and first steps", cta: "Is the damage worth claiming?", ctaLead: "Work it out before you decide.", fill: "Enter the cost of the damage to see the result.", overdue: "Date passed", dueOn: "Reminder {date}",
            events: { car: "Damage to my vehicle", fire: "Fire", flood: "Flood", earthquake: "Earthquake", hospital: "Hospital stay", liability: "Damage to someone else", cyber: "Online fraud", other: "Something else" },
            choices: {
                claim: { name: "Claim it", lead: "I tell the insurer" },
                self: { name: "Pay it myself", lead: "No claim for payment" },
                ask: { name: "Ask first", lead: "Waiting to hear about the rise or the cover" },
            },
            verdicts: {
                notCovered: { name: "The policy states this is not covered", lead: "On this reading no payment follows. Confirm it with the insurer." },
                belowExcess: { name: "The damage does not exceed the excess", lead: "The whole amount is yours, with or without a claim." },
                claimAhead: { name: "Claiming costs {amount} less", lead: "Even with the rise you entered." },
                selfAhead: { name: "Paying yourself costs {amount} less", lead: "The rise you entered is larger than the payment." },
                depends: { name: "It depends on whether the cover applies", lead: "The policy gives no clear answer. Ask the insurer first." },
                excessUnknown: { name: "The excess is missing", lead: "Fill it in from the terms. Until then the amount starts at zero." },
                riseUnknown: { name: "The premium rise is missing", lead: "Until you know it, see how large a rise claiming can bear." },
            },
            states: { yes: "Stated as covered", no: "Stated as not covered", unstated: "Not clearly stated" },
        },
        year: {
            title: "Your insurance year", lead: "The next 12 months: what ends, what it costs if nothing changes, and what needs a decision.", back: "My policies",
            total: "12-month total", totalLead: "If everything renews at the same price", perMonth: "Per month", perMonthLead: "The total spread over 12 months", heaviest: "Most expensive month",
            months: "Month by month", renewals: "Renewals", renewalsLead: "In the order they end.", decide: "Decide", change: "Change", undecided: "No decision",
            estimate: "The same term repeated", noPrice: "No price", unpriced: "Renewals without a recorded price, not in the total: {count}.", otherCurrency: "Renewals in another currency, not in the total: {count}.",
            undated: "No end date", undatedLead: "They cannot be placed in the calendar until their end date is filled in.", empty: "No policy in force", emptyLead: "Once you add one, you will see here when it ends and what it costs.", add: "Add a policy",
            basis: "Amounts are the last ones the policies state. Instalments are not shown separately, and the new price may differ.", nothingDue: "Nothing ends",
        },
        pays: {
            title: "What it pays when something happens", lead: "What the policy states about the big events.", upTo: "up to {amount}", noLimit: "no upper limit", excess: "excess {amount}", percentOfLoss: "{percent} of the loss", percentOfSum: "{percent} of the sum insured", percent: "{percent}",
            perMonth: "{amount} a month", noAmount: "no amount in the policy", test: "Loss test", claim: "Is the damage worth claiming?",
            states: { yes: "Covered", no: "Not covered", unstated: "Not clearly stated" },
        },
    },
}
