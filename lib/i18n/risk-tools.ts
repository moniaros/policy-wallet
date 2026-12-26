import type { LossEvent } from "@/lib/risk/policy-facts"
import type { LossNote, LossResult } from "@/lib/risk/loss-test"
import type { Responsible, Treatment } from "@/lib/risk/decisions"

type Copy = {
    entry: { title: string; lead: string; loss: string; lossLead: string; plan: string; planLead: string }
    task: { title: string; open: string }
    client: { title: string; back: string; plan: string; loss: string; report: string; views: string; open: string; notShared: string }
    loss: Record<
        | "title" | "lead" | "back" | "figures" | "figuresLead" | "figuresUnknown" | "income" | "savings" | "mortgage" | "loans" | "save" | "saving" | "saved" | "saveFailed" | "unsaved"
        | "events" | "cost" | "policies" | "policiesUpTo" | "yours" | "left" | "between" | "none" | "nothingLeft" | "leftMonths"
        | "building" | "car" | "bill" | "claim" | "stolen" | "monthlyCosts" | "share" | "whole" | "years" | "months" | "which"
        | "fromPolicy" | "perMonth" | "howFigured" | "noPolicy" | "openPolicy" | "savingsUnknown" | "lapsed" | "basis" | "toPlan" | "fill" | "less" | "notOwned" | "state", string>
        & { events_: Record<LossEvent, { name: string; lead: string }>; needs: Record<LossResult["needs"][number], string>; parts: Record<LossResult["parts"][number]["key"], string>
            states: Record<"yes" | "no" | "unstated", string>; notes: Record<LossNote, string> }
    plan: Record<
        | "title" | "lead" | "back" | "open" | "openLead" | "decided" | "decidedLead" | "check" | "checkLead" | "covered" | "coveredLead" | "decide" | "edit" | "clear" | "save" | "saving" | "cancel" | "saved" | "failed"
        | "choice" | "who" | "due" | "dueHelp" | "note" | "noteHelp" | "done" | "markDone" | "reopen" | "changed" | "overdue" | "dueOn" | "missing" | "answer" | "coveredBy" | "progress" | "nothing" | "all" | "notApplicable"
        | "report" | "loss" | "optionsFor" | "basis" | "cost" | "finished", string>
        & { choices: Record<Treatment, { name: string; lead: string }>; people: Record<Responsible, string>; peopleOwn: Record<Responsible, string>;
            status: Record<"protection_gap" | "opportunity" | "applicable" | "needs_review" | "already_covered" | "not_applicable", string> }
    report: Record<"title" | "print" | "for" | "date" | "by" | "facts" | "unknown" | "tests" | "testsEmpty" | "event" | "cost" | "paid" | "savings" | "left" | "risks" | "decision" | "noDecision" | "who" | "due" | "done" | "assumptions" | "footer" | "back" | "check" | "policies" | "noPolicies", string>
    exposure: Record<
        | "title" | "lead" | "peril" | "area" | "allAreas" | "noArea" | "postcode" | "postcodeHelp" | "buildings" | "clients" | "sum" | "noSum" | "stated" | "notCovered" | "unstated" | "list" | "listLead" | "byArea" | "byInsurer"
        | "insurerLead" | "task" | "taskTitle" | "taskOpen" | "taskSaved" | "taskFailed" | "export" | "empty" | "emptyLead" | "emptyFilter" | "clear" | "open" | "business" | "basis" | "truncated" | "col" | "client" | "building" | "insurer" | "state" | "shareOf" | "show" | "all", string>
        & { perils: Record<"earthquake" | "flood" | "fire", string>; states: Record<"yes" | "no" | "unstated", string> }
}

