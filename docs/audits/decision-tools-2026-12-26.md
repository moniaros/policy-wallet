# Decision tools for policyholders (26 December 2026)

The loss test and the risk plan show what is at stake, lead to a decision and bring it back on a
date. The rest of the policyholder side still showed facts and stopped there. This pass applies the
same three steps to renewals, damages and the yearly cost.

## What was missing
| Place | Before | Now |
|---|---|---|
| Policy near its end | Dates, a checklist and a calendar file | `/wallet/[id]/renewal`: up to three offers beside today's terms, a term without a loss and with one, what stops at the end date, a decision with a reminder |
| A damage | Phone numbers and first steps | `/incident/claim-check`: what the policy would pay against dearer renewals, a decision, a list of saved damages |
| The wallet | One total for the premiums | `/wallet/year`: twelve months, the heaviest one, and which renewals wait for a decision |
| One policy | Covers as a list of terms | What it pays per big event, with links to the loss test and the claim check |
| «Ενέργειες», Home, `/review` | Asked about a renewal until the date passed; a free account was sent to a list of dates | Every renewal opens the decision page. A settled renewal leaves the lists; «ask for better terms» stays |

## Rules kept
- Only figures from the policy and the person. No market price, no probability, no estimate of how much
  dearer a renewal gets after a claim. When that is unknown the page says how large it may be before
  claiming stops paying off.
- Cover that the policy does not state counts from zero and is called «not clearly stated».
- A missing excess, price or end date is named and left out of totals. It is never zero.
- The lowest cost is marked only when every option can be worked out.
- Nothing says which offer to take. The questions go to the insurer or the advisor.
- A decision is private to the policy's owner. Nothing is sent to the insurer or the advisor.

## Storage
Rows of `review_entries` (`renewalDecision`, `claimDecision`) and a `user_tasks` reminder. No migration.
Owner rows are already in the data export and in erasure; `decision-actions.test.ts` covers the export.
A renewal decision belongs to one term, so the next term starts undecided.

## Broken, and fixed here
- A reminder with a «done» button was squeezed to one word a line on a phone (Home and «Ενέργειες»).

## Known limits
- Instalments are not split: a premium counts once, on the day the term ends.
- The comparison takes one excess and one limit per policy. Where a policy states several, the field is
  empty for the person to fill in.
- A policy deleted after a reminder was set leaves the reminder in the list. It can be ticked off.

## Checks
Greek and English, light and dark, at 320, 390, 768 and 1360 px. axe found nothing on the three pages at
320, 390 and 1360 px. Another account gets «not found» for someone else's renewal page.
