/**
 * Subscription & Pricing Copy
 * Bilingual (Greek primary, English secondary)
 * Following PolicyWallet branding guidelines
 */

import { BASIC_REMINDER_LABEL, LADDER_LABEL } from '@/lib/renewals/reminder-copy'
import { CANCEL_ANYTIME } from '@/lib/marketing/cancellation-statement'
import { annualSavingsLabel } from '@/lib/pricing/annual-savings'
import { formatPlanPrice } from '@/lib/pricing/format-plan-price'
import { DEFAULT_PLAN_FACTS } from '@/lib/pricing/plan-defaults'

// The render fallback for the saving: derived from the catalog defaults, never typed.
const factsOf = (tier: 'plus' | 'pro') => DEFAULT_PLAN_FACTS.find((p) => p.tierKey === tier)!
const savingOf = (tier: 'plus' | 'pro') => annualSavingsLabel(factsOf(tier).monthlyEur, factsOf(tier).annualEur!)!

const prices = (value: number) => ({ el: formatPlanPrice(value, "el"), en: formatPlanPrice(value, "en") })

export const subscriptionCopy = {
    capacity: {
        label: { el: 'Χώρος για επιπλέον ασφαλιστήριο', en: 'Room for another policy' },
        cheapest: { el: 'Η οικονομικότερη επιλογή για ένα ακόμη ασφαλιστήριο', en: 'Lowest price for one more policy' },
        none: { el: 'Κανένα πλάνο αναβάθμισης δεν έχει χώρο για επιπλέον ασφαλιστήριο.', en: 'No upgrade has room for another policy.' },
    },
    // Pricing Tiers
    tiers: {
        free: {
            name: { el: 'Δωρεάν', en: 'Free' },
            description: {
                el: 'Ιδανικό για να ξεκινήσετε',
                en: 'Perfect to get started'
            },
            price: { el: '€0', en: '€0' },
            period: { el: '/μήνα', en: '/month' },
        },
        // NOTE relabel-in-place: code key `plus` = "Plus" (€39/yr),
        // code key `pro` = "Family" (€79/yr, the recommended tier).
        plus: {
            name: { el: 'Plus', en: 'Plus' },
            description: {
                el: 'Λίγα ασφαλιστήρια, έγκαιρες υπενθυμίσεις',
                en: 'A few policies, with early reminders'
            },
            price: prices(factsOf('plus').monthlyEur),
            period: { el: '/μήνα', en: '/month' },
            annual: {
                price: prices(factsOf('plus').annualEur!),
                period: { el: '/έτος', en: '/year' },
                savings: savingOf('plus'),
            },
        },
        pro: {
            name: { el: 'Family', en: 'Family' },
            description: {
                el: 'Για τα ασφαλιστήρια όλου του σπιτιού',
                en: "For the whole household's policies"
            },
            price: prices(factsOf('pro').monthlyEur),
            period: { el: '/μήνα', en: '/month' },
            badge: { el: 'Προτεινόμενο', en: 'Recommended' },
            savings: { el: 'Καλύτερη αξία', en: 'Best value' },
            annual: {
                price: prices(factsOf('pro').annualEur!),
                period: { el: '/έτος', en: '/year' },
                savings: savingOf('pro'),
            },
        },
    },


    // Feature Labels
    features: {
        included: { el: 'Περιλαμβάνεται', en: 'Included' },
        excluded: { el: 'Δεν περιλαμβάνεται', en: 'Not included' },
        monthlyCostsLess: { el: 'Οι 12 μηνιαίες πληρωμές κοστίζουν λιγότερο συνολικά', en: 'Twelve monthly payments cost less in total' },
        freePolicy: { el: '1 ασφαλιστήριο', en: '1 policy' },
        initialExtraction: { el: 'Μία αρχική προσπάθεια ανάγνωσης με AI ανά λογαριασμό', en: 'One initial AI extraction attempt per account' },
        policyLimit: {
            el: 'Μέχρι {count} ασφαλιστήρια',
            en: 'Up to {count} policies'
        },
        policyLimitLabel: {
            el: 'Όριο ασφαλιστηρίων',
            en: 'Policy limit'
        },
        basicAI: {
            el: 'Βασική σύνοψη ασφαλιστηρίου από το AI',
            en: 'Basic AI policy summary'
        },
        advancedAI: {
            el: 'Πλήρης ανάλυση AI',
            en: 'Advanced AI analysis'
        },
        manualGapDetection: {
            el: 'Χειροκίνητος εντοπισμός κενών',
            en: 'Manual gap detection'
        },
        automaticGapDetection: {
            el: 'Αυτόματος εντοπισμός κενών',
            en: 'Automatic gap detection'
        },
        documentStorage: {
            el: 'Ασφαλής αποθήκευση εγγράφων',
            en: 'Secure document storage'
        },
        basicInsights: {
            el: 'Βασικές πληροφορίες κάλυψης',
            en: 'Basic coverage insights'
        },
        emailNotifications: {
            el: 'Ειδοποιήσεις email',
            en: 'Email notifications'
        },
        interactiveQA: {
            el: 'Διαδραστικές ερωτήσεις AI',
            en: 'Interactive AI Q&A'
        },
        prioritySupport: {
            el: 'Υποστήριξη μέσω email',
            en: 'Support by email'
        },
        advancedAnalytics: {
            el: 'Αναλυτικά στοιχεία',
            en: 'Advanced analytics'
        },
        agentCollaboration: {
            el: 'Κοινοποίηση σε σύμβουλο',
            en: 'Sharing policies with an advisor'
        },
        // Every plan gets one reminder email 30 days ahead; the 90 → 3 day ladder is
        // Plus and Family (lib/renewals/milestones.ts, renewal.service.ts).
        reminderEmail30: {
            el: BASIC_REMINDER_LABEL.el,
            en: BASIC_REMINDER_LABEL.en
        },
        reminderLadder: {
            el: LADDER_LABEL.el,
            en: LADDER_LABEL.en
        },
    },

    // Billing period toggle
    billing: {
        askAbout: { el: 'Ρωτήστε για το {plan}', en: 'Ask about {plan}' },
        periodLabel: { el: "Περίοδος χρέωσης", en: "Billing period" },
        monthly: { el: 'Μηνιαία', en: 'Monthly' },
        annual: { el: 'Ετήσια', en: 'Yearly' },
    },

    // While a paid plan cannot be bought (lib/billing/plan-opening.ts keeps the promise).
    opening: {
        ask: { el: 'Ενημερώστε με για το {plan}', en: 'Tell me when {plan} opens' },
        label: { el: 'Το email σας', en: 'Your email' },
        submit: { el: 'Ενημερώστε με', en: 'Tell me' },
        sending: { el: 'Περιμένετε…', en: 'Processing…' },
        promise: {
            el: 'Θα λάβετε ένα email μόλις ανοίξουν οι αγορές. Μετά διαγράφουμε τη διεύθυνσή σας από αυτή τη λίστα.',
            en: 'You get one email when purchases open. Then we delete your address from this list.',
        },
        done: { el: 'Έγινε. Θα σας γράψουμε μόλις ανοίξουν οι αγορές για το {plan}.', en: 'Done. We will write to you when {plan} can be bought.' },
        invalid: { el: 'Ελέγξτε τη διεύθυνση email.', en: 'Check the email address.' },
        failed: { el: 'Δεν καταχωρίστηκε. Δοκιμάστε ξανά ή γράψτε μας στο {email}.', en: 'It was not saved. Try again, or write to {email}.' },
    },

    // Free-trial affordances
    trial: {
        // `{days}` is the plan row's `trial_days` (what createCheckoutSession passes to Stripe), never a literal.
        badge: { el: '{days} ημέρες δωρεάν', en: '{days}-day free trial' },
        cta: { el: 'Δωρεάν δοκιμή {days} ημερών', en: 'Start {days}-day free trial' },
    },

    // Call-to-Action Buttons
    cta: {
        upgrade: { el: 'Αναβάθμιση', en: 'Upgrade' },
        // Two buttons that both say «upgrade» do not say to what.
        upgradeTo: { el: 'Αναβάθμιση σε {plan}', en: 'Upgrade to {plan}' },
        // A cheaper plan than the current one: never «upgrade».
        switchTo: { el: 'Αλλαγή σε {plan}', en: 'Switch to {plan}' },
        switchNote: { el: 'Η αλλαγή ισχύει αμέσως και αντικαθιστά το πλάνο {plan}.', en: 'The change takes effect at once and replaces your {plan} plan.' },
        processing: { el: 'Περιμένετε…', en: 'Processing…' },
        // The KEY names the code tier, the VALUE must name the same tier.
        // These four drifted: `upgradeToPlus` said «Starter» and `upgradeToPro`
        // said «Plus», so the CTA for one plan carried the other plan's name —
        // the same inversion that let «Plus» mean two different prices.
        basePlan: { el: 'Βασικό πλάνο', en: 'Base plan' },
        upgradeToPlus: { el: 'Αναβάθμιση σε Plus', en: 'Upgrade to Plus' },
        upgradeToPro: { el: 'Αναβάθμιση σε Family', en: 'Upgrade to Family' },
        getStarted: { el: 'Ξεκινήστε Δωρεάν', en: 'Get Started Free' },
        startPlus: { el: 'Ξεκινήστε Plus', en: 'Start Plus' },
        startPro: { el: 'Ξεκινήστε Family', en: 'Start Family' },
        currentPlan: { el: 'Τρέχον πλάνο', en: 'Current plan' },
        manage: { el: 'Διαχείριση Συνδρομής', en: 'Manage Subscription' },
        cancel: { el: 'Ακύρωση', en: 'Cancel' },
        reactivate: { el: 'Επανενεργοποίηση', en: 'Reactivate' },
        updatePayment: { el: 'Ενημέρωση Πληρωμής', en: 'Update Payment' },
        viewInvoices: { el: 'Προβολή Τιμολογίων', en: 'View Invoices' },
        downloadPDF: { el: 'Λήψη PDF', en: 'Download PDF' },
    },

    // Page Headings
    headings: {
        pricing: {
            badge: {
                el: 'Αναβάθμιση λογαριασμού',
                en: 'Account upgrade'
            },
            title: {
                el: 'Επιλέξτε πλάνο',
                en: 'Choose a plan'
            },
            subtitle: {
                el: 'Συγκρίνετε τα όρια, τις υπενθυμίσεις και τις δυνατότητες κάθε πλάνου.',
                en: 'Compare policy limits, renewal reminders and what each plan includes.'
            },
        },
        comparison: {
            title: {
                el: 'Σύγκριση λειτουργιών',
                en: 'Compare features'
            },
            featureColumn: {
                el: 'Χαρακτηριστικό',
                en: 'Feature'
            },
        },
        faq: {
            title: {
                el: 'Συχνές ερωτήσεις',
                en: 'Frequently asked questions'
            },
        },
        account: {
            subscription: {
                el: 'Συνδρομή & Χρεώσεις',
                en: 'Subscription & Billing'
            },
            currentPlan: {
                el: 'Τρέχον πλάνο',
                en: 'Current plan'
            },
            paymentMethod: {
                el: 'Μέθοδος Πληρωμής',
                en: 'Payment Method'
            },
            billingHistory: {
                el: 'Ιστορικό Χρεώσεων',
                en: 'Billing History'
            },
        },
    },

    // Status Messages
    messages: {
        limitReached: {
            el: 'Έχετε φτάσει το όριο των {limit} ασφαλιστηρίων',
            en: 'You\'ve reached your limit of {limit} policies'
        },
        upgradeToUnlock: {
            el: 'Αναβαθμίστε για να αποκτήσετε αυτή τη λειτουργία',
            en: 'Upgrade to unlock this feature'
        },
        premiumFeature: {
            el: 'Αυτή η λειτουργία απαιτεί αναβάθμιση',
            en: 'This feature requires an upgrade'
        },
        nextBilling: {
            el: 'Επόμενη χρέωση: {date}',
            en: 'Next billing: {date}'
        },
        canceledAccess: {
            el: 'Πρόσβαση μέχρι: {date}',
            en: 'Access until: {date}'
        },
        paymentFailed: {
            el: 'Η πληρωμή απέτυχε. Παρακαλώ ενημερώστε τη μέθοδο πληρωμής.',
            en: 'Payment failed. Please update your payment method.'
        },
        upgradeSuccess: {
            el: 'Η αναβάθμιση ολοκληρώθηκε!',
            en: 'Upgrade complete!'
        },
        cancelSuccess: {
            el: 'Η συνδρομή ακυρώθηκε επιτυχώς',
            en: 'Subscription canceled successfully'
        },
        policiesUsed: {
            el: '{used} από {limit} ασφαλιστήρια',
            en: '{used} of {limit} policies'
        },
        unlimited: {
            el: 'Απεριόριστα',
            en: 'Unlimited'
        },
    },

    // FAQ Items
    faq: [
        {
            kind: "upgrade",
            question: {
                el: 'Μπορώ να αναβαθμίσω το πλάνο μου;',
                en: 'Can I upgrade my plan?'
            },
            answer: {
                el: 'Ναι, μπορείτε να αναβαθμίσετε το πλάνο σας οποτεδήποτε.',
                en: 'Yes, you can upgrade your plan at any time.'
            },
        },
        {
            kind: "cancel",
            question: {
                el: 'Τι συμβαίνει αν ακυρώσω;',
                en: 'What happens if I cancel?'
            },
            answer: {
                el: 'Θα διατηρήσετε πρόσβαση μέχρι το τέλος της τρέχουσας περιόδου χρέωσης.',
                en: 'You\'ll keep access until the end of your current billing period.'
            },
        },
        {
            kind: "payment",
            question: {
                el: 'Ποιες μέθοδοι πληρωμής δέχεστε;',
                en: 'What payment methods do you accept?'
            },
            answer: {
                el: 'Δεχόμαστε όλες τις κύριες πιστωτικές και χρεωστικές κάρτες μέσω Stripe (Visa, Mastercard, American Express).',
                en: 'We accept all major credit and debit cards via Stripe (Visa, Mastercard, American Express).'
            },
        },
        {
            kind: "annual",
            question: {
                el: 'Πόσο κοστίζει η ετήσια συνδρομή;',
                en: 'How much is an annual subscription?'
            },
            // {starterAnnual}/{plusAnnual} are interpolated at render time from
            // the live plan catalog (PricingComparison) — never hardcode € here.
            answer: {
                el: 'Το Plus κοστίζει {starterAnnual}/έτος και το Family {plusAnnual}/έτος. Πληρώνετε μία φορά τον χρόνο αντί για κάθε μήνα.',
                en: 'Plus is {starterAnnual}/year and Family is {plusAnnual}/year. You pay once a year instead of every month.'
            },
        },
        {
            kind: "payment",
            question: {
                el: 'Είναι ασφαλής η πληρωμή;',
                en: 'Is payment secure?'
            },
            answer: {
                el: 'Οι πληρωμές γίνονται εξ ολοκλήρου μέσα στο Stripe, πιστοποιημένο κατά PCI DSS Level 1. Τα στοιχεία της κάρτας σας δεν περνούν ποτέ από τους δικούς μας διακομιστές και δεν τα αποθηκεύουμε.',
                en: "Payments run entirely inside Stripe, which is certified PCI DSS Level 1. Your card details never pass through our servers, and we never store them."
            },
        },
    ],

    // Trust Signals
    trust: {
        secure: {
            el: 'Ασφαλής πληρωμή με Stripe',
            en: 'Secure payment with Stripe'
        },
        cancelAnytime: {
            el: CANCEL_ANYTIME.el,
            en: CANCEL_ANYTIME.en
        },
        noHiddenFees: {
            el: 'Χωρίς κρυφές χρεώσεις',
            en: 'No hidden fees'
        },
        dataRetention: {
            el: 'Τα δεδομένα σας προστατεύονται',
            en: 'Your data is protected'
        },
    },
}

