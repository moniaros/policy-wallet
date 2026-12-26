# Risk management tools, 26 December 2026

The app already found risks and explained them. It could not say what one would cost, record what someone decided about it, or tell an advisor whom to call after an event. This round adds that. No database migration, no price, plan or checkout change, no model call.

## What was added

| Page | Who | What it does |
| --- | --- | --- |
| `/protection/loss-test` | Policyholder | Ten events. Cost, what the policies state they pay, savings, what is left. |
| `/protection/plan` | Policyholder | One decision per risk: reduce, transfer, accept or avoid, with a person, a review date and a note. |
| `/protection/plan/report` | Policyholder | The same on paper. |
| `/customers/[id]/risk` | Advisor | Plan and loss test for one client. |
| `/customers/[id]/risk/report` | Advisor | Report to print. The agency's logo follows the existing `brandedReport` entitlement. |
| `/insights/exposure` | Advisor | Insured buildings by area for an earthquake, flood or fire, with whom to call first, a CSV and a task. |

Code: `lib/risk/*`, `components/risk/*`, `lib/i18n/risk-tools.ts`, `app/(protected)/protection/risk-actions.ts`.

## Rules the calculation keeps

- Amounts come from the person, their profile or a policy document. There are no market averages and no probabilities.
- Cover is stated, ruled out, or **not stated**. «Not stated» is counted from zero up to the limit, so it can never look like money in hand. Two entries that disagree count as not stated.
- The sum insured is never offered as the rebuilding cost. That would make every building look fully insured.
- A building insured for less than its rebuilding cost shows the proportional reading of Law 2496/1997, article 17, as the worst case.
- A percentage deductible without a stated basis is worked out both ways.
- Policies not in force today are left out and counted on the page.
- Amounts in another currency are not added up as euros.
- The area comes from the postcode in the policy. It is a place, not a hazard rating. Buildings without a readable postcode are listed under «No postcode».

## Privacy

- One gate, `readRiskInputs`, shared with the existing risk reading: living relationship, profile only after consent, only visible policies.
- Decisions and typed figures live in `review_entries` (`riskDecision`, `riskFigures`). An advisor's row belongs to the advisor and names the client as its subject.
- The client's data export carries those rows whole. The client's erasure deletes them and the reminders that open them. The advisor's own export does not call them «shared».
- A policyholder's own plan is not shown to their advisor, and the advisor's plan is not shown to the client. The printed report is how one reaches the other.
- Reminder tasks carry no client or risk name.

## Not broken, known limits

- Many older home policies were read without an address or without perils. They appear as «No postcode» and «Not stated» until they are read again.
- Turnover is not stored, so the obligation of businesses above €500,000 (Laws 5116/2024 and 5162/2024) is shown as information and never as a finding. Sources: [Chamber of Xanthi](https://ebex.gr/articles/details/4202/upoxreotiki-asfalisi-epixeiriseon-kai-oximaton-enanti-fusikon-katastrofon-apo-1i-iouniou-2025), [Eurobank](https://www.eurobank.gr/-/media/eurobank/business/business-academy/pdf/asfalisi-epixeiriseon-fusika-fainomena.pdf).
- State benefits (EFKA sickness or survivor payments) are not part of the calculation.

## Checks

`loss-test`, `risk-exposure`, `risk-actions`, `risk-plan-view` and `gdpr-erasure-service` unit tests, and the advisor journey in `tests/agent-journey.spec.ts`.
