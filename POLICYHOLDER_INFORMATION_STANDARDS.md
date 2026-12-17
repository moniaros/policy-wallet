# Insurance information standards

Use [policy facts](lib/wallet/policy-facts.ts), [premium footprint](lib/wallet/premium-footprint.ts), [identity](lib/wallet/policy-identity.ts) and [lifecycle](lib/policy-status.ts) before adding a view-specific calculation. Use locale-aware currency and calendar formatters. Keep IDs and policy numbers as strings.

| English | Ελληνικά | Meaning and authority |
|---|---|---|
| Policy number · insurer | Αριθμός συμβολαίου · ασφαλιστική εταιρεία | Saved policy fields. A category, filename or advisor name cannot supply a missing insurer. |
| Policyholder · insured person · beneficiary | Λήπτης ασφάλισης · ασφαλισμένος · δικαιούχος | Distinct roles. Show each only where recorded and authorized. |
| Premium · payment frequency | Ασφάλιστρο · συχνότητα πληρωμής | Term amount and currency belong together. Payment schedule alone does not establish an annual cost. Never infer savings from different terms. |
| Effective date · expiry · renewal | Έναρξη · λήξη · ανανέωση | Resolve the current period with lifecycle rules. A reminder or an offer does not prove renewal. Preserve calendar dates across time zones. |
| Active · expiring · expired | Σε ισχύ · λήγει σύντομα · έχει λήξει | Derive status against the same reference date. Document review is a separate state. |
| Coverage limit · deductible | Όριο κάλυψης · απαλλαγή | Preserve currency, percentage, per-event basis, sublimits and conditions. Do not add unrelated limits. |
| Benefit · exclusion · waiting period | Παροχή · εξαίρεση · περίοδος αναμονής | Preserve contractual scope and supporting document. A listed benefit does not confirm eligibility today. |
| Possible gap · overlap | Πιθανό κενό · επικάλυψη | A prompt to compare terms with an advisor. Similar names alone do not prove duplicate payment. |
| Advisor · protection | Σύμβουλος · προστασία | Show actual connection and sharing state. Risk prompts and estimates cannot establish a coverage decision. |

## Evidence order

Current saved facts govern the wallet. Mark owner input, advisor edits and extracted content by origin. Reserve confirmation for reviewed evidence. Keep the original document available to resolve differences. Label generated explanations and estimates separately. Never silently substitute an old extraction for an erased value. Render absent facts as missing with a correction path. Keep explicit zero distinct from absence where the field supports zero. Do not aggregate an incomplete comparison or convert currency without a disclosed method.

## Correcting and exporting prices

An explicitly missing denomination makes the price unavailable for comparison. Retain the original evidence for review. The edit form lets the user supply the amount and its currency together. Use the saved price in the advisor conversation context and exclude an incompatible renewal. Display the translated lifecycle status at the time of export. A printable portfolio must not substitute a zero for missing information.

## Wallet capacity and analysis history

A stored contract and an initial extraction are different units. [Capacity](lib/policy-quota.ts) includes pending uploads and retained contracts. It excludes soft-deleted contracts and submissions from advisors the owner has yet to accept. Releasing a place never restores an analysis.

The lifetime marker governs new Free attempts. For legacy accounts [the compatibility check](lib/ai-spend/initial-extraction.ts) looks for positive metered analysis on an owned policy before any plausible paid membership. Deleted contracts still contribute evidence. A failed lookup blocks provider use while manual entry remains available. Unlinked usage and prior paid periods cannot prove past Free use. Preserve the records and review ambiguous accounts before rollout.

## Purchase and access evidence

A completed checkout is evidence of a particular purchase. For subscriptions require the same owner, Stripe subscription, plan, active status and unexpired period. Match one-time purchases to the completed session and owner. Confirm the token quantity or access to the named policy's report. An unpaid completed checkout can still be processing. A missing, foreign, expired or unconfirmed record does not establish a payment in progress.

Use the policy access service to interpret legacy grant lists. Display the highest effective level. Keep missing grant dates empty of invented values. Format uploaded documents, grant dates and time stamps in Athens time. Use 00–23 hours to keep Greek browser and server output consistent.

## Invitations, recovery and read receipts