/** The loss test, the risk plan, the area view and the printed report. */
export const riskToolsCopy: Record<"el" | "en", Copy> = {
    el: {
        entry: {
            title: "Δοκιμή και σχέδιο",
            lead: "Δείτε τι θα σας κόστιζε ένα δύσκολο γεγονός και σημειώστε τι θα κάνετε για κάθε κίνδυνο.",
            loss: "Δοκιμή ζημιάς", lossLead: "Σεισμός, απώλεια εισοδήματος, νοσηλεία: τι πληρώνουν τα ασφαλιστήρια και τι μένει σε εσάς.",
            plan: "Σχέδιο κινδύνων", planLead: "Μία απόφαση για κάθε κίνδυνο, με υπεύθυνο και ημερομηνία επανελέγχου.",
        },
        task: { title: "Επανέλεγχος σχεδίου κινδύνων", open: "Άνοιγμα σχεδίου" },
        client: {
            title: "Κίνδυνοι", back: "Καρτέλα πελάτη", plan: "Σχέδιο", loss: "Δοκιμή ζημιάς", report: "Αναφορά για εκτύπωση", views: "Προβολή", open: "Κίνδυνοι",
            notShared: "Ο πελάτης δεν έχει μοιραστεί το προφίλ του. Υπολογίζονται μόνο τα ασφαλιστήρια που βλέπετε και τα ποσά που συμπληρώνετε εσείς.",
        },
        loss: {
            title: "Δοκιμή ζημιάς",
            lead: "Τι θα κόστιζε ένα γεγονός, τι αναφέρουν τα ασφαλιστήρια ότι πληρώνουν και τι μένει να καλυφθεί.",
            back: "Καλύψεις & κενά",
            figures: "Ποσά του νοικοκυριού", figuresLead: "Ξεκινούν από το προφίλ. Μπορείτε να τα αλλάξετε εδώ χωρίς να αλλάξει το προφίλ.",
            figuresUnknown: "Δεν έχει συμπληρωθεί", income: "Ετήσιο εισόδημα", savings: "Αποταμιεύσεις", mortgage: "Στεγαστικό δάνειο", loans: "Άλλα δάνεια",
            save: "Αποθήκευση ποσών", saving: "Αποθήκευση…", saved: "Τα ποσά αποθηκεύτηκαν", saveFailed: "Τα ποσά δεν αποθηκεύτηκαν. Δοκιμάστε ξανά.", unsaved: "Υπάρχουν αλλαγές που δεν έχουν αποθηκευτεί.",
            events: "Γεγονότα", cost: "Κόστος", policies: "Ασφαλιστήρια", policiesUpTo: "Ασφαλιστήρια, αν ισχύει η κάλυψη", yours: "Αποταμιεύσεις", left: "Μένει ακάλυπτο",
            between: "{min} έως {max}", none: "0 €", nothingLeft: "Με αυτά τα ποσά δεν μένει υπόλοιπο.", leftMonths: "Ίσο με εισόδημα {months} μηνών.",
            building: "Κόστος ανακατασκευής", car: "Αξία του οχήματος", bill: "Λογαριασμός νοσηλείας", claim: "Απαίτηση τρίτου", stolen: "Ποσό που χάθηκε", monthlyCosts: "Σταθερά έξοδα τον μήνα",
            share: "Ζημιά στο κτίριο", whole: "Ολική", years: "Χρόνια εισοδήματος", months: "Μήνες", which: "Ασφαλιστήριο",
            fromPolicy: "Από το ασφαλιστήριο", perMonth: "τον μήνα", howFigured: "Πώς υπολογίστηκε", noPolicy: "Δεν υπάρχει στο πορτοφόλι ενεργό ασφαλιστήριο για αυτό το γεγονός.",
            openPolicy: "Άνοιγμα ασφαλιστηρίου", savingsUnknown: "Οι αποταμιεύσεις δεν έχουν συμπληρωθεί, οπότε δεν αφαιρέθηκαν.",
            lapsed: "Ασφαλιστήρια που δεν ισχύουν σήμερα και δεν υπολογίζονται: {count}.",
            basis: "Υπολογισμός από τα ποσά που δίνετε και όσα αναγράφουν τα ασφαλιστήρια. Δεν χρησιμοποιούνται εκτιμήσεις της αγοράς ούτε πιθανότητες. Την τελική αποζημίωση την ορίζουν οι όροι του ασφαλιστηρίου και ο ασφαλιστής.",
            toPlan: "Σχέδιο κινδύνων", fill: "Συμπλήρωση στο προφίλ", less: "Λιγότερα", notOwned: "Δεν φαίνεται να αφορούν αυτό το νοικοκυριό", state: "Τι αναφέρει",
            events_: {
                earthquake: { name: "Σεισμός", lead: "Ζημιά στο κτίριο από σεισμό" },
                flood: { name: "Πλημμύρα", lead: "Ζημιά στο κτίριο από πλημμύρα" },
                fire: { name: "Πυρκαγιά", lead: "Ζημιά στο κτίριο από φωτιά" },
                car: { name: "Ολική ζημιά οχήματος", lead: "Ατύχημα με δική σας υπαιτιότητα" },
                death: { name: "Απώλεια ζωής", lead: "Το εισόδημα σταματά και τα δάνεια μένουν" },
                workStop: { name: "Αδυναμία εργασίας", lead: "Μήνες χωρίς εισόδημα μετά από ασθένεια ή ατύχημα" },
                hospital: { name: "Νοσηλεία", lead: "Λογαριασμός σε ιδιωτικό νοσοκομείο" },
                liability: { name: "Ζημιά σε τρίτο", lead: "Κάποιος ζητά αποζημίωση από εσάς" },
                cyber: { name: "Ηλεκτρονική απάτη", lead: "Χρήματα που χάθηκαν διαδικτυακά" },
                business: { name: "Διακοπή επιχείρησης", lead: "Τα έξοδα τρέχουν ενώ η επιχείρηση είναι κλειστή" },
            },
            needs: { amount: "Γράψτε ένα ποσό για να γίνει ο υπολογισμός.", income: "Χρειάζεται το ετήσιο εισόδημα, στα ποσά του νοικοκυριού.", incomeOrDebt: "Χρειάζεται το ετήσιο εισόδημα ή τα δάνεια, στα ποσά του νοικοκυριού." },
            parts: { building: "Αποκατάσταση κτιρίου", vehicle: "Αξία οχήματος", income: "Εισόδημα που χάνεται", debt: "Δάνεια", bill: "Ποσό", costs: "Σταθερά έξοδα" },
            states: { yes: "Αναφέρεται ως καλυμμένο", no: "Αναφέρεται ως μη καλυμμένο", unstated: "Δεν αναφέρεται" },
            notes: {
                notCovered: "Το ασφαλιστήριο αναφέρει ότι δεν το καλύπτει.",
                unstated: "Δεν βρήκαμε αν το καλύπτει. Υπολογίζεται από μηδέν έως το όριο.",
                amountMissing: "Το ποσό που πληρώνει δεν βρέθηκε στο ασφαλιστήριο.",
                underinsured: "Το κτίριο είναι ασφαλισμένο για λιγότερο από το κόστος ανακατασκευής. Η αποζημίωση μπορεί να μειωθεί αναλογικά (ν. 2496/1997, άρθρο 17).",
                deductibleUnclear: "Υπάρχει απαλλαγή σε ποσοστό, χωρίς σαφή βάση. Υπολογίστηκαν και οι δύο αναγνώσεις.",
                deductible: "Αφαιρέθηκε η απαλλαγή του ασφαλιστηρίου.",
                accidentOnly: "Πληρώνει μόνο σε ατύχημα, όχι σε ασθένεια.",
                contentsOnly: "Καλύπτει το περιεχόμενο, όχι το κτίριο.",
                otherCurrency: "Τα ποσά του είναι σε άλλο νόμισμα και δεν υπολογίστηκαν.",
                waiting: "Αφαιρέθηκαν οι πρώτες ημέρες, στις οποίες δεν πληρώνει.",
                coinsurance: "Αφαιρέθηκε η συμμετοχή του ασφαλισμένου.",
            },
        },
        plan: {
            title: "Σχέδιο κινδύνων", lead: "Μία απόφαση για κάθε κίνδυνο: ποιος την αναλαμβάνει και πότε θα ελεγχθεί ξανά.", back: "Καλύψεις & κενά",
            open: "Χωρίς απόφαση", openLead: "Πρώτα όσοι έχουν υψηλότερη προτεραιότητα.", decided: "Με απόφαση", decidedLead: "Όσα έχουν δρομολογηθεί.",
            check: "Λείπουν στοιχεία", checkLead: "Δεν μπορεί να βγει συμπέρασμα ακόμη.", covered: "Υπάρχει ασφαλιστήριο", coveredLead: "Υπάρχει ενεργό ασφαλιστήριο για αυτούς τους κινδύνους. Τα όρια και οι εξαιρέσεις φαίνονται στο καθένα.",
            decide: "Απόφαση", edit: "Αλλαγή", clear: "Διαγραφή απόφασης", save: "Αποθήκευση", saving: "Αποθήκευση…", cancel: "Άκυρο", saved: "Η απόφαση αποθηκεύτηκε", failed: "Δεν αποθηκεύτηκε. Δοκιμάστε ξανά.",
            choice: "Τι θα γίνει", who: "Υπεύθυνος", due: "Επανέλεγχος", dueHelp: "Θα μπει στις ενέργειές σας εκείνη την ημέρα.", note: "Σημείωση", noteHelp: "Προαιρετικό",
            done: "Ολοκληρώθηκε", markDone: "Ολοκλήρωση", reopen: "Άνοιγμα ξανά", changed: "Άλλαξε από την απόφαση", overdue: "Πέρασε ο επανέλεγχος", dueOn: "Επανέλεγχος {date}",
            missing: "Χρειάζεται", answer: "Συμπλήρωση προφίλ", coveredBy: "Ασφαλιστήριο", progress: "Με απόφαση: {decided} από {total}",
            nothing: "Δεν υπάρχουν ακόμη αρκετά στοιχεία για να εμφανιστούν κίνδυνοι.", all: "Όλοι οι κίνδυνοι αυτής της λίστας έχουν απόφαση.",
            notApplicable: "Κίνδυνοι που δεν σχετίζονται με όσα έχουν δηλωθεί και δεν εμφανίζονται: {count}.",
            report: "Αναφορά για εκτύπωση", loss: "Δοκιμή ζημιάς", optionsFor: "Τι μπορεί να γίνει",
            basis: "Η σειρά βασίζεται στο μέγεθος της πιθανής ζημιάς και στα ασφαλιστήρια που υπάρχουν στην εφαρμογή. Δεν υπολογίζονται πιθανότητες.", cost: "Τι θα κόστιζε", finished: "Ολοκληρωμένα",
            choices: {
                reduce: { name: "Μείωση", lead: "Μέτρα που περιορίζουν τη ζημιά" }, transfer: { name: "Μεταφορά", lead: "Ασφάλιση ή άλλος που την αναλαμβάνει" },
                retain: { name: "Αποδοχή", lead: "Η ζημιά καλύπτεται με δικά σας χρήματα" }, avoid: { name: "Αποφυγή", lead: "Η αιτία του κινδύνου φεύγει" },
            },
            people: { client: "Πελάτης", advisor: "Ασφαλιστής", both: "Και οι δύο" }, peopleOwn: { client: "Εγώ", advisor: "Ο ασφαλιστής μου", both: "Μαζί" },
            status: { protection_gap: "Δεν βρέθηκε ενεργό ασφαλιστήριο", opportunity: "Δεν βρέθηκε ενεργό ασφαλιστήριο", applicable: "Για έλεγχο", needs_review: "Λείπουν στοιχεία", already_covered: "Υπάρχει ασφαλιστήριο", not_applicable: "Δεν αφορά" },
        },
        report: {
            title: "Αναφορά κινδύνων", print: "Εκτύπωση ή PDF", for: "Για", date: "Ημερομηνία", by: "Από", facts: "Στοιχεία που χρησιμοποιήθηκαν", unknown: "άγνωστο", tests: "Τι θα κόστιζε ένα γεγονός",
            testsEmpty: "Δεν υπάρχουν ποσά για υπολογισμό. Συμπληρώστε τα στη δοκιμή ζημιάς.", event: "Γεγονός", cost: "Κόστος", paid: "Ασφαλιστήρια", savings: "Αποταμιεύσεις", left: "Μένει ακάλυπτο",
            risks: "Κίνδυνοι και αποφάσεις", decision: "Απόφαση", noDecision: "Χωρίς απόφαση", who: "Υπεύθυνος", due: "Επανέλεγχος", done: "Ολοκληρώθηκε", assumptions: "Παρατηρήσεις",
            footer: "Η αναφορά βασίζεται στα στοιχεία που δηλώθηκαν και στα ασφαλιστήρια που υπάρχουν στο PolicyWallet την ημερομηνία της εκτύπωσης. Δεν είναι ασφαλιστική συμβουλή. Ισχύουν οι όροι κάθε ασφαλιστηρίου.",
            back: "Επιστροφή", check: "Ελέγξτε τα στοιχεία πριν τη δώσετε.", policies: "Ενεργά ασφαλιστήρια", noPolicies: "Κανένα",
        },
        exposure: {
            title: "Έκθεση ανά περιοχή", lead: "Μετά από σεισμό, πλημμύρα ή πυρκαγιά, δείτε ποιοι πελάτες έχουν ασφαλισμένο κτίριο στην περιοχή και τι αναφέρει το ασφαλιστήριό τους.",
            peril: "Γεγονός", area: "Περιοχή", allAreas: "Όλες οι περιοχές", noArea: "Χωρίς ταχυδρομικό κώδικα", postcode: "Ταχυδρομικός κώδικας", postcodeHelp: "Τα πρώτα ψηφία, π.χ. 154",
            buildings: "Κτίρια", clients: "Πελάτες", sum: "Ασφαλισμένα κεφάλαια", noSum: "Χωρίς ποσό στο ασφαλιστήριο: {count}", stated: "Αναφέρεται κάλυψη", notCovered: "Αναφέρεται ότι δεν καλύπτεται", unstated: "Δεν αναφέρεται",
            list: "Ποιους να καλέσετε", listLead: "Πρώτα όσοι δεν καλύπτονται, μετά όσα δεν αναφέρονται.", byArea: "Ανά περιοχή", byInsurer: "Ανά ασφαλιστική",
            insurerLead: "Πόσα από αυτά τα κτίρια έχει κάθε εταιρεία.", task: "Προσθήκη στις εργασίες", taskTitle: "Επικοινωνία με πελάτες: {peril}, {area}", taskOpen: "Άνοιγμα λίστας",
            taskSaved: "Η λίστα μπήκε στις εργασίες σας για σήμερα", taskFailed: "Δεν προστέθηκε. Δοκιμάστε ξανά.", export: "Λήψη CSV",
            empty: "Κανένα ενεργό ασφαλιστήριο κτιρίου", emptyLead: "Εδώ θα εμφανίζονται οι κατοικίες και τα επαγγελματικά κτίρια των πελατών σας, μόλις προστεθούν τα ασφαλιστήρια.",
            emptyFilter: "Κανένα κτίριο με αυτά τα φίλτρα.", clear: "Καθαρισμός φίλτρων", open: "Άνοιγμα πελάτη",
            business: "Επιχειρήσεις με ετήσιο κύκλο εργασιών πάνω από 500.000 € έχουν υποχρέωση ασφάλισης για σεισμό, πλημμύρα και πυρκαγιά (ν. 5116/2024 και 5162/2024). Ο κύκλος εργασιών δεν υπάρχει στην εφαρμογή.",
            basis: "Η περιοχή προκύπτει από τον ταχυδρομικό κώδικα στο ασφαλιστήριο. Δεν δείχνει πόσο πιθανό είναι ένα γεγονός.", truncated: "Εμφανίζεται μέρος του χαρτοφυλακίου.",
            col: "Περιοχή", client: "Πελάτης", building: "Κτίριο", insurer: "Ασφαλιστική", state: "Κάλυψη", shareOf: "{count} από {total}", show: "Κάλυψη στη λίστα", all: "Όλα",
            perils: { earthquake: "Σεισμός", flood: "Πλημμύρα", fire: "Πυρκαγιά" }, states: { yes: "Αναφέρεται", no: "Δεν καλύπτεται", unstated: "Δεν αναφέρεται" },
        },
    },
    en: {
        entry: {
            title: "Test and plan",
            lead: "See what a bad event would cost you, and note what you will do about each risk.",
            loss: "Loss test", lossLead: "Earthquake, lost income, hospital: what your policies pay and what is left to you.",
            plan: "Risk plan", planLead: "One decision for each risk, with a person responsible and a review date.",
        },
        task: { title: "Review the risk plan", open: "Open the plan" },
        client: {
            title: "Risks", back: "Client page", plan: "Plan", loss: "Loss test", report: "Report to print", views: "View", open: "Risks",
            notShared: "This client has not shared their profile. Only the policies you can see and the amounts you type are counted.",
        },
        loss: {
            title: "Loss test",
            lead: "What an event would cost, what the policies state they pay, and what is left to cover.",
            back: "Cover & gaps",
            figures: "Household amounts", figuresLead: "They start from the profile. You can change them here without changing the profile.",
            figuresUnknown: "Not filled in", income: "Income per year", savings: "Savings", mortgage: "Mortgage", loans: "Other loans",
            save: "Save amounts", saving: "Saving…", saved: "Amounts saved", saveFailed: "The amounts were not saved. Try again.", unsaved: "Some changes are not saved.",
            events: "Events", cost: "Cost", policies: "Policies", policiesUpTo: "Policies, if the cover applies", yours: "Savings", left: "Left uncovered",
            between: "{min} to {max}", none: "€0", nothingLeft: "With these amounts nothing is left over.", leftMonths: "Equal to {months} months of income.",
            building: "Cost to rebuild", car: "Value of the vehicle", bill: "Hospital bill", claim: "Claim against you", stolen: "Amount lost", monthlyCosts: "Fixed costs per month",
            share: "Damage to the building", whole: "Total", years: "Years of income", months: "Months", which: "Policy",
            fromPolicy: "From the policy", perMonth: "per month", howFigured: "How this was worked out", noPolicy: "The wallet has no active policy for this event.",
            openPolicy: "Open policy", savingsUnknown: "Savings are not filled in, so none were counted.",
            lapsed: "Policies not in force today, not counted: {count}.",
            basis: "Worked out from the amounts you give and what the policies state. No market estimates or probabilities are used. The final payment depends on the policy terms and the insurer.",
            toPlan: "Risk plan", fill: "Fill in the profile", less: "Less", notOwned: "These do not seem to concern this household", state: "What it states",
            events_: {
                earthquake: { name: "Earthquake", lead: "Earthquake damage to the building" },
                flood: { name: "Flood", lead: "Flood damage to the building" },
                fire: { name: "Fire", lead: "Fire damage to the building" },
                car: { name: "Vehicle written off", lead: "An accident that was your fault" },
                death: { name: "Death", lead: "The income stops and the debts remain" },
                workStop: { name: "Unable to work", lead: "Months without income after an illness or accident" },
                hospital: { name: "Hospital stay", lead: "A private hospital bill" },
                liability: { name: "Harm to someone else", lead: "Someone claims compensation from you" },
                cyber: { name: "Online fraud", lead: "Money lost online" },
                business: { name: "Business closed", lead: "Costs continue while the business is shut" },
            },
            needs: { amount: "Type an amount to see the result.", income: "This needs the income per year, under household amounts.", incomeOrDebt: "This needs the income per year or the loans, under household amounts." },
            parts: { building: "Repairing the building", vehicle: "Value of the vehicle", income: "Lost income", debt: "Loans", bill: "Amount", costs: "Fixed costs" },
            states: { yes: "Stated as covered", no: "Stated as not covered", unstated: "Not stated" },
            notes: {
                notCovered: "The policy states that it does not cover this.",
                unstated: "We did not find whether it covers this. Counted from zero up to its limit.",
                amountMissing: "The amount it pays was not found in the policy.",
                underinsured: "The building is insured for less than it costs to rebuild. The payment may be reduced in proportion (Law 2496/1997, article 17).",
                deductibleUnclear: "There is a percentage deductible with no clear basis. Both readings were worked out.",
                deductible: "The policy's deductible was taken off.",
                accidentOnly: "Pays for an accident only, not for an illness.",
                contentsOnly: "Covers the contents, not the building.",
                otherCurrency: "Its amounts are in another currency and were not counted.",
                waiting: "The first days, when it does not pay, were taken off.",
                coinsurance: "The insured person's own share was taken off.",
            },
        },
        plan: {
            title: "Risk plan", lead: "One decision for each risk: who takes it on and when it is checked again.", back: "Cover & gaps",
            open: "No decision yet", openLead: "Higher priority first.", decided: "Decided", decidedLead: "What is already under way.",
            check: "Missing facts", checkLead: "Nothing can be concluded yet.", covered: "A policy exists", coveredLead: "There is an active policy for these risks. Limits and exclusions are shown in each one.",
            decide: "Decide", edit: "Change", clear: "Delete decision", save: "Save", saving: "Saving…", cancel: "Cancel", saved: "Decision saved", failed: "Not saved. Try again.",
            choice: "What will happen", who: "Responsible", due: "Review", dueHelp: "It will appear in your actions on that day.", note: "Note", noteHelp: "Optional",
            done: "Done", markDone: "Mark as done", reopen: "Reopen", changed: "Changed since the decision", overdue: "Review is overdue", dueOn: "Review {date}",
            missing: "Needs", answer: "Fill in the profile", coveredBy: "Policy", progress: "Decided: {decided} of {total}",
            nothing: "There are not enough facts yet to show any risks.", all: "Every risk in this list has a decision.",
            notApplicable: "Risks that do not match what has been declared, not shown: {count}.",
            report: "Report to print", loss: "Loss test", optionsFor: "What can be done",
            basis: "The order follows how large the loss could be and which policies are in the app. No probabilities are worked out.", cost: "What it would cost", finished: "Done",
            choices: {
                reduce: { name: "Reduce", lead: "Measures that limit the loss" }, transfer: { name: "Transfer", lead: "Insurance, or someone else who takes it on" },
                retain: { name: "Accept", lead: "The loss is paid from your own money" }, avoid: { name: "Avoid", lead: "The cause of the risk goes away" },
            },
            people: { client: "Client", advisor: "Advisor", both: "Both" }, peopleOwn: { client: "Me", advisor: "My advisor", both: "Together" },
            status: { protection_gap: "No active policy found", opportunity: "No active policy found", applicable: "To check", needs_review: "Missing facts", already_covered: "A policy exists", not_applicable: "Does not apply" },
        },
        report: {
            title: "Risk report", print: "Print or save as PDF", for: "For", date: "Date", by: "By", facts: "Facts used", unknown: "unknown", tests: "What an event would cost",
            testsEmpty: "There are no amounts to work with. Fill them in on the loss test.", event: "Event", cost: "Cost", paid: "Policies", savings: "Savings", left: "Left uncovered",
            risks: "Risks and decisions", decision: "Decision", noDecision: "No decision", who: "Responsible", due: "Review", done: "Done", assumptions: "Notes",
            footer: "This report is based on the facts declared and the policies in PolicyWallet on the day it was printed. It is not insurance advice. The terms of each policy apply.",
            back: "Back", check: "Check the facts before handing it over.", policies: "Active policies", noPolicies: "None",
        },
        exposure: {
            title: "Exposure by area", lead: "After an earthquake, flood or fire, see which clients have an insured building in the area and what their policy states.",
            peril: "Event", area: "Area", allAreas: "All areas", noArea: "No postcode", postcode: "Postcode", postcodeHelp: "The first digits, e.g. 154",
            buildings: "Buildings", clients: "Clients", sum: "Sums insured", noSum: "With no amount in the policy: {count}", stated: "Cover stated", notCovered: "Stated as not covered", unstated: "Not stated",
            list: "Who to call", listLead: "Those not covered first, then those not stated.", byArea: "By area", byInsurer: "By insurer",
            insurerLead: "How many of these buildings each company insures.", task: "Add to my tasks", taskTitle: "Contact clients: {peril}, {area}", taskOpen: "Open the list",
            taskSaved: "The list is in your tasks for today", taskFailed: "Not added. Try again.", export: "Download CSV",
            empty: "No active policy for a building", emptyLead: "Your clients' homes and business premises appear here once their policies are added.",
            emptyFilter: "No building matches these filters.", clear: "Clear filters", open: "Open client",
            business: "Businesses with annual turnover above €500,000 must insure against earthquake, flood and fire (Laws 5116/2024 and 5162/2024). The app does not hold turnover.",
            basis: "The area comes from the postcode in the policy. It does not show how likely an event is.", truncated: "Part of the book is shown.",
            col: "Area", client: "Client", building: "Building", insurer: "Insurer", state: "Cover", shareOf: "{count} of {total}", show: "Cover in the list", all: "All",
            perils: { earthquake: "Earthquake", flood: "Flood", fire: "Fire" }, states: { yes: "Stated", no: "Not covered", unstated: "Not stated" },
        },
    },
}
