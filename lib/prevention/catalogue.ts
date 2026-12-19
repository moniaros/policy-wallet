import type { AttentionAreaId } from '@/lib/protection/domains'
import type { Localized, PreventionItem, PreventionPolicy } from './types'

/** Authored actions, versioned separately from model-extracted benefits. No health score or examination schedule. */
export const ACTION_VERSION = '2026-10-02.1'
const reasons = {
    'move': { en: 'A time you choose makes it easier to follow through.', el: 'Η ώρα που επιλέγετε βοηθά να εντάξετε τη δραστηριότητα στην καθημερινότητά σας.' },
    'vehicle-service': { en: 'Keep your service history current and leave time to book the garage.', el: 'Έτσι διατηρείτε ενημερωμένο το ιστορικό και έχετε χρόνο να κλείσετε ραντεβού.' },
    'vehicle-inspection': { en: 'The inspection date can differ from your insurance renewal.', el: 'Η ημερομηνία του ΚΤΕΟ μπορεί να διαφέρει από την ανανέωση του ασφαλιστηρίου.' },
    'home-water': { en: 'A dated record can help explain when you first noticed the problem.', el: 'Η καταγραφή βοηθά να θυμάστε πότε είδατε τα πρώτα σημάδια.' },
    'home-value': { en: 'The amount on your schedule may predate the work.', el: 'Η ασφαλισμένη αξία μπορεί να έχει οριστεί πριν από τις εργασίες.' },
    'road-tax': { en: 'Keep the payment date separate from your premium schedule.', el: 'Ξεχωρίστε την προθεσμία πληρωμής από τις δόσεις των ασφαλίστρων.' },
    'replacement': { en: 'Allow time to compare quotes and plan the expense.', el: 'Έχετε χρόνο να συγκρίνετε προσφορές και να υπολογίσετε το κόστος.' },
    'heating': { en: 'Keep the service receipt with your maintenance records for future reference.', el: 'Κρατήστε την απόδειξη για να βρίσκετε εύκολα το ιστορικό συντήρησης.' },
    'tyres': { en: 'A reminder keeps the pressure check separate from the replacement decision.', el: 'Η υπενθύμιση ξεχωρίζει τον έλεγχο πίεσης από την απόφαση για αντικατάσταση.' },
    'alarms': { en: 'Agree who will check each alarm so none is overlooked.', el: 'Συμφωνήστε ποιος ελέγχει κάθε ανιχνευτή ώστε να μη μείνει κάποιος χωρίς έλεγχο.' },
    'season': { en: 'A seasonal review lets you group work into fewer visits.', el: 'Με τον εποχικό έλεγχο μπορείτε να συνδυάσετε εργασίες σε λιγότερες επισκέψεις.' },
    'roadside': { en: 'Check which vehicles and locations the service includes.', el: 'Δείτε ποια οχήματα και ποιες περιοχές περιλαμβάνει η υπηρεσία.' },
    'renewal': { en: 'A lower price can come with different terms.', el: 'Μια χαμηλότερη τιμή μπορεί να συνοδεύεται από διαφορετικούς όρους.' },
    'mfa': { en: 'Choose a priority account and keep track of the change.', el: 'Επιλέξτε έναν σημαντικό λογαριασμό για να παρακολουθείτε την αλλαγή.' },
    'prepare': { en: 'Have the correct contact ready if you need to report a problem.', el: 'Έτσι θα ξέρετε πού να απευθυνθείτε αν προκύψει πρόβλημα.' },
} satisfies Record<string, Localized>

