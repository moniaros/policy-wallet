import { BASIC_WHEN, LADDER_LIST } from "@/lib/renewals/reminder-copy"
import { DEFAULT_ENTITLEMENT_LIMITS } from "@/lib/pricing/plan-defaults"

export interface ArticleSection {
    heading?: string;
    text: string;
    image?: string; // Placeholder for future image support
    list?: string[];
    note?: string;
}

export interface Article {
    id: string;
    title: string;
    subtitle: string;
    readTime: string;
    category: string;
    /** Set when an article is for one reader only; without it, everyone sees it. */
    audience?: 'policyholder' | 'agent';
    sections: ArticleSection[];
}


export const helpArticles: Record<string, Record<string, Article>> = {
    en: {
        'agent-add-client': {
            id: 'agent-add-client',
            audience: 'agent',
            title: 'Add a client',
            subtitle: 'From the client\'s details to their first policy.',
            readTime: '2 min',
            category: 'Getting Started',
            sections: [
                {
                    heading: 'Open your clients',
                    text: 'Select Customers and then the button to add a client. Enter their name and email. Without an email you need a valid tax number and a Greek mobile.',
                },
                {
                    heading: 'Add a policy',
                    text: 'Open the client and choose to add a policy. Upload the document and check the details that were read. AI processing needs the client\'s consent.',
                },
                {
                    heading: 'Invite the client',
                    text: 'Adding a client does not contact them. Send the invitation from the client list when you are ready. Messages, document requests and proposals open once they accept.',
                },
            ],
        },
        'agent-renewals': {
            id: 'agent-renewals',
            audience: 'agent',
            title: 'Follow renewals',
            subtitle: 'See what expires, contact the client and record the result.',
            readTime: '2 min',
            category: 'Clients',
            sections: [
                {
                    heading: 'Find what expires',
                    text: 'Open Renewals and choose a period. Policies whose end date has passed are marked as overdue.',
                },
                {
                    heading: 'Record the result',
                    text: 'Choose to record the outcome and say whether the policy was renewed, cancelled or not renewed. The related task closes with it.',
                },
                {
                    heading: 'Your list for the day',
                    text: 'The Action Center gathers renewals, opportunities and your own reminders. Mark each one as done when you finish.',
                },
            ],
        },
        'agent-opportunities': {
            id: 'agent-opportunities',
            audience: 'agent',
            title: 'Work with opportunities',
            subtitle: 'From a finding in a policy to a recorded result.',
            readTime: '2 min',
            category: 'Clients',
            sections: [
                {
                    heading: 'Where they come from',
                    text: 'Opportunities come from findings in the policies you can see and from the scan of your clients\' lines of insurance.',
                },
                {
                    heading: 'Update the status',
                    text: 'Open an opportunity to change its status, add a note and set the next action.',
                },
                {
                    heading: 'What the score means',
                    text: 'The likelihood helps you set an order. It is not a forecast, and it is not calibrated against past results.',
                },
            ],
        },
        'upload-policy': {
            id: 'upload-policy',
            audience: 'policyholder',
            title: 'How to Upload Your First Policy',
            subtitle: 'Add a document and check the details in your wallet.',
            readTime: '4 min',
            category: 'Getting Started',
            sections: [
                {
                    heading: "Choose how to add a policy",
                    text: "In your wallet, select the plus sign beside search. If the wallet is empty, choose document upload or manual entry directly.",
                },
                {
                    heading: "Add the document",
                    text: "Choose a legible PDF or photo. Leave the category on automatic detection if you’re unsure. AI processing needs your consent. Free includes one AI attempt per account. A failed analysis can use it. You can still add the details manually.",
                },
                {
                    heading: "Check the details",
                    text: "The result may appear within a few minutes. Check the insurer, policy number, dates and premium against your document. Use Edit to correct any differences.",
                },
                {
                    heading: "If the file cannot be read",
                    text: "Check for missing pages or blurred text. You can enter the details manually without AI.",
                },
            ]
        },
        'sharing-access': {
            id: 'sharing-access',
            audience: 'policyholder',
            title: 'Sharing Policy Access',
            subtitle: 'Choose who can access your policies.',
            readTime: '2 min',
            category: 'Collaboration',
            sections: [
                {
                    heading: "Who can see your policies",
                    text: "Connecting with an advisor does not automatically share every policy. Review the permissions before giving access.",
                },
                {
                    heading: "Family wallet",
                    text: "Open Family wallet in Settings. Review what members will see before sending an invitation. To keep a policy out of the family wallet, edit the policy and mark it private.",
                },
                {
                    heading: "Share with Advisor",
                    text: "On the advisor page, send an invitation or enter the code you received. Choose a policy to share and review the permissions. You can revoke access from the advisor page.",
                },
            ]
        },
        'premium-features': {
            id: 'premium-features',
            audience: 'policyholder',
            title: 'Understanding Paid Plan Benefits',
            subtitle: 'See what each paid plan adds: more policy storage, and the full AI analysis on Family.',
            readTime: '5 min',
            category: 'Features',
            sections: [
                {
                    heading: 'AI Gap Analysis',
                    text: 'The full AI analysis is on the Family plan. It reads each policy against the checks we have written for its type of insurance and lists findings to review with your insurance advisor.',
                },
                {
                    heading: 'More Policy Storage',
                    text: `The free plan includes ${DEFAULT_ENTITLEMENT_LIMITS.free.policies} policy and one initial AI extraction attempt per account. Plus allows up to ${DEFAULT_ENTITLEMENT_LIMITS.plus.policies} and Family up to ${DEFAULT_ENTITLEMENT_LIMITS.pro.policies} — including past/expired policies for historical review.`,
                },
                {
                    heading: 'Support',
                    text: 'Support is by email, on every plan. For questions about your coverage, the Family plan also lets you ask the AI directly on a policy page and share the policy with your insurance advisor to review it together.',
                }
            ]
        },
        'reset-password': {
            id: 'reset-password',
            title: 'How to Reset Your Password',
            subtitle: 'Regain access to your account securely.',
            readTime: '1 min',
            category: 'Account & Security',
            sections: [
                {
                    heading: 'Forgot Password?',
                    text: 'If you cannot log in, click the "Forgot Password?" link on the sign-in screen. Enter your registered email address.',
                },
                {
                    heading: 'Check Your Email',
                    text: 'We will send a secure, time-sensitive link to your email. Click this link within 30 minutes to set a new password.',
                    note: 'If you do not see the email, check your Spam folder.'
                },
                {
                    heading: 'Change Password from Settings',
                    text: 'If you are already logged in and want to change your password for security reasons, go to "Account" -> "Settings" -> "Security" and select "Change Password".'
                }
            ]
        },
        'notifications': {
            id: 'notifications',
            title: 'Managing Alert Preferences',
            subtitle: 'Customize how and when PolicyWallet contacts you.',
            readTime: '3 min',
            category: 'Settings',
            sections: [
                {
                    heading: 'Notification types',
                    text: 'We send notifications for critical events to keep you protected.',
                    list: [
                        `Renewal reminders — one email ${BASIC_WHEN.en} on the free plan; ${LADDER_LIST.en} on paid plans`,
                        'AI Analysis results'
                    ]
                },
                {
                    heading: 'Customizing Channels',
                    // Three things here were untrue. SMS is not implemented at all —
                    // the preferences route says so in as many words ("not currently
                    // exposed in UI ... preserved for backward compatibility") — and
                    // it was presented as a Premium benefit, i.e. a paid feature that
                    // does not exist. Push is FCM WEB push: there is no mobile app, so
                    // telling people they need one makes them dismiss a channel that
                    // works in their browser. The switches now have their own
                    // route — Settings -> Notifications — so the path names it.
                    text: 'Notifications arrive by email. If you allow them in your browser, you can also receive them as push notifications — no app required. Go to Settings -> Notifications to choose which kinds you want.',
                }
            ]
        },
        'install-pwa': {
            id: 'install-pwa',
            title: 'How to Install the Mobile App',
            subtitle: 'Get PolicyWallet on your home screen for instant access.',
            readTime: '2 min',
            category: 'Mobile App & PWA',
            sections: [
                {
                    heading: 'Progressive Web App (PWA)',
                    text: 'PolicyWallet is a Progressive Web App. This means you can install it directly from your browser without visiting an app store. It works offline and takes up very little space.',
                },
                {
                    heading: 'Installing on iOS (iPhone/iPad)',
                    text: 'Open PolicyWallet in Safari.',
                    list: [
                        'Tap the "Share" button (box with an arrow pointing up)',
                        'Scroll down and tap "Add to Home Screen"',
                        'Tap "Add" in the top right corner'
                    ]
                },
                {
                    heading: 'Installing on Android',
                    text: 'Open PolicyWallet in Chrome.',
                    list: [
                        'Tap the menu icon (three dots) in the top right',
                        'Tap "Install App" or "Add to Home Screen"',
                        'Follow the on-screen prompt'
                    ]
                }
            ]
        },
        'update-payment': {
            id: 'update-payment',
            title: 'Updating Your Payment Method',
            subtitle: 'Securely manage your subscription payment details.',
            readTime: '2 min',
            category: 'Billing & Subscriptions',
            sections: [
                {
                    heading: 'Open the billing page',
                    text: 'Go to Settings -> Plan & billing -> "Open billing page". The button appears once your subscription has started. It opens Stripe\'s secure billing page.',
                },
                {
                    heading: 'Update your card there',
                    text: 'Card details are entered on Stripe\'s page, not in PolicyWallet; we never see your full card number. What you can change on that page depends on how Stripe\'s billing page is set up for the account.',
                },
            ]
        }
    },
    el: {
        'agent-add-client': {
            id: 'agent-add-client',
            audience: 'agent',
            title: 'Προσθήκη πελάτη',
            subtitle: 'Από τα στοιχεία του πελάτη έως το πρώτο ασφαλιστήριο.',
            readTime: '2 λεπτά',
            category: 'Ξεκινώντας',
            sections: [
                {
                    heading: 'Ανοίξτε τους πελάτες σας',
                    text: 'Επιλέξτε «Πελάτες» και μετά το κουμπί προσθήκης. Συμπληρώστε όνομα και email. Χωρίς email χρειάζεται έγκυρο ΑΦΜ και ελληνικό κινητό.',
                },
                {
                    heading: 'Προσθέστε ασφαλιστήριο',
                    text: 'Ανοίξτε τον πελάτη και επιλέξτε προσθήκη ασφαλιστηρίου. Ανεβάστε το έγγραφο και ελέγξτε τα στοιχεία που διαβάστηκαν. Η επεξεργασία με AI χρειάζεται τη συγκατάθεση του πελάτη.',
                },
                {
                    heading: 'Προσκαλέστε τον πελάτη',
                    text: 'Η προσθήκη δεν στέλνει μήνυμα στον πελάτη. Στείλτε την πρόσκληση από τη λίστα πελατών όταν είστε έτοιμοι. Τα μηνύματα, τα αιτήματα εγγράφων και οι προτάσεις ανοίγουν μόλις τη δεχτεί.',
                },
            ],
        },
        'agent-renewals': {
            id: 'agent-renewals',
            audience: 'agent',
            title: 'Παρακολούθηση ανανεώσεων',
            subtitle: 'Δείτε τι λήγει, επικοινωνήστε και καταγράψτε το αποτέλεσμα.',
            readTime: '2 λεπτά',
            category: 'Πελάτες',
            sections: [
                {
                    heading: 'Βρείτε τι λήγει',
                    text: 'Ανοίξτε τις «Ανανεώσεις» και επιλέξτε περίοδο. Όσα ασφαλιστήρια έχουν περάσει την ημερομηνία λήξης σημειώνονται ως ληξιπρόθεσμα.',
                },
                {
                    heading: 'Καταγράψτε το αποτέλεσμα',
                    text: 'Επιλέξτε καταγραφή αποτελέσματος και σημειώστε αν το ασφαλιστήριο ανανεώθηκε, ακυρώθηκε ή δεν ανανεώθηκε. Μαζί κλείνει και η σχετική εργασία.',
                },
                {
                    heading: 'Η λίστα της ημέρας',
                    text: 'Το «Κέντρο ενεργειών» συγκεντρώνει ανανεώσεις, ευκαιρίες και τις δικές σας υπενθυμίσεις. Σημειώστε κάθε εργασία ως ολοκληρωμένη όταν τελειώσετε.',
                },
            ],
        },
        'agent-opportunities': {
            id: 'agent-opportunities',
            audience: 'agent',
            title: 'Διαχείριση ευκαιριών',
            subtitle: 'Από ένα εύρημα σε ασφαλιστήριο έως το τελικό αποτέλεσμα.',
            readTime: '2 λεπτά',
            category: 'Πελάτες',
            sections: [
                {
                    heading: 'Από πού προέρχονται',
                    text: 'Οι ευκαιρίες προκύπτουν από ευρήματα στα ασφαλιστήρια που βλέπετε και από τον έλεγχο των κλάδων των πελατών σας.',
                },
                {
                    heading: 'Ενημερώστε την κατάσταση',
                    text: 'Ανοίξτε μια ευκαιρία για να αλλάξετε κατάσταση, να γράψετε σημείωση και να ορίσετε την επόμενη ενέργεια.',
                },
                {
                    heading: 'Τι δείχνει η πιθανότητα',
                    text: 'Η πιθανότητα σας βοηθά να βάλετε σειρά. Δεν είναι πρόβλεψη και δεν έχει ελεγχθεί με παλαιότερα αποτελέσματα.',
                },
            ],
        },
        'upload-policy': {
            id: 'upload-policy',
            audience: 'policyholder',
            title: 'Πώς να ανεβάσετε το πρώτο σας ασφαλιστήριο',
            subtitle: 'Από το έγγραφο στο πορτοφόλι σας, με έλεγχο των στοιχείων.',
            readTime: '4 λεπτά',
            category: 'Ξεκινώντας',
            sections: [
                {
                    heading: "Επιλέξτε τρόπο προσθήκης",
                    text: "Στο πορτοφόλι πατήστε το σύμβολο + δίπλα στην αναζήτηση. Αν δεν έχετε ακόμη ασφαλιστήρια, επιλέξτε απευθείας μεταφόρτωση εγγράφου ή χειροκίνητη προσθήκη.",
                },
                {
                    heading: "Ανεβάστε το έγγραφο",
                    text: "Επιλέξτε ευανάγνωστο PDF ή φωτογραφία. Αφήστε την κατηγορία στην αυτόματη αναγνώριση αν δεν είστε σίγουροι. Η επεξεργασία με AI χρειάζεται τη συγκατάθεσή σας. Το δωρεάν πλάνο περιλαμβάνει μία προσπάθεια ανάγνωσης με AI ανά λογαριασμό. Αν η ανάλυση αποτύχει, μπορείτε να προσθέσετε τα στοιχεία χειροκίνητα.",
                },
                {
                    heading: "Ελέγξτε τα στοιχεία",
                    text: "Η ανάγνωση μπορεί να διαρκέσει λίγα λεπτά. Συγκρίνετε τον αριθμό, την ασφαλιστική εταιρεία, τις ημερομηνίες και το ασφάλιστρο με το έγγραφο. Διορθώστε τυχόν διαφορές στην επεξεργασία του ασφαλιστηρίου.",
                },
                {
                    heading: "Αν το αρχείο δεν διαβάζεται",
                    text: "Ελέγξτε αν το κείμενο είναι ευανάγνωστο και αν λείπουν σελίδες. Μπορείτε να συμπληρώσετε τα στοιχεία χειροκίνητα χωρίς AI.",
                },
            ]
        },
        'sharing-access': {
            id: 'sharing-access',
            audience: 'policyholder',
            title: 'Κοινοποίηση πρόσβασης ασφαλιστηρίου',
            subtitle: 'Επιλέξτε ποιος έχει πρόσβαση στα ασφαλιστήριά σας.',
            readTime: '2 λεπτά',
            category: 'Συνεργασία',
            sections: [
                {
                    heading: "Ποιος βλέπει τι",
                    text: "Η σύνδεση με έναν σύμβουλο δεν του δίνει αυτόματα πρόσβαση σε όλα τα ασφαλιστήριά σας. Ελέγξτε ποια στοιχεία μοιράζεστε πριν συνεχίσετε.",
                },
                {
                    heading: "Οικογενειακό πορτοφόλι",
                    text: "Στις Ρυθμίσεις ανοίξτε το Οικογενειακό πορτοφόλι. Πριν προσκαλέσετε μέλος, ελέγξτε τι θα βλέπει. Για να εξαιρέσετε ένα ασφαλιστήριο, ανοίξτε την επεξεργασία του και επιλέξτε «Ιδιωτικό».",
                },
                {
                    heading: "Κοινοποίηση σε σύμβουλο",
                    text: "Στη σελίδα «Ο σύμβουλός μου» στείλτε πρόσκληση ή εισαγάγετε τον κωδικό που λάβατε. Επιλέξτε το ασφαλιστήριο που θέλετε να μοιραστείτε και ελέγξτε τα δικαιώματα πρόσβασης. Μπορείτε να ανακαλέσετε την πρόσβαση από την ίδια σελίδα.",
                },
            ]
        },
        'premium-features': {
            id: 'premium-features',
            audience: 'policyholder',
            title: 'Κατανόηση των προνομίων των πληρωμένων πλάνων',
            subtitle: 'Δείτε τι προσθέτει κάθε πληρωμένο πλάνο: περισσότερος χώρος ασφαλιστηρίων και, με το Family, η πλήρης ανάλυση AI.',
            readTime: '5 λεπτά',
            category: 'Δυνατότητες',
            sections: [
                {
                    heading: 'Ανάλυση Κενών με AI',
                    text: 'Η πλήρης ανάλυση AI είναι στο πλάνο Family. Διαβάζει κάθε ασφαλιστήριο με βάση τους ελέγχους που έχουμε γράψει για τον κλάδο του και σας δείχνει ευρήματα για να τα δείτε με τον ασφαλιστή σας.',
                },
                {
                    heading: 'Περισσότερος χώρος ασφαλιστηρίων',
                    text: `Το δωρεάν πλάνο περιλαμβάνει ${DEFAULT_ENTITLEMENT_LIMITS.free.policies} ασφαλιστήριο και μία αρχική προσπάθεια ανάγνωσης με AI ανά λογαριασμό. Το Plus επιτρέπει έως ${DEFAULT_ENTITLEMENT_LIMITS.plus.policies} και το Family έως ${DEFAULT_ENTITLEMENT_LIMITS.pro.policies} — συμπεριλαμβανομένων παλαιών/ληγμένων ασφαλιστηρίων για ιστορικό έλεγχο.`,
                },
                {
                    heading: 'Υποστήριξη',
                    text: 'Η υποστήριξη γίνεται μέσω email, σε όλα τα πλάνα. Για ερωτήσεις σχετικά με την κάλυψή σας, το Family σάς επιτρέπει να ρωτάτε απευθείας την AI στη σελίδα του ασφαλιστηρίου και να μοιραστείτε το ασφαλιστήριο με τον ασφαλιστικό σας σύμβουλο, για να το εξετάσετε μαζί του.',
                }
            ]
        },
        'reset-password': {
            id: 'reset-password',
            title: 'Πώς να επαναφέρετε τον κωδικό σας',
            subtitle: 'Ανακτήστε την πρόσβαση στον λογαριασμό σας με ασφάλεια.',
            readTime: '1 λεπτό',
            category: 'Λογαριασμός & Ασφάλεια',
            sections: [
                {
                    heading: 'Ξεχάσατε τον Κωδικό;',
                    text: 'Εάν δεν μπορείτε να συνδεθείτε, κάντε κλικ στον σύνδεσμο "Ξεχάσατε τον Κωδικό;" στην οθόνη εισόδου. Εισάγετε την εγγεγραμμένη διεύθυνση email σας.',
                },
                {
                    heading: 'Ελέγξτε το Email σας',
                    text: 'Θα στείλουμε έναν ασφαλή, χρονικά περιορισμένο σύνδεσμο στο email σας. Κάντε κλικ σε αυτόν τον σύνδεσμο εντός 30 λεπτών για να ορίσετε νέο κωδικό.',
                    note: 'Εάν δεν βλέπετε το email, ελέγξτε τον φάκελο ανεπιθύμητων.'
                },
                {
                    heading: 'Αλλαγή Κωδικού από Ρυθμίσεις',
                    text: 'Εάν είστε ήδη συνδεδεμένοι και θέλετε να αλλάξετε τον κωδικό σας για λόγους ασφαλείας, μεταβείτε στο "Λογαριασμός" -> "Ρυθμίσεις" -> "Ασφάλεια" και επιλέξτε "Αλλαγή Κωδικού".'
                }
            ]
        },
        'notifications': {
            id: 'notifications',
            title: 'Διαχείριση προτιμήσεων ειδοποιήσεων',
            subtitle: 'Προσαρμόστε πώς και πότε το PolicyWallet επικοινωνεί μαζί σας.',
            readTime: '3 λεπτά',
            category: 'Ρυθμίσεις',
            sections: [
                {
                    heading: 'Τύποι Ειδοποιήσεων',
                    text: 'Στέλνουμε ειδοποιήσεις για κρίσιμα γεγονότα για να σας κρατάμε προστατευμένους.',
                    list: [
                        `Υπενθυμίσεις ανανέωσης — ένα email ${BASIC_WHEN.el} στο δωρεάν πλάνο· ${LADDER_LIST.el} στα πληρωμένα πλάνα`,
                        'Αποτελέσματα Ανάλυσης AI'
                    ]
                },
                {
                    heading: 'Προσαρμογή καναλιών',
                    text: 'Οι ειδοποιήσεις έρχονται με email. Αν τις επιτρέψετε στον περιηγητή σας, μπορείτε να τις λαμβάνετε και ως push — δεν χρειάζεται εφαρμογή. Μεταβείτε στις Ρυθμίσεις -> Ειδοποιήσεις για να επιλέξετε ποιες θέλετε.',
                }
            ]
        },
        'install-pwa': {
            id: 'install-pwa',
            title: 'Πώς να εγκαταστήσετε την εφαρμογή',
            subtitle: 'Αποκτήστε το PolicyWallet στην αρχική σας οθόνη για άμεση πρόσβαση.',
            readTime: '2 λεπτά',
            category: 'Mobile App & PWA',
            sections: [
                {
                    heading: 'Προοδευτική Εφαρμογή Ιστού (PWA)',
                    text: 'Το PolicyWallet είναι μια Προοδευτική Εφαρμογή Ιστού. Αυτό σημαίνει ότι μπορείτε να την εγκαταστήσετε απευθείας από τον περιηγητή σας χωρίς να επισκεφτείτε ένα κατάστημα εφαρμογών. Λειτουργεί εκτός σύνδεσης και καταλαμβάνει ελάχιστο χώρο.',
                },
                {
                    heading: 'Εγκατάσταση σε iOS (iPhone/iPad)',
                    text: 'Ανοίξτε το PolicyWallet στο Safari.',
                    list: [
                        'Πατήστε το κουμπί "Κοινοποίηση" (κουτί με βέλος προς τα πάνω)',
                        'Κυλήστε προς τα κάτω και πατήστε "Προσθήκη στην Αρχική Οθόνη"',
                        'Πατήστε "Προσθήκη" στην επάνω δεξιά γωνία'
                    ]
                },
                {
                    heading: 'Εγκατάσταση σε Android',
                    text: 'Ανοίξτε το PolicyWallet στο Chrome.',
                    list: [
                        'Πατήστε το εικονίδιο μενού (τρεις τελείες) επάνω δεξιά',
                        'Πατήστε "Εγκατάσταση Εφαρμογής" ή "Προσθήκη στην Αρχική Οθόνη"',
                        'Ακολουθήστε την οδηγία στην οθόνη'
                    ]
                }
            ]
        },
        'update-payment': {
            id: 'update-payment',
            title: 'Ενημέρωση μεθόδου πληρωμής',
            subtitle: 'Διαχειριστείτε με ασφάλεια τα στοιχεία πληρωμής της συνδρομής σας.',
            readTime: '2 λεπτά',
            category: 'Χρεώσεις & Συνδρομές',
            sections: [
                {
                    heading: 'Ανοίξτε τη σελίδα χρέωσης',
                    text: 'Μεταβείτε στις Ρυθμίσεις -> Συνδρομή και χρέωση -> "Άνοιγμα σελίδας χρέωσης". Το κουμπί εμφανίζεται μόλις ξεκινήσει η συνδρομή σας. Ανοίγει την ασφαλή σελίδα χρέωσης της Stripe.',
                },
                {
                    heading: 'Ενημερώστε την κάρτα εκεί',
                    text: 'Τα στοιχεία της κάρτας εισάγονται στη σελίδα της Stripe, όχι στο PolicyWallet· δεν βλέπουμε ποτέ ολόκληρο τον αριθμό της κάρτας σας. Τι μπορείτε να αλλάξετε εκεί εξαρτάται από τη ρύθμιση της σελίδας χρέωσης της Stripe για τον λογαριασμό.',
                }
            ]
        }
    }
}
