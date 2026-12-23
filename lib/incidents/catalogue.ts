import type { OfflinePhoneKind } from "@/lib/wallet/offline-card"

/**
 * «Έγινε κάτι;» — what can happen, who to call first, and the first steps.
 *
 * The steps here are GENERAL guidance, written by us and shown under a line that
 * says so. Nothing in this file comes from a customer's policy, and nothing in it
 * says what a policy covers: that part of the page reads the person's own
 * documents (lib/incidents/guide.ts) and says when they are silent. Each step is
 * something the person does now — call, photograph, keep — never a promise about
 * what will be paid.
 *
 * `incident-guide.test.ts` walks every entry: both languages, at least one line of
 * cover the taxonomy knows, and public numbers only from EMERGENCY_SERVICES.
 */
export type Bilingual = { el: string; en: string }

/**
 * Greece's public emergency numbers, checked 2026-12-22 by web search: 112, 100, 166
 * and 199 as the European Commission's civil protection page for Greece lists them,
 * and the coast guard's 108 from gov.gr's list of national emergency numbers. gov.gr
 * refuses automated reads, so 108 was read from the search result, not on the page.
 * A number that is not in this table is never shown as a public service.
 */
export const EMERGENCY_SERVICES = {
    any: { number: "112", label: { el: "Έκτακτη ανάγκη", en: "Any emergency" } },
    ambulance: { number: "166", label: { el: "ΕΚΑΒ", en: "Ambulance" } },
    police: { number: "100", label: { el: "Αστυνομία", en: "Police" } },
    fire: { number: "199", label: { el: "Πυροσβεστική", en: "Fire service" } },
    coastguard: { number: "108", label: { el: "Λιμενικό", en: "Coast guard" } },
} as const satisfies Record<string, { number: string; label: Bilingual }>
export type EmergencyService = keyof typeof EMERGENCY_SERVICES

export const INCIDENT_IDS = [
    "crash",
    "breakdown",
    "windscreen",
    "vehicle-theft",
    "water",
    "fire",
    "break-in",
    "natural-event",
    "hospital",
    "pet",
    "travel",
    "boat",
    "harm-to-others",
    "fraud",
    "belongings",
    "loss-of-life",
] as const
export type IncidentId = (typeof INCIDENT_IDS)[number]

export interface Incident {
    id: IncidentId
    title: Bilingual
    /** Under the title on the chooser, for whoever is not sure this is the one. */
    hint: Bilingual
    /** Lines of cover that may respond: a branch family («motor») or an exact branch («roadside»). */
    lines: readonly string[]
    /** Lines a family name would pull in that have nothing to do with this incident. */
    notLines?: readonly string[]
    /** Public numbers, most relevant first. Empty when nothing here is an emergency. */
    emergency: readonly EmergencyService[]
    /** When those numbers come before anything else. */
    emergencyWhen?: Bilingual
    /** Which of the policy's own numbers to put first. */
    phones: readonly OfflinePhoneKind[]
    steps: readonly Bilingual[]
    keep: readonly Bilingual[]
    /** Finds wording about this in the policy; matched on unaccented lower case. */
    mentions: RegExp
    /** The kind of claim record this starts (lib/review/rules.ts `incidents`). */
    record: "motor" | "property" | "health" | "travel" | "other"
}

const PHOTOS: Bilingual = { el: "Φωτογραφίες ή βίντεο της ζημιάς", en: "Photos or video of the damage" }
const CASE_NUMBER: Bilingual = {
    el: "Τον αριθμό φακέλου που θα σας δώσει η ασφαλιστική εταιρεία",
    en: "The case number your insurer gives you",
}
const RECEIPTS: Bilingual = { el: "Αποδείξεις και τιμολόγια", en: "Receipts and invoices" }
const POLICE_REPORT: Bilingual = { el: "Αντίγραφο της δήλωσης στην αστυνομία", en: "A copy of the police report" }