/**
 * The ONE customer-facing name for a plan tier.
 *
 * `UpgradeModal` and `CarriedPlanCard` used to hardcode their own pair —
 * «Starter» for code key `plus` and «Plus» for code key `pro`. Every other
 * surface (this file, the public pricing page, the landing page, the help
 * centre) says «Plus» and «Family». So the word «Plus» named TWO different
 * plans at two different prices on the same purchase path: the modal offered
 * «Συνέχεια με Plus — 8,99 €» for `pro` while `/upgrade` listed a plan
 * genuinely called «Plus» at €4.99. A customer could read one and be charged
 * the other.
 *
 * Nothing may hardcode a tier name again. `tests/unit/plan-display-names-agree.test.ts`
 * enumerates the name sources and fails if two disagree.
 */
export function planTierName(tier: 'free' | 'plus' | 'pro', language: string): string {
    const name = subscriptionCopy.tiers[tier].name
    return language === 'el' ? name.el : name.en
}

// Helper function to format messages with variables
export function formatMessage(
    template: string,
    variables: Record<string, string | number>
): string {
    return Object.entries(variables).reduce(
        (result, [key, value]) => result.replace(`{${key}}`, String(value)),
        template
    )
}

// Helper to get copy by path
export function getSubscriptionCopy(
    path: string,
    language: 'el' | 'en' = 'el'
): string {
    const keys = path.split('.')
    let value: any = subscriptionCopy

    for (const key of keys) {
        value = value?.[key]
    }

    if (typeof value === 'object' && value !== null && language in value) {
        return value[language]
    }

    return value
}
