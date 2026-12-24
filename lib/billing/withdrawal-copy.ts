export const withdrawalCopy = {
    el: {
        open: "Πατήστε εδώ για υπαναχώρηση",
        note: "Αφορά τη συνδρομή στο PolicyWallet. Τα ασφαλιστήριά σας δεν επηρεάζονται. Η διακοπή της αυτόματης ανανέωσης είναι ξεχωριστή επιλογή.",
        noContract: "Δεν βρήκαμε συνδρομή που αγοράστηκε από τον ιστότοπο με αυτόν τον λογαριασμό. Για υπαναχώρηση επικοινωνήστε στο",
        name: "Ονοματεπώνυμο",
        contract: "Συνδρομή",
        email: "Email για τη βεβαίωση",
        review: "Έλεγχος δήλωσης",
        statement: "Δηλώνω ότι υπαναχωρώ από την παρακάτω σύμβαση συνδρομής στο PolicyWallet.",
        confirm: "Επιβεβαίωση υπαναχώρησης",
        edit: "Διόρθωση στοιχείων",
        notice: "Η δήλωση θα σταλεί στην υποστήριξη του PolicyWallet. Θα λάβετε βεβαίωση παραλαβής. Τυχόν επιστροφή χρημάτων εξετάζεται χωριστά.",
        receipt: "Βεβαίωση παραλαβής υπαναχώρησης",
        time: "Χρόνος υποβολής",
        save: "Αποθήκευση βεβαίωσης",
        sent: "Η δήλωση καταχωρίστηκε και η βεβαίωση στάλθηκε στο email σας.",
        recorded: "Η δήλωση καταχωρίστηκε. Αποθηκεύστε τη βεβαίωση εδώ. Δεν επιβεβαιώθηκε η αποστολή email.",
        pending: "Η δήλωση καταχωρίστηκε. Για την παρακολούθησή της, στείλτε τη βεβαίωση στην υποστήριξη.",
        renewalOn: "Εξετάζουμε τη δήλωσή σας. Ως τότε η αυτόματη ανανέωση παραμένει ενεργή. Μπορείτε να τη διακόψετε εσείς τώρα.",
        renewalLink: "Διακοπή αυτόματης ανανέωσης",
        failed: "Δεν μπορέσαμε να επιβεβαιώσουμε την υποβολή. Δοκιμάστε ξανά ή στείλτε τη δήλωσή σας στο",
    },
    en: {
        open: "Withdraw from contract here",
        note: "This concerns your PolicyWallet subscription. Your insurance policies are unaffected. Stopping automatic renewal is a separate choice.",
        noContract: "We found no website subscription on this account. To submit a withdrawal, email",
        name: "Full name",
        contract: "Subscription",
        email: "Email for your receipt",
        review: "Review declaration",
        statement: "I withdraw from the following PolicyWallet subscription contract.",
        confirm: "Confirm withdrawal",
        edit: "Edit details",
        notice: "Your declaration will go to PolicyWallet support. You will receive a receipt. Any refund is reviewed separately.",
        receipt: "Receipt of withdrawal",
        time: "Submitted at",
        save: "Save receipt",
        sent: "Your declaration was recorded and a receipt was sent to your email.",
        recorded: "Your declaration was recorded. Save your receipt here. Email delivery could not be confirmed.",
        pending: "Your declaration was recorded. Please forward the receipt to support for follow-up.",
        renewalOn: "We are reviewing your declaration. Until then automatic renewal stays on. You can stop it yourself now.",
        renewalLink: "Stop automatic renewal",
        failed: "We could not confirm submission. Please try again or email your declaration to",
    },
} as const

export type WithdrawalContract = { id: string; plan: string; started: string }
export type WithdrawalDetails = { contracts: WithdrawalContract[]; name: string; email: string }

export function describeContract(contract: WithdrawalContract, language: "el" | "en") {
    const date = new Intl.DateTimeFormat(language === "el" ? "el-GR" : "en-GB", {
        timeZone: "Europe/Athens", dateStyle: "medium",
    }).format(new Date(contract.started))
    return `${contract.plan} · ${date} · ${contract.id}`
}
