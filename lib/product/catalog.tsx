import type { LucideIcon } from "lucide-react"
import {
    Briefcase,
    Car,
    Gavel,
    Gem,
    Heart,
    HeartHandshake,
    Home,
    PawPrint,
    PiggyBank,
    Plane,
    Sailboat,
    Scale,
    ShieldCheck,
    TrendingUp,
    Umbrella,
    Users,
} from "lucide-react"

export interface ProductCategory {
    id: string
    href: string
    icon: LucideIcon
    labelEl: string
    labelEn: string
    tagEl: string
    tagEn: string
    headlineEl: string
    headlineEn: string
    descEl: string
    descEn: string
    surface: string
    border: string
    tagBg: string
}

export const productCategories = [
    {
        id: "motor",
        href: "/product/motor",
        icon: Car,
        labelEl: "Αυτοκίνητο",
        labelEn: "Motor",
        tagEl: "Οχήματα",
        tagEn: "Vehicles",
        // "Market value tracking" would imply an external price feed. The
        // real capability: we surface what the policy would pay; the reader
        // compares it with what the car is worth.
        headlineEl: "Τι θα πλήρωνε το ασφαλιστήριο — και πού ισχύει η οδική βοήθεια.",
        headlineEn: "What the policy would pay — and where roadside assistance applies.",
        descEl: "Δείτε τις καλύψεις, τα ποσά και τη συμμετοχή σας σε ζημιά. Η αποζημίωση εξαρτάται από τους όρους και το περιστατικό.",
        descEn: "See the cover, limits and your share of a claim. Payment depends on the terms and the circumstances.",
        surface: "bg-[#DCEBDA]",
        border: "border-[#A7F3D0]",
        tagBg: "bg-[#F0FDF4] text-[#166534] dark:bg-[#29685B]/25 dark:text-brand-accent",
    },
    {
        id: "property",
        href: "/product/property",
        icon: Home,
        labelEl: "Κατοικία",
        labelEn: "Property",
        tagEl: "Περιουσία",
        tagEn: "Real estate",
        headlineEl: "Κόστος ανακατασκευής και έκπτωση ΕΝΦΙΑ, με μια ματιά.",
        headlineEn: "Rebuild cost and the ENFIA tax discount, at a glance.",
        // The underinsurance finding is a Family output and compares two figures
        // the policy document itself states (insured_value_below_rebuild_cost) —
        // so the copy names the plan and says what is compared, not a fact about
        // the house.
        descEl: "Με το Family, συγκρίνουμε το ασφαλισμένο κεφάλαιο με το κόστος ανακατασκευής που αναφέρει το ίδιο το ασφαλιστήριο.",
        descEn: "With Family, we compare the sum insured with the rebuild cost that the policy itself states.",
        surface: "bg-[#DCEBDA]",
        border: "border-[#A7F3D0]",
        tagBg: "bg-[#F0FDF4] text-[#166534] dark:bg-[#29685B]/25 dark:text-brand-accent",
    },
    {
        id: "health",
        href: "/product/health",
        icon: Heart,
        labelEl: "Υγεία",
        labelEn: "Health",
        tagEl: "Ζωή & Υγεία",
        tagEn: "Life & Health",
        headlineEl: "Πόσα πληρώνετε από την τσέπη σας και πού χρεώνεται απευθείας.",
        headlineEn: "What you pay out of pocket and where the hospital bills the insurer directly.",
        descEl: "Βρείτε όρια, εξαιρέσεις και το μέρος των εξόδων που πληρώνετε εσείς. Ζητήστε επιβεβαίωση πριν από προγραμματισμένη νοσηλεία.",
        descEn: "Find limits, exclusions and your share of expenses. Seek confirmation before planned hospital treatment.",
        surface: "bg-[#DCEBDA]",
        border: "border-[#A7F3D0]",
        tagBg: "bg-[#F0FDF4] text-[#166534] dark:bg-[#29685B]/25 dark:text-brand-accent",
    },
    {
        id: "cyber",
        href: "/product/cyber",
        icon: ShieldCheck,
        labelEl: "Κυβερνοασφάλεια",
        labelEn: "Cyber",
        tagEl: "Ψηφιακή Ασφάλεια",
        tagEn: "Digital security",
        headlineEl: "Κάλυψη για ransomware και για τη διακοπή της δουλειάς σας.",
        headlineEn: "Cover for ransomware and for your work coming to a stop.",
        // The incident response team belongs to the insurer, not to us — the
        // copy says what the policy provides, not what we provide.
        descEl: "Δείτε τι προβλέπει το ασφαλιστήριό σας για την ώρα της επίθεσης — χωρίς ψάξιμο σε παλιά έγγραφα.",
        descEn: "See what your policy provides for the moment of an attack — no digging through old documents.",
        surface: "bg-white",
        border: "border-[#E2E8F0]",
        tagBg: "bg-[#F1F5F9] text-[#475569]",
    },
    {
        id: "liability",
        href: "/product/liability",
        icon: Scale,
        labelEl: "Αστική Ευθύνη",
        labelEn: "Liability",
        tagEl: "Τρίτοι",
        tagEn: "Third parties",
        headlineEl: "Ζημιές σε τρίτους — και έλεγχος για διπλή κάλυψη.",
        headlineEn: "Third-party damage — with a double-coverage check.",
        // Duplicate-cover detection is UNGATED (every plan) — see plan-gating-parity.test.ts.
        descEl: "Δείτε μαζί την ομαδική και την ατομική σας ασφάλιση και ρωτήστε πώς συνδυάζονται οι παροχές τους.",
        descEn: "Review group and individual insurance together and ask how their benefits work together.",
        surface: "bg-[#DCEBDA]",
        border: "border-[#A7F3D0]",
        tagBg: "bg-[#F0FDF4] text-[#166534] dark:bg-[#29685B]/25 dark:text-brand-accent",
    },
    {
        id: "legal-expenses",
        href: "/product/legal-expenses",
        icon: Gavel,
        labelEl: "Νομική Προστασία",
        labelEn: "Legal Expenses",
        tagEl: "Νομικά",
        tagEn: "Legal",
        headlineEl: "Δικηγόροι και δικαστήρια: τι πληρώνει το ασφαλιστήριο.",
        headlineEn: "Lawyers and courts: what your policy pays for.",
        descEl: "Τροχαία, εργασιακές και καταναλωτικές διαφορές. Δείτε ποιες υποθέσεις καλύπτονται και ποιες εξαιρούνται.",
        descEn: "Traffic, employment and consumer disputes. See which cases are covered and which are excluded.",
        surface: "bg-[#DCEBDA]",
        border: "border-[#A7F3D0]",
        tagBg: "bg-[#F0FDF4] text-[#166534] dark:bg-[#29685B]/25 dark:text-brand-accent",
    },
    {
        id: "group-health",
        href: "/product/group-health",
        icon: Users,
        labelEl: "Ομαδική Υγεία",
        labelEn: "Group Health",
        tagEl: "Εταιρικό",
        tagEn: "Corporate",
        headlineEl: "Συντονισμός εταιρικών παροχών με ατομική κάλυψη.",
        headlineEn: "Coordinate corporate benefits with personal coverage.",
        descEl: "Παρόμοιες καλύψεις δεν σημαίνουν πάντα περιττό κόστος. Ελέγξτε πώς συνδυάζονται οι παροχές πριν αλλάξετε κάτι.",
        descEn: "Similar cover does not always mean unnecessary cost. Check how benefits work together before making changes.",
        surface: "bg-white",
        border: "border-[#E2E8F0]",
        tagBg: "bg-[#F1F5F9] text-[#475569]",
    },
    {
        id: "group-life",
        href: "/product/group-life",
        icon: Umbrella,
        labelEl: "Ομαδική Ζωή",
        labelEn: "Group Life",
        tagEl: "Εταιρικό",
        tagEn: "Corporate",
        headlineEl: "Κεφάλαιο ζωής και ανικανότητας για κάθε εργαζόμενο.",
        headlineEn: "Life and disability capital for every employee.",
        descEl: "Η παροχή που ολοκληρώνει το πακέτο δίπλα στην ομαδική υγεία και σύνταξη. Δείτε ποιος καλύπτεται και με πόσα.",
        descEn: "The benefit that completes the package next to group health and pension. See who is covered and for how much.",
        surface: "bg-white",
        border: "border-[#E2E8F0]",
        tagBg: "bg-[#F1F5F9] text-[#475569]",
    },
    {
        id: "group-pension",
        href: "/product/group-pension",
        icon: TrendingUp,
        labelEl: "Ομαδική Σύνταξη",
        labelEn: "Group Pension",
        tagEl: "Συνταξιοδότηση",
        tagEn: "Retirement",
        // "When to retire" would be retirement ADVICE — the regulated line
        // this product does not cross. The card states what the page shows:
        // document facts about leaving, amounts built up, and tax relief.
        headlineEl: "Εισφορές, εργοδοτική συμμετοχή και φορολογικές εκπτώσεις, καθαρά.",
        headlineEn: "Contributions, employer match and tax deductions, made clear.",
        descEl: "Ξέρετε τι ισχύει όταν αποχωρήσετε, πόσα έχετε συγκεντρώσει και τι φορολογικές εκπτώσεις σας ανήκουν.",
        descEn: "Know what happens when you leave, how much you have built up, and what tax deductions you are entitled to.",
        surface: "bg-white",
        border: "border-[#E2E8F0]",
        tagBg: "bg-[#F1F5F9] text-[#475569]",
    },
    {
        id: "life",
        href: "/product/life",
        icon: HeartHandshake,
        labelEl: "Ζωή",
        labelEn: "Life",
        tagEl: "Οικογένεια",
        tagEn: "Family",
        headlineEl: "Κεφάλαιο κάλυψης, σοβαρές ασθένειες και προστασία δανείου.",
        headlineEn: "Cover amount, serious illness and mortgage protection.",
        descEl: "Δείτε τι αναφέρει το ασφαλιστήριο ζωής: κεφάλαιο, καλύψεις και εξαιρέσεις. Αν επαρκούν για την οικογένεια και το στεγαστικό σας, το συζητάτε με τον ασφαλιστή σας.",
        descEn: "See what your life policy states: capital, covers and exclusions. Whether they are enough for your family and your mortgage is something to discuss with your insurance agent.",
        surface: "bg-[#DCEBDA]",
        border: "border-[#A7F3D0]",
        tagBg: "bg-[#F0FDF4] text-[#166534] dark:bg-[#29685B]/25 dark:text-brand-accent",
    },
    {
        id: "travel",
        href: "/product/travel",
        icon: Plane,
        labelEl: "Ταξιδιωτική",
        labelEn: "Travel",
        tagEl: "Ταξίδια",
        tagEn: "Trips",
        headlineEl: "Ιατρικά έκτακτα, ακύρωση ταξιδιού και όρια για Σένγκεν.",
        headlineEn: "Emergency medical abroad, trip cancellation and Schengen limits.",
        descEl: "Δείτε τι καλύπτει το ταξιδιωτικό σας ασφαλιστήριο και ποια όρια αναφέρει, πριν φύγετε και όχι στο ταμείο του νοσοκομείου.",
        descEn: "See what your travel policy covers and which limits it states, before you fly and not at a foreign hospital.",
        surface: "bg-[#DCEBDA]",
        border: "border-[#A7F3D0]",
        tagBg: "bg-[#F0FDF4] text-[#166534] dark:bg-[#29685B]/25 dark:text-brand-accent",
    },
    {
        id: "pension",
        href: "/product/pension",
        icon: PiggyBank,
        labelEl: "Σύνταξη & Αποταμίευση",
        labelEn: "Pension & Savings",
        tagEl: "Μέλλον",
        tagEn: "Future",
        headlineEl: "Εισφορές, ωρίμανση και όροι εξαγοράς χωρίς ψιλά γράμματα.",
        headlineEn: "Contributions, maturity and surrender terms without fine print.",
        descEl: "Καταλάβετε τι έχετε συμφωνήσει: εφάπαξ ή σύνταξη, εγγυημένο σκέλος και τι χάνετε αν εξαγοράσετε νωρίς.",
        descEn: "Understand what you signed: lump sum or annuity, guaranteed component, and what an early surrender costs you.",
        surface: "bg-[#DCEBDA]",
        border: "border-[#A7F3D0]",
        tagBg: "bg-[#F0FDF4] text-[#166534] dark:bg-[#29685B]/25 dark:text-brand-accent",
    },
    {
        id: "boat",
        href: "/product/boat",
        icon: Sailboat,
        labelEl: "Σκάφος",
        labelEn: "Boat",
        tagEl: "Θάλασσα",
        tagEn: "Marine",
        headlineEl: "Αστική ευθύνη και κάλυψη σκάφους & μηχανής.",
        headlineEn: "Liability plus hull & machinery coverage.",
        // The sentence «Η αστική ευθύνη είναι υποχρεωτική στα ελληνικά ύδατα» is REMOVED
        // (PW-CONTENT-02 H-024): no official source was found. Reinstate only with the
        // specific article of ν. 4926/2022 (ΦΕΚ Α' 82/20.4.2022) cited from the official
        // text, worded to the law's actual scope (vessel type and length).
        descEl: "Δείτε τι καλύπτει το ασφαλιστήριο του σκάφους σας πριν λύσετε κάβους.",
        descEn: "See what your boat's policy covers before you cast off.",
        surface: "bg-[#DCEBDA]",
        border: "border-[#A7F3D0]",
        tagBg: "bg-[#F0FDF4] text-[#166534] dark:bg-[#29685B]/25 dark:text-brand-accent",
    },
    {
        // Added with the insurance intelligence expansion: fine art is the one
        // genuinely NEW consumer line it introduced (scheduled items at agreed
        // values). The capability claims below stay inside what shipped — we
        // read the schedule, the values and the security conditions; we do not
        // value anything.
        id: "fine-art",
        href: "/product/fine-art",
        icon: Gem,
        labelEl: "Έργα Τέχνης & Τιμαλφή",
        labelEn: "Fine Art & Valuables",
        tagEl: "Συλλογές",
        tagEn: "Collections",
        headlineEl: "Κάθε έργο με τη δική του αξία — και τους όρους που την κρατούν σε ισχύ.",
        headlineEn: "Each piece at its own value — and the conditions that keep it in force.",
        descEl: "Διαβάζουμε την κατάσταση αντικειμένων, τις συμφωνημένες αξίες και τους όρους ασφαλείας — όπως τον συναγερμό που το ασφαλιστήριο θεωρεί δεδομένο.",
        descEn: "We read the schedule of items, the agreed values and the security conditions — like the alarm your policy takes for granted.",
        surface: "bg-white",
        border: "border-[#E2E8F0]",
        tagBg: "bg-[#F1F5F9] text-[#475569]",
    },
    {
        id: "business",
        href: "/product/business",
        icon: Briefcase,
        labelEl: "Επιχείρηση",
        labelEn: "Business",
        tagEl: "Επαγγελματικό",
        tagEn: "Commercial",
        headlineEl: "Στέγη, εξοπλισμός, διακοπή εργασιών και ευθύνες μαζί.",
        headlineEn: "Premises, equipment, interruption and liabilities in one view.",
        descEl: "Το πολυασφαλιστήριο της επιχείρησής σας έχει πολλά σκέλη. Δείτε ποια σκέλη αναφέρει το ασφαλιστήριο, σε μία εικόνα.",
        descEn: "A business multi-risk policy has many sections. See which sections the policy lists, at a glance.",
        surface: "bg-white",
        border: "border-[#E2E8F0]",
        tagBg: "bg-[#F1F5F9] text-[#475569]",
    },
    {
        id: "pet",
        href: "/product/pet",
        icon: PawPrint,
        labelEl: "Κατοικίδια",
        labelEn: "Pet",
        tagEl: "Ζώα Συντροφιάς",
        tagEn: "Companion animals",
        headlineEl: "Καλύπτεται η λεϊσμανίαση; Και ποιες παθήσεις εξαιρούνται;",
        headlineEn: "Is leishmaniasis covered? And which conditions are excluded?",
        descEl: "Δείτε τι αναφέρει το ασφαλιστήριο ότι καλύπτεται και τι εξαιρείται, πριν ο κτηνίατρος σας δώσει τον λογαριασμό.",
        descEn: "See what the policy says is covered and what is excluded, before the vet hands you the bill.",
        surface: "bg-[#DCEBDA]",
        border: "border-[#A7F3D0]",
        tagBg: "bg-[#F0FDF4] text-[#166534] dark:bg-[#29685B]/25 dark:text-brand-accent",
    },
] as const satisfies readonly ProductCategory[]

export type ProductCategoryId = (typeof productCategories)[number]["id"]

export function getProductCategory(id: ProductCategoryId) {
    return productCategories.find((category) => category.id === id)
}
