# Risk tools across the advisor pages, 26 December 2026

The first round ([risk-management-2026-12-26.md](risk-management-2026-12-26.md)) worked on one client at a time. This round makes the same steps (see what is at stake, decide, follow through) work for a whole book, a renewal, a meeting and the advisor's own business. No database migration, no price, plan or checkout change, no model call.

## What was added

| Page | What it does |
| --- | --- |
| `/insights/book` | Risk register. Every client's risks, by risk, by client, and what is due for review. Replaces the older list of 20 clients per page. CSV, call button, task. |
| `/insights/business` | Stress test for the advisor's own business: an insurer leaves, the largest clients leave, renewals are lost, a line is lost, commission falls. A plan with a review date for each. |
| `/customers/[id]/risk?view=meeting` | Agenda for one client, a private record of the meeting and the next contact. Prints. |
| `/renewals` | What the policy states it covers, and so what stops, for each open renewal. «Not renewed» and «cancelled» lead to the client's risk plan. |
| `/insights/exposure` | Buildings insured for less than the rebuilding cost the document states. |
| `/opportunities` | Each row leads to the client's risks. |

Code: `lib/risk/register*.ts`, `lib/risk/meeting*.ts`, `lib/risk/renewal-stakes.ts`, `lib/agent/business-*.ts`, `components/risk/*`, `components/agent/BusinessTest.tsx`, `lib/i18n/advisor-risk.ts`.

## Rules kept

- The register reads through the same conditions as `readRiskInputs`: living relationship, profile only after consent, only visible policies, only this advisor's decisions. It does so in a handful of queries for the whole book.
- A risk with missing facts is a question, not a finding. Risks nobody can judge yet are folded under the ones that wait for a decision.
- An empty agenda says that nothing was found in the app and that this does not mean everything is covered. The empty review list says where the undecided risks are.
- The business test is arithmetic over stated premiums and the advisor's own rates. No forecast. Policies without a usable euro premium are left out and counted.
- Commission appears only for plans that include it (`commissionTracking`), as on `/commissions`. Everyone sees premiums.
- «Not found in another active policy» is said about a person's cover, never about a building or a car: another building is another risk.
- Underinsurance needs two amounts stated by the document. Buildings with one missing are counted as not compared.

## Privacy

- `clientMeeting` joins `SUBJECT_KINDS`: the client's export carries it, the client's erasure deletes it and its reminder. The page says so next to the notes.
- `businessPlan` belongs to the advisor alone and is in their own export and erasure like any review entry.
- Reminders name no client.

## Known limits

- The register shows the 500 most recent clients and says so above that.
- Most clients have few answered questions, so most of their risks are «missing facts» until they fill in a profile or a questionnaire.

## Checks

`risk-register`, `risk-register-data`, `business-test`, `client-meeting` and `risk-exposure` unit tests; the advisor journey in `tests/agent-journey.spec.ts`; both new addresses in the quality sweep.