export const INCIDENTS: readonly Incident[] = [
    {
        id: "crash",
        title: { el: "Τροχαίο ατύχημα", en: "Road accident" },
        hint: { el: "Σύγκρουση ή ζημιά σε όχημα", en: "A collision or damage to a vehicle" },
        lines: ["motor"],
        emergency: ["ambulance", "police", "any"],
        emergencyWhen: { el: "Αν υπάρχει τραυματίας, αυτή είναι η πρώτη κλήση.", en: "If anyone is hurt, make this call first." },
        // The numbers the policy states come before the insurer's general line.
        phones: ["accident", "roadside", "insurer"],
        steps: [
            {
                el: "Σταματήστε με ασφάλεια, ανάψτε τα αλάρμ και τοποθετήστε το τρίγωνο.",
                en: "Stop safely, turn on the hazard lights and set out the warning triangle.",
            },
            {
                el: "Καλέστε τη φροντίδα ατυχήματος της ασφαλιστικής σας από το σημείο. Καταγράφει το συμβάν και σας καθοδηγεί.",
                en: "Call your insurer's accident line from the scene. They record what happened and guide you.",
            },
            {
                el: "Φωτογραφίστε οχήματα, πινακίδες, ζημιές και το σημείο πριν μετακινηθεί κάτι, αν είναι ασφαλές.",
                en: "Photograph the vehicles, plates, damage and the scene before anything moves, if it is safe.",
            },
            {
                el: "Ανταλλάξτε στοιχεία με τον άλλο οδηγό: όνομα, τηλέφωνο, πινακίδα, ασφαλιστική και αριθμό ασφαλιστηρίου.",
                en: "Swap details with the other driver: name, phone, plate, insurer and policy number.",
            },
            {
                el: "Υπογράψτε φιλική δήλωση μόνο αν συμφωνείτε και οι δύο για το τι συνέβη. Γράψτε μόνο γεγονότα, όχι ποιος φταίει. Αν διαφωνείτε, καλέστε την Τροχαία.",
                en: "Sign a joint accident statement only if you both agree on what happened. Write facts, not who is to blame. If you disagree, call the traffic police.",
            },
        ],
        keep: [
            PHOTOS,
            { el: "Στοιχεία του άλλου οδηγού και τυχόν μαρτύρων", en: "Details of the other driver and any witnesses" },
            { el: "Αντίγραφο της φιλικής δήλωσης, αν υπογράφηκε", en: "A copy of the joint statement, if you signed one" },
            CASE_NUMBER,
        ],
        mentions: /ατυχημ|αστικη|συγκρουσ|ιδιες ζημι|ιδιων ζημι|φροντιδα|accident|collision|third.?party|own damage/,
        record: "motor",
    },
    {
        id: "breakdown",
        title: { el: "Βλάβη στον δρόμο", en: "Breakdown on the road" },
        hint: { el: "Το όχημα δεν κινείται", en: "The vehicle will not move" },
        lines: ["motor", "roadside"],
        emergency: ["any"],
        emergencyWhen: { el: "Αν κινδυνεύετε εκεί που σταματήσατε.", en: "If you are in danger where you stopped." },
        phones: ["roadside", "insurer", "accident"],
        steps: [
            {
                el: "Βγείτε από το ρεύμα κυκλοφορίας αν μπορείτε, ανάψτε τα αλάρμ και τοποθετήστε το τρίγωνο.",
                en: "Get out of the traffic lane if you can, turn on the hazard lights and set out the triangle.",
            },
            {
                el: "Καλέστε την οδική βοήθεια του ασφαλιστηρίου σας πριν από ιδιωτικό γερανό και ρωτήστε τι ισχύει για τα έξοδα ρυμούλκησης.",
                en: "Call your policy's roadside assistance before a private tow truck and ask how towing costs are handled.",
            },
            {
                el: "Πείτε την ακριβή τοποθεσία, την πινακίδα και τι συμβαίνει στο όχημα.",
                en: "Give the exact location, the plate and what is wrong with the vehicle.",
            },
        ],
        keep: [
            { el: "Τον αριθμό περιστατικού της οδικής βοήθειας", en: "The roadside assistance incident number" },
            { el: "Ό,τι έγγραφο υπογράψετε στο σημείο", en: "Anything you sign at the scene" },
        ],
        mentions: /οδικη|ρυμουλκ|μεταφορα οχηματος|βλαβη|αντικατασταση οχηματος|αντικαταστατ|roadside|tow|breakdown|replacement (car|vehicle)/,
        record: "motor",
    },
    {
        id: "windscreen",
        title: { el: "Σπασμένο τζάμι οχήματος", en: "Broken vehicle glass" },
        hint: { el: "Παρμπρίζ ή άλλο κρύσταλλο", en: "Windscreen or another window" },
        lines: ["motor"],
        emergency: [],
        phones: ["insurer", "accident", "roadside"],
        steps: [
            {
                el: "Μην οδηγήσετε αν δεν βλέπετε καθαρά ή αν το τζάμι μπορεί να πέσει.",
                en: "Do not drive if you cannot see clearly or the glass may fall.",
            },
            { el: "Φωτογραφίστε τη ζημιά και την πινακίδα.", en: "Photograph the damage and the plate." },
            {
                el: "Καλέστε την ασφαλιστική πριν από την επισκευή. Ρωτήστε σε ποιο συνεργείο να πάτε και τι ποσό πληρώνετε εσείς.",
                en: "Call your insurer before the repair. Ask which workshop to use and what you pay yourself.",
            },
        ],
        keep: [PHOTOS, { el: "Το τιμολόγιο της επισκευής", en: "The repair invoice" }, CASE_NUMBER],
        mentions: /κρυσταλλ|παρμπριζ|τζαμι|glass|windscreen|windshield/,
        record: "motor",
    },
    {
        id: "vehicle-theft",
        title: { el: "Κλοπή οχήματος", en: "Stolen vehicle" },
        hint: { el: "Ολόκληρο το όχημα ή μέρη του", en: "The whole vehicle or parts of it" },
        lines: ["motor"],
        emergency: ["police", "any"],
        emergencyWhen: { el: "Η κλοπή δηλώνεται πρώτα στην αστυνομία.", en: "Report the theft to the police first." },
        phones: ["accident", "insurer", "roadside"],
        steps: [
            {
                el: "Ελέγξτε μήπως το όχημα έχει ρυμουλκηθεί ή μετακινηθεί.",
                en: "Check that the vehicle was not towed or moved.",
            },
            {
                el: "Δηλώστε την κλοπή στο αστυνομικό τμήμα και ζητήστε αντίγραφο της δήλωσης.",
                en: "Report the theft at the police station and ask for a copy of the report.",
            },
            {
                el: "Ενημερώστε την ασφαλιστική σας και δώστε τα στοιχεία της δήλωσης.",
                en: "Tell your insurer and give them the details of the report.",
            },
        ],
        keep: [
            POLICE_REPORT,
            { el: "Όλα τα κλειδιά και την άδεια κυκλοφορίας", en: "Every key and the registration document" },
            { el: "Λίστα με όσα υπήρχαν μέσα στο όχημα", en: "A list of what was inside the vehicle" },
        ],
        mentions: /κλοπ|theft|stolen/,
        record: "motor",
    },
    {
        id: "water",
        title: { el: "Νερά στο σπίτι", en: "Water in the home" },
        hint: { el: "Διαρροή ή σπασμένος σωλήνας", en: "A leak or a burst pipe" },
        lines: ["home"],
        emergency: ["any"],
        emergencyWhen: { el: "Αν το νερό έφτασε σε ρεύμα ή κινδυνεύει κάποιος.", en: "If water reached electricity or anyone is in danger." },
        phones: ["technical", "insurer"],
        steps: [
            {
                el: "Κλείστε τον γενικό διακόπτη του νερού. Κατεβάστε και τον γενικό του ρεύματος αν μπορείτε με ασφάλεια.",
                en: "Shut the main water valve. Turn off the main electricity switch too if you can do it safely.",
            },
            {
                el: "Φωτογραφίστε ή βιντεοσκοπήστε τη ζημιά πριν μετακινήσετε κάτι.",
                en: "Photograph or film the damage before you move anything.",
            },
            {
                el: "Ενημερώστε την ασφαλιστική πριν ξεκινήσουν μόνιμες επισκευές.",
                en: "Tell your insurer before permanent repairs begin.",
            },
            {
                el: "Ενημερώστε τη διαχείριση ή τους γείτονες αν το νερό πέρασε και αλλού.",
                en: "Tell the building manager or neighbours if the water spread.",
            },
        ],
        keep: [PHOTOS, { el: "Λίστα με όσα καταστράφηκαν", en: "A list of what was damaged" }, RECEIPTS, CASE_NUMBER],
        mentions: /υδατ|υδραυλικ|σωληνωσ|διαρρο|νερ[οα]|water|pipe|leak/,
        record: "property",
    },
    {
        id: "fire",
        title: { el: "Φωτιά στο σπίτι", en: "Fire in the home" },
        hint: { el: "Φωτιά, καπνός ή έκρηξη", en: "Fire, smoke or an explosion" },
        lines: ["home"],
        emergency: ["fire", "any", "ambulance"],
        emergencyWhen: { el: "Βγείτε όλοι έξω και καλέστε αμέσως.", en: "Get everyone out and call at once." },
        phones: ["technical", "insurer"],
        steps: [
            {
                el: "Μην επιστρέψετε μέσα για αντικείμενα. Μπείτε ξανά μόνο όταν η Πυροσβεστική πει ότι είναι ασφαλές.",
                en: "Do not go back in for belongings. Return only when the fire service says it is safe.",
            },
            {
                el: "Φωτογραφίστε τις ζημιές πριν καθαρίσετε ή πετάξετε κάτι.",
                en: "Photograph the damage before you clean up or throw anything away.",
            },
            {
                el: "Ενημερώστε την ασφαλιστική και ρωτήστε αν χρειάζεται βεβαίωση της Πυροσβεστικής.",
                en: "Tell your insurer and ask whether they need a fire service report.",
            },
        ],
        keep: [PHOTOS, { el: "Λίστα με όσα καταστράφηκαν", en: "A list of what was damaged" }, RECEIPTS, CASE_NUMBER],
        mentions: /πυρκαγι|φωτια|πυρος|καπνο|εκρηξ|κεραυν|fire|smoke|explosion|lightning/,
        record: "property",
    },
    {
        id: "break-in",
        title: { el: "Διάρρηξη ή κλοπή στο σπίτι", en: "Break-in or theft at home" },
        hint: { el: "Λείπουν αντικείμενα ή έγιναν ζημιές", en: "Things are missing or damaged" },
        lines: ["home"],
        emergency: ["police", "any"],
        emergencyWhen: { el: "Αν νομίζετε ότι κάποιος είναι ακόμη μέσα, μην μπείτε.", en: "If you think someone is still inside, do not go in." },
        phones: ["technical", "insurer"],
        steps: [
            { el: "Μην αγγίξετε τίποτα μέχρι να έρθει η αστυνομία.", en: "Do not touch anything until the police arrive." },
            { el: "Ζητήστε αντίγραφο της δήλωσής σας.", en: "Ask for a copy of your report." },
            {
                el: "Γράψτε τι λείπει, με φωτογραφίες ή αποδείξεις όπου υπάρχουν.",
                en: "Write down what is missing, with photos or receipts where you have them.",
            },
            { el: "Ενημερώστε την ασφαλιστική σας.", en: "Tell your insurer." },
        ],
        keep: [POLICE_REPORT, { el: "Λίστα με όσα λείπουν", en: "A list of what is missing" }, PHOTOS, RECEIPTS],
        mentions: /κλοπ|διαρρηξ|ληστ|theft|burglary|robbery/,
        record: "property",
    },
    {
        id: "natural-event",
        title: { el: "Σεισμός, πλημμύρα ή κακοκαιρία", en: "Earthquake, flood or storm" },
        hint: { el: "Ζημιά στο σπίτι από φυσικό φαινόμενο", en: "Damage to the home from a natural event" },
        lines: ["home"],
        emergency: ["any", "fire"],
        emergencyWhen: { el: "Αν κινδυνεύει κάποιος ή το κτίριο δεν είναι ασφαλές.", en: "If anyone is in danger or the building is unsafe." },
        phones: ["technical", "insurer"],
        steps: [
            {
                el: "Μείνετε έξω αν το κτίριο έχει νέες ρωγμές ή μυρίζει αέριο.",
                en: "Stay outside if the building has new cracks or you smell gas.",
            },
            {
                el: "Φωτογραφίστε τις ζημιές μέσα και έξω πριν καθαρίσετε.",
                en: "Photograph the damage inside and out before you clean up.",
            },
            {
                el: "Ρωτήστε την ασφαλιστική αν το ασφαλιστήριό σας περιλαμβάνει το συγκεκριμένο φαινόμενο. Σεισμός και πλημμύρα συχνά ασφαλίζονται χωριστά.",
                en: "Ask your insurer whether your policy includes this event. Earthquake and flood are often insured separately.",
            },
        ],
        keep: [PHOTOS, { el: "Λίστα με όσα καταστράφηκαν", en: "A list of what was damaged" }, RECEIPTS, CASE_NUMBER],
        mentions: /σεισμ|πλημμυρ|θυελλ|καταιγιδ|χιον|παγετ|χαλαζ|φυσικ[αω]ν? φαινομεν|earthquake|flood|storm|snow|frost|hail/,
        record: "property",
    },
    {
        id: "hospital",
        title: { el: "Νοσοκομείο ή τραυματισμός", en: "Hospital or injury" },
        hint: { el: "Επείγον περιστατικό ή προγραμματισμένη εισαγωγή", en: "An emergency or a planned admission" },
        lines: ["health", "group_health", "personal_accident"],
        emergency: ["ambulance", "any"],
        emergencyWhen: { el: "Σε επείγον περιστατικό, η φροντίδα προηγείται από κάθε διαδικασία.", en: "In an emergency, care comes before any paperwork." },
        phones: ["coordination", "insurer"],
        steps: [
            {
                el: "Ενημερώστε το συντονιστικό κέντρο της ασφαλιστικής το συντομότερο. Μπορεί να καλέσει και συγγενής σας.",
                en: "Tell your insurer's coordination centre as soon as you can. A relative can call for you.",
            },
            {
                el: "Για προγραμματισμένη νοσηλεία, ζητήστε έγκριση πριν από την εισαγωγή.",
                en: "For a planned stay, ask for approval before you are admitted.",
            },
            {
                el: "Ρωτήστε αν το νοσοκομείο είναι συνεργαζόμενο και τι ποσό πληρώνετε εσείς.",
                en: "Ask whether the hospital is in the insurer's network and what you pay yourself.",
            },
        ],
        keep: [
            { el: "Γνωματεύσεις, παραπεμπτικά και εξιτήριο", en: "Medical reports, referrals and the discharge note" },
            RECEIPTS,
            { el: "Τον αριθμό έγκρισης της ασφαλιστικής", en: "The insurer's approval number" },
        ],
        mentions: /νοσηλ|νοσοκομ|χειρουργ|επειγον|ατυχημ|κλινικ|hospital|inpatient|surg|emergency|accident/,
        record: "health",
    },
    {
        id: "pet",
        title: { el: "Άρρωστο ή τραυματισμένο κατοικίδιο", en: "Ill or injured pet" },
        hint: { el: "Επίσκεψη ή επέμβαση στον κτηνίατρο", en: "A vet visit or an operation" },
        lines: ["pet"],
        emergency: [],
        phones: ["insurer"],
        steps: [
            { el: "Πηγαίνετε πρώτα στον κτηνίατρο.", en: "Go to the vet first." },
            {
                el: "Ζητήστε γνωμάτευση με διάγνωση και αναλυτική απόδειξη.",
                en: "Ask for a report with the diagnosis and an itemised receipt.",
            },
            {
                el: "Ενημερώστε την ασφαλιστική και ρωτήστε αν χρειάζεται το βιβλιάριο υγείας.",
                en: "Tell your insurer and ask whether they need the pet's health book.",
            },
        ],
        keep: [{ el: "Γνωμάτευση του κτηνιάτρου", en: "The vet's report" }, RECEIPTS, { el: "Βιβλιάριο υγείας", en: "The health book" }],
        mentions: /κτηνιατρ|νοσηλ|επεμβασ|χειρουργ|ατυχημ|ασθενει|vet|surg|accident|illness/,
        record: "other",
    },
    {
        id: "travel",
        title: { el: "Πρόβλημα στο ταξίδι", en: "Trouble on a trip" },
        hint: { el: "Ασθένεια, αποσκευές, ακύρωση", en: "Illness, luggage, cancellation" },
        lines: ["travel"],
        emergency: ["any"],
        emergencyWhen: {
            el: "Το 112 ισχύει σε όλη την ΕΕ. Αλλού, καλέστε τον τοπικό αριθμό.",
            en: "112 works across the EU. Elsewhere, call the local number.",
        },
        phones: ["emergency", "insurer"],
        steps: [
            {
                el: "Για ασθένεια ή ατύχημα, καλέστε τη γραμμή βοήθειας του ασφαλιστηρίου πριν πληρώσετε νοσοκομείο, αν μπορείτε.",
                en: "For illness or an accident, call the policy's assistance line before you pay a hospital, if you can.",
            },
            {
                el: "Για αποσκευές, ζητήστε γραπτή βεβαίωση από την αεροπορική πριν φύγετε από το αεροδρόμιο.",
                en: "For luggage, ask the airline for a written report before you leave the airport.",
            },
            {
                el: "Για ακύρωση ή καθυστέρηση, ζητήστε γραπτή βεβαίωση από την εταιρεία μεταφοράς.",
                en: "For a cancellation or delay, ask the carrier to confirm it in writing.",
            },
        ],
        keep: [
            { el: "Εισιτήρια και κάρτες επιβίβασης", en: "Tickets and boarding passes" },
            { el: "Γραπτές βεβαιώσεις", en: "Written confirmations" },
            RECEIPTS,
        ],
        mentions: /ιατρικ|νοσηλ|αποσκευ|ακυρωσ|καθυστερ|επαναπατρ|medical|luggage|baggage|cancel|delay|repatriat/,
        record: "travel",
    },
    {
        id: "boat",
        title: { el: "Συμβάν με σκάφος", en: "Boat incident" },
        hint: { el: "Βλάβη, προσάραξη ή σύγκρουση", en: "Damage, grounding or a collision" },
        lines: ["boat", "marine_hull"],
        emergency: ["coastguard", "any"],
        emergencyWhen: { el: "Προηγείται η ασφάλεια όσων επιβαίνουν.", en: "The safety of everyone on board comes first." },
        phones: ["insurer"],
        steps: [
            {
                el: "Ενημερώστε το λιμεναρχείο και ζητήστε αντίγραφο της αναφοράς.",
                en: "Tell the port authority and ask for a copy of the report.",
            },
            {
                el: "Σημειώστε στίγμα, ώρα και καιρό.",
                en: "Note the position, the time and the weather.",
            },
            {
                el: "Φωτογραφίστε τις ζημιές πριν από ρυμούλκηση ή ανέλκυση, αν είναι ασφαλές.",
                en: "Photograph the damage before a tow or haul-out, if it is safe.",
            },
            {
                el: "Μιλήστε με την ασφαλιστική πριν συμφωνήσετε κόστος διάσωσης, αν ο χρόνος το επιτρέπει.",
                en: "Speak to your insurer before you agree a salvage price, if there is time.",
            },
        ],
        keep: [{ el: "Την αναφορά του λιμεναρχείου", en: "The port authority report" }, PHOTOS, CASE_NUMBER],
        mentions: /σκαφ|ρυμουλκ|ναυαγ|συγκρουσ|θαλασσ|hull|salvage|collision|tow/,
        record: "other",
    },
    {
        id: "harm-to-others",
        title: { el: "Ζημιά ή τραυματισμός τρίτου", en: "Damage or injury to someone else" },
        hint: { el: "Κάποιος ζητά αποζημίωση από εσάς", en: "Someone is claiming against you" },
        lines: ["liability", "professional_liability", "employer_liability", "home"],
        emergency: ["ambulance", "any"],
        emergencyWhen: { el: "Αν υπάρχει τραυματίας, αυτή είναι η πρώτη κλήση.", en: "If anyone is hurt, make this call first." },
        phones: ["insurer", "technical"],
        steps: [
            {
                el: "Μην αναγνωρίσετε ευθύνη και μην συμφωνήσετε ποσό επί τόπου.",
                en: "Do not admit fault or agree an amount on the spot.",
            },
            {
                el: "Κρατήστε στοιχεία του τρίτου και των μαρτύρων και φωτογραφίστε τη ζημιά.",
                en: "Take the other person's and any witnesses' details, and photograph the damage.",
            },
            {
                el: "Ενημερώστε την ασφαλιστική μόλις μάθετε για την απαίτηση, ακόμη κι αν είναι προφορική.",
                en: "Tell your insurer as soon as you hear about the claim, even if it is only spoken.",
            },
            {
                el: "Αν λάβετε εξώδικο ή αγωγή, προωθήστε το αμέσως. Οι δικαστικές προθεσμίες τρέχουν.",
                en: "If you receive a legal notice, forward it at once. Court deadlines keep running.",
            },
        ],
        keep: [
            PHOTOS,
            { el: "Στοιχεία του τρίτου και των μαρτύρων", en: "Details of the other person and witnesses" },
            { el: "Ό,τι σας έστειλαν γραπτώς", en: "Anything they sent you in writing" },
        ],
        mentions: /αστικη ευθυν|ευθυνη|τριτ(ων|ους|ος)|liability|third.?part/,
        record: "other",
    },
    {
        id: "fraud",
        title: { el: "Διαδικτυακή απάτη", en: "Online fraud" },
        hint: { el: "Χρεώσεις ή πρόσβαση που δεν αναγνωρίζετε", en: "Charges or access you do not recognise" },
        lines: ["cyber"],
        emergency: ["police"],
        emergencyWhen: { el: "Για να καταγγείλετε την απάτη.", en: "To report the fraud." },
        phones: ["insurer"],
        steps: [
            {
                el: "Καλέστε αμέσως την τράπεζά σας για να μπλοκάρει κάρτες και λογαριασμούς.",
                en: "Call your bank at once so they can block cards and accounts.",
            },
            { el: "Αλλάξτε κωδικούς από άλλη συσκευή.", en: "Change your passwords from another device." },
            {
                el: "Κρατήστε στιγμιότυπα οθόνης, μηνύματα και κινήσεις λογαριασμού.",
                en: "Keep screenshots, messages and account statements.",
            },
            {
                el: "Κάντε καταγγελία στην αστυνομία και ενημερώστε την ασφαλιστική.",
                en: "Report it to the police and tell your insurer.",
            },
        ],
        keep: [
            { el: "Στιγμιότυπα οθόνης και μηνύματα", en: "Screenshots and messages" },
            { el: "Κινήσεις λογαριασμού", en: "Account statements" },
            POLICE_REPORT,
        ],
        mentions: /κυβερνο|απατη|διαδικτυ|δεδομεν|cyber|fraud|online|identity/,
        record: "other",
    },
    {
        id: "belongings",
        title: { el: "Συσκευή, ποδήλατο ή αντικείμενο", en: "Device, bicycle or belongings" },
        hint: { el: "Κλοπή, πτώση ή σπάσιμο", en: "Stolen, dropped or broken" },
        lines: ["gadget", "bicycle", "fine_art"],
        emergency: [],
        phones: ["insurer"],
        steps: [
            {
                el: "Αν πρόκειται για κλοπή, δηλώστε την στην αστυνομία και ζητήστε αντίγραφο.",
                en: "If it was stolen, report it to the police and ask for a copy.",
            },
            { el: "Φωτογραφίστε τη ζημιά πριν από την επισκευή.", en: "Photograph the damage before any repair." },
            {
                el: "Ενημερώστε την ασφαλιστική πριν επισκευάσετε ή αντικαταστήσετε.",
                en: "Tell your insurer before you repair or replace it.",
            },
        ],
        keep: [PHOTOS, { el: "Απόδειξη αγοράς ή αριθμό σειράς", en: "Proof of purchase or the serial number" }, POLICE_REPORT],
        mentions: /κλοπ|θραυσ|ζημι|πτωσ|theft|breakage|damage|drop/,
        record: "property",
    },
    {
        id: "loss-of-life",
        title: { el: "Απώλεια ζωής", en: "A death" },
        hint: { el: "Τι χρειάζεται ο δικαιούχος", en: "What the beneficiary needs" },
        lines: ["life", "group_life", "personal_accident"],
        notLines: ["income_protection", "disability"],
        emergency: [],
        phones: ["insurer"],
        steps: [
            {
                el: "Δεν χρειάζεται να γίνουν όλα σήμερα. Ζητήστε από κάποιον κοντινό σας να βοηθήσει με τα έγγραφα.",
                en: "It does not all have to happen today. Ask someone close to you to help with the paperwork.",
            },
            {
                el: "Επικοινωνήστε με την ασφαλιστική ή τον ασφαλιστή και δώστε τον αριθμό ασφαλιστηρίου.",
                en: "Contact the insurer or the advisor and give them the policy number.",
            },
            {
                el: "Ρωτήστε ποια έγγραφα χρειάζονται και αν υπάρχει προθεσμία. Συνήθως ζητούνται ληξιαρχική πράξη και ταυτότητα του δικαιούχου.",
                en: "Ask which documents they need and whether there is a deadline. They usually ask for the death certificate and the beneficiary's ID.",
            },
        ],
        keep: [
            { el: "Ληξιαρχική πράξη θανάτου", en: "The death certificate" },
            { el: "Ταυτότητα του δικαιούχου", en: "The beneficiary's ID" },
            { el: "Το ασφαλιστήριο", en: "The policy" },
        ],
        mentions: /θανατ|απωλεια ζωης|death/,
        record: "other",
    },
]

export function findIncident(id: string | null | undefined): Incident | null {
    return INCIDENTS.find((incident) => incident.id === id) ?? null
}