Pending means that an invitation exists. Claim delivery only when there is evidence of delivery. A previously accepted link can route the matching recipient back to the product. It never restores revoked access. Link errors avoid disclosing another account. Do not log passwords, codes or invitation tokens.

An in-app read receipt belongs to the authenticated recipient and the sent in-app record. Showing a delivery in history does not prove that the recipient opened an email. Display read success only after the server confirms the change.

## Analysis attempts and saved records

The Free allowance covers a single provider attempt. A failed provider call can consume it. A document rejected before that call does not. Pricing and upgrade comparisons use the same description. A missing response does not establish that a job entered the queue. A saved record, a successful extraction and a completed coverage analysis are separate facts.

## Current terms and historical evidence

Use the Athens calendar for both inclusive boundaries. A future term can show its own price, but cannot replace an active term in the total or count as current protection. When a date is missing, retain the existing uncertainty rules. Deduplicate known policy numbers within the same identified insurer. Choose the portfolio currency from priced rows. Show missing prices separately and never sum across currencies. Payment frequency alone cannot turn a term price into a monthly or annual rate.

In a renewal comparison, read the two dated source documents independently of the edited wallet total. Omit unsupported metadata. Compare only compatible evidence. An absent value does not establish that a benefit was removed. Use explicit coverage changes and link to the original files for the full conditions.

## Coverage evidence and valuations

- Preserve the difference between an exclusion and an optional cover the buyer declined. Neither counts as included cover in the overlap review. A status-free legacy description does not establish a match.
- Use the individual limit or deductible currency first, then the original schedule currency. Leave undocumented amounts unlabelled. A premium edit cannot change the currency of the schedule. Preserve explicit symbols, fractions, benefit counts and percentages.
- Read structured terms first. Keep each basis such as per person or per claim. Where supplied, show the percentage, what it applies to, minimum and maximum. Show the legacy limit or deductible only in the absence of the corresponding structure.
- The motor sum insured is vehicle.insuredValue. Market value and home replacement cost cannot substitute for an insured sum. Never backfill one from the other. Legacy agent edits against market value need source review before any historical correction.

## Benefit reminders

The earliest selectable date is tomorrow in Athens. The policy end date is inclusive. A benefit period uses the first day of the following period as its exclusive boundary. Use the earliest relevant cutoff. A plan for a day is distinct from a request to send a reminder. A reminder does not book an appointment or prove eligibility. The check-up limit field explicitly records euros, independently of the premium currency. Keep the insurer, policy number and type of health service out of default notification previews.

### Calendar and check-up evidence

Separate reminder time from contractual date. Combine expiry and renewal only when both dates are explicit and equal. The downloaded file carries the type and deadline, with a generic wallet link. Exclude names, health terms, insurer, policy identifiers and document links. Calendar privacy depends on the importing app and sharing settings.

The annual check-up flag requires a verified supporting citation to state inclusion or non-inclusion. An unverified boolean needs confirmation. Missing or malformed flags convey no answer. A citation establishes what the document says. Eligibility and present cover depend on the terms and policy period.

### Findings and analysis actions

Count findings by normalized concept. Only classified findings meeting their catalogue evidence threshold contribute to gap totals, the gap badge and renewal counts. Show the remaining points separately as under review. Explain missing classification and insufficient document evidence separately. A finding must still meet both criteria when sending a question to a currently eligible advisor. Check the relationship again at submission. The displayed title and the conversation text use the same localized finding vocabulary.

Use the same source-selection rule for the list, detail and analysis service. A receipt, blank form, superseded file or an advisor's proposed renewal alone cannot support a new coverage check. Preserve the wording booklet and legacy document fallback. An upload allowance never implies access to manual deep analysis.

### Saved assistance details

Use Athens time for the save timestamp and calendar expiry on every card. A saved number is a contact, never proof of current coverage. Retain the original number for reading. Strip spaces, dots, parentheses and hyphens for dialing. Offer a phone link only for a single number of 3 to 15 digits with an optional leading plus. Leave ambiguous numbers and extension instructions readable.

When the wallet refreshes, changes to owned policy IDs, update timestamps or language trigger a fresh roadside card. A previous response cannot overwrite newer data. Serialize writes and clearing. A tab message describes the change without carrying contact details.
