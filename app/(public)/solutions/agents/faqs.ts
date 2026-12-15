// Plain data module — NOT a client component. A "use client" module's
// non-component exports become client references on the server, so the
// route wrappers could not read this array when it lived in the page
// component (build failed with "AGENT_FAQS.map is not a function").
// Same pattern as lib/product/lob-faqs.ts.

export const BROKER_RENEWALS = {
    q: {
        el: "Πώς οργανώνει ένας μεσίτης ασφαλίσεων τις ανανεώσεις;",
        en: "How can insurance brokers prepare for renewals?",
    },
    a: {
        el: "Στο Agent Starter βλέπετε ποια ασφαλιστήρια λήγουν σύντομα. Ελέγξτε τους όρους και σημειώστε τι πρέπει να επιβεβαιώσετε με κάθε εταιρεία. Από το Agent Pro μπορείτε να στείλετε υπενθυμίσεις και να ετοιμάσετε αναφορές με τα στοιχεία σας.",
        en: "Agent Starter lists policies approaching expiry. Check the terms and note what to confirm with each insurer. From Agent Pro you can send reminders and prepare branded reports.",
    },
}

/**
 * The agent-side adversarial questions, answered in the agent's own register.
 * Exported because the route wrappers emit FAQPage JSON-LD from this exact
 * array — the structured data can never claim an answer the page omits.
 * The first one is the CRM negative: this is the page most easily mistaken
 * for a broker CRM, and it previously carried no denial above the footer.
 */
export const AGENT_FAQS: { q: { el: string; en: string }; a: { el: string; en: string } }[] = [
    {
        q: {
            el: "Είναι το PolicyWallet CRM για ασφαλιστικά γραφεία;",
            en: "Is PolicyWallet a CRM for insurance agencies?",
        },
        a: {
            el: "Όχι. Το PolicyWallet προσφέρει εργαλεία οργάνωσης πελατών και ανάγνωσης ασφαλιστηρίων. Η πρόσβαση στα έγγραφα περιορίζεται από τον ρόλο, τη σχέση με τον πελάτη και τις άδειες μέσα στην εφαρμογή.",
            en: "No. PolicyWallet provides tools for organising clients and reading policies. Document access is limited by role, the client relationship and permissions in the app.",
        },
    },
    BROKER_RENEWALS,
    {
        q: {
            el: "Ποιος βλέπει τα δεδομένα του πελάτη μου;",
            en: "Who can see my client's data?",
        },
        a: {
            el: "Η πρόσβαση ελέγχεται από τον ρόλο, τη σχέση με τον πελάτη και τις άδειες που έχουν δοθεί. Οι τεχνικοί πάροχοι περιγράφονται στην Πολιτική Απορρήτου. Δεν πουλάμε προσωπικά δεδομένα.",
            en: "Access is controlled by role, the client relationship and granted permissions. Technical providers are described in the Privacy Policy. We do not sell personal data.",
        },
    },
    {
        q: {
            el: "Ανταγωνίζεστε τον ασφαλιστή;",
            en: "Do you compete with the agent?",
        },
        a: {
            el: "Όχι. Δεν πουλάμε ασφάλειες και δεν παίρνουμε προμήθεια. Η ίδια ανάλυση που βλέπει ο ασφαλισμένος γίνεται το κοινό έδαφος της κουβέντας σας μαζί του.",
            en: "No. We sell no insurance and take no commission. The same analysis the policyholder sees becomes the common ground for your conversation with them.",
        },
    },
]