interface Action { id: keyof typeof reasons; branch?: string; domains: AttentionAreaId[]; kind: 'action' | 'preparation'; title: Localized; description: Localized; reference?: { title: string; url: string } }
export const PREVENTION_ACTIONS: readonly Action[] = [
    { id: 'move', domains: ['health'], kind: 'action', title: { el: 'Χώρος για λίγη κίνηση', en: 'Make room for movement' }, description: { el: 'Επιλέξτε μια μικρή δραστηριότητα που σας είναι άνετη και μια στιγμή της εβδομάδας για να την κάνετε.', en: 'Choose a small activity you feel comfortable with and a moment this week for it.' }, reference: { title: 'WHO · Physical activity', url: 'https://www.who.int/news-room/fact-sheets/detail/physical-activity' } },
    { id: 'vehicle-service', branch: 'motor', domains: ['mobility'], kind: 'action',
        title: { el: 'Επόμενο σέρβις οχήματος', en: 'Plan the next vehicle service' },
        description: { el: 'Ελέγξτε το βιβλίο συντήρησης ή ρωτήστε το συνεργείο για το επόμενο σέρβις. Ορίστε υπενθύμιση για να κλείσετε ραντεβού.', en: 'Check the service record or ask your garage when the next service is due. Set a reminder to book it.' } },
    { id: 'vehicle-inspection', branch: 'motor', domains: ['mobility'], kind: 'action',
        title: { el: 'Ημερομηνία ελέγχου ΚΤΕΟ', en: 'Check the vehicle inspection date' },
        description: { el: 'Βρείτε την επόμενη ημερομηνία στο δελτίο ΚΤΕΟ και επιλέξτε πότε θέλετε να τη θυμηθείτε.', en: 'Find the next date on the vehicle inspection record (KTEO) and choose when to be reminded.' } },
    { id: 'home-water', branch: 'home', domains: ['residence', 'property'], kind: 'action',
        title: { el: 'Έλεγχος για διαρροές νερού', en: 'Plan a home leak check' },
        description: { el: 'Σημειώστε τυχόν ενδείξεις υγρασίας ή διαρροής και προγραμματίστε έλεγχο με τεχνικό, αν χρειάζεται.', en: 'Note any signs of damp or leaks and arrange a professional inspection if needed.' } },
    { id: 'home-value', branch: 'home', domains: ['residence', 'property'], kind: 'preparation',
        title: { el: 'Αλλαγές στην κατοικία', en: 'Review changes to your home' },
        description: { el: 'Αν κάνατε ανακαίνιση, ρωτήστε τον ασφαλιστή σας αν χρειάζεται ενημέρωση της ασφαλισμένης αξίας.', en: 'If you renovated, ask your insurer whether the insured value needs updating.' } },
    { id: 'road-tax', branch: 'motor', domains: ['mobility'], kind: 'preparation',
        title: { el: 'Τέλη κυκλοφορίας', en: 'Review road tax' },
        description: { el: 'Ελέγξτε το ειδοποιητήριο για το όχημά σας και επιλέξτε πότε θέλετε υπενθύμιση.', en: 'Check the date on your vehicle’s notice and choose when to be reminded.' } },
    { id: 'replacement', branch: 'motor', domains: ['mobility'], kind: 'action',
        title: { el: 'Αντικατάσταση ελαστικών', en: 'Review tyre replacement' },
        description: { el: 'Σημειώστε τον επόμενο έλεγχο με το συνεργείο σας.', en: 'Choose a date to review wear and replacement with your garage.' } },
    { id: 'heating', branch: 'home', domains: ['residence','property'], kind: 'action',
        title: { el: 'Εποχική συντήρηση θέρμανσης', en: 'Seasonal heating service' },
        description: { el: 'Πριν από τον χειμώνα, ελέγξτε την τελευταία συντήρηση και επιλέξτε ημερομηνία για υπενθύμιση.', en: 'Before winter, check your last service record and choose a reminder date.' } },
    { id: 'tyres', branch: 'motor', domains: ['mobility'], kind: 'action', title: { el: 'Έλεγχος πίεσης ελαστικών', en: 'Check tyre pressure' }, description: { el: 'Βρείτε τη σωστή πίεση στο εγχειρίδιο ή στην ετικέτα του οχήματος και επιλέξτε πότε θα ελέγξετε τα κρύα ελαστικά.', en: 'Find the recommended pressure in the vehicle manual or label, then choose when to check the cold tyres.' }, reference: { title: 'NHTSA · Tire safety', url: 'https://www.nhtsa.gov/vehicle-safety/tires' } },
    { id: 'alarms', branch: 'home', domains: ['residence', 'property'], kind: 'action', title: { el: 'Έλεγχος ανιχνευτή καπνού', en: 'Check a smoke alarm' }, description: { el: 'Εντοπίστε τον ανιχνευτή και τις οδηγίες δοκιμής του κατασκευαστή. Σε κοινόχρηστο σύστημα, συνεννοηθείτε με τον υπεύθυνο.', en: 'Locate the alarm and its manufacturer’s testing instructions. For a shared system, coordinate with the person responsible.' }, reference: { title: 'London Fire Brigade · Smoke alarms', url: 'https://www.london-fire.gov.uk/safety/the-home/smoke-alarms-and-heat-alarms' } },
    { id: 'season', branch: 'home', domains: ['residence','property'], kind: 'action',
        title: { el: 'Εποχική συντήρηση κατοικίας', en: 'Review seasonal home maintenance' },
        description: { el: 'Δείτε τις εκκρεμότητες από την προηγούμενη εποχή και κλείστε εγκαίρως τις εργασίες που χρειάζονται.', en: 'Check outstanding work from last season and book any repairs before the next change of weather.' } },
    { id: 'roadside', branch: 'motor', domains: ['mobility'], kind: 'preparation',
        title: { el: 'Έλεγχος οδικής βοήθειας', en: 'Check roadside assistance' },
        description: { el: 'Για να γνωρίζετε ποιον να καλέσετε σε βλάβη, ελέγξτε αν έχετε οδική βοήθεια και κρατήστε τον επιβεβαιωμένο αριθμό.', en: 'So you know whom to call after a breakdown, check whether you have roadside cover and save the verified number.' } },
    { id: 'renewal', branch: 'motor', domains: ['mobility'], kind: 'preparation',
        title: { el: 'Προετοιμασία ανανέωσης οχήματος', en: 'Prepare for your motor renewal' },
        description: { el: 'Συγκρίνετε ασφάλιστρα, απαλλαγές και οδηγούς με την τρέχουσα περίοδο για να εντοπίσετε αλλαγές πριν αποφασίσετε.', en: 'Compare the premium, excess and listed drivers with this term to spot changes before deciding.' } },
    { id: 'mfa', branch: 'cyber', domains: ['lifestyle', 'work'], kind: 'action', title: { el: 'Πρόσθετη ασφάλεια σε έναν λογαριασμό', en: 'Add security to one account' }, description: { el: 'Ανοίξτε τις ρυθμίσεις ασφάλειας ενός λογαριασμού και δείτε πώς ενεργοποιείται η επαλήθευση δύο παραγόντων.', en: 'Open one account’s security settings and find how to enable multifactor authentication.' }, reference: { title: 'CISA · Turn on MFA', url: 'https://www.cisa.gov/secure-our-world/turn-mfa' } },
    { id: 'prepare', domains: ['household', 'income', 'debt', 'retirement', 'work', 'lifestyle', 'mobility', 'residence', 'property', 'health'], kind: 'preparation', title: { el: 'Βρείτε τη διαδικασία επικοινωνίας', en: 'Find the contact procedure' }, description: { el: 'Ανοίξτε το ασφαλιστήριο και εντοπίστε πού απευθύνεστε για διευκρινίσεις ή βοήθεια. Αποθηκεύστε μόνο στοιχεία που επιβεβαιώσατε.', en: 'Open the policy and locate the contact for questions or assistance. Save only details you have confirmed.' }, reference: { title: 'NICE · Goals and planning', url: 'https://www.nice.org.uk/guidance/ph49/chapter/Recommendations' } },
]
export function actionsForPolicy(policy: PreventionPolicy): PreventionItem[] {
    if (policy.historical || policy.upcoming || policy.sourceChanged) return []
    const requirements = policy.requirements ?? []
    const roadside = policy.items.some(i => i.rules?.code === 'roadside_assistance' || /roadside|οδικ[ήη] βο[ήη]θει/i.test(i.title.en + ' ' + i.title.el))
    const suggestions = PREVENTION_ACTIONS.filter(a => !(roadside && a.id === 'roadside') && (!a.branch || a.branch === policy.branch) && a.domains.some(d => policy.domains.includes(d))).map((a): PreventionItem => ({
        ...(a.id === 'renewal' ? { origin: 'renewal' as const } : {}),
        id: `action:${policy.id}:${a.id}`, policyId: policy.id, kind: a.kind, title: a.title, description: a.description, reason: reasons[a.id],
        domains: a.domains.filter(d => policy.domains.includes(d)), state: 'documented', sourceVersion: a.id === 'renewal' ? ACTION_VERSION + ':' + policy.expires : ACTION_VERSION,
        healthRelated: a.id === 'move', terms: [], documentId: null, runId: null, extractedAt: null, reference: a.reference,
    }))
    return [...requirements, ...suggestions]
}
