# Agent experience review, 23 December 2026

Scope: every page an agent can open, and every form on them. Walked signed in as an
agent on production (read only) and locally with synthetic clients, in Greek and
English, at 390, 1280 and 1360 px, light and dark. No migration, no plan row, no
price and no checkout change.

## Broken (now fixed)

| Where | What happened | Cause and fix |
|---|---|---|
| `/market-desk`, the dashboards, notifications, help and the app shell | An agent was redirected to the dashboard | `pw_active_role` outlives the account that set it. Pages trusted it raw while `proxy.ts` resolved it against the account's roles. `7d89efc` fixed `/market-desk` the same day; the other readers now resolve it too. Guard: `active-role-cookie-resolved.test.ts`, with a probe |
| Tasks, dashboard | A month-old lapse still said "expires today", in English | The cron stores a sentence. `lib/agent/renewal-tasks.ts` derives wording, priority and link from the policy as it stands, and drops tasks that no longer apply |
| Renewals | Recording an outcome left its task open | The outcome now completes the task |
| Client list, dashboard | Tiles counted ended relationships that the list hides | One live set for both |
| Invitation form | Offered "full portfolio" access that never granted anything | `lib/policy-access.ts` gives both levels nothing. The choice is gone and the form says what the agent will see |
| `/account/plan` | Showed an agent the consumer Free plan and offered Plus | Shows the agent plan, client usage and billing. A personal plan still appears if they hold one |
| Re-engagement email job | Could select agents and admins | Excluded in `churn-prevention.service.ts` |
| Portfolio view | Named "health" as the first area for clients with an empty questionnaire | An area is named only when its facts are settled. Otherwise it asks for the details |
| Opportunities, policy findings | Titles in the wrong language, or "General Opportunity" | Titles come from authored content or the line of business |

## UI and wording (now fixed)

- Phone: overlapping buttons on client cards, amounts broken over two lines, names split mid-word, cramped note field, clipped selects.
- Page titles on every agent page. Insurer column was labelled as the advisor.
- One card and button style across forms; status colours come from tokens, so the dark theme works.
- Help has three agent guides and shows them first. When new subscriptions are unavailable, the Insurance Intelligence page links to Renewals and Insights.
- Renewal outcome "Cancel" sat beside the form's own "Cancel". It now says the policy was cancelled.
- A paid agent is no longer invited to "get started" on the Free plan.

## Left as is

- Insurance Intelligence itself: without an active seat the page explains the subscription. Whether it shows a purchase button follows the live billing settings, which this change does not touch.
- Agent plan prices keep the shared public format (`€29`).
- An analysis with no recorded date reads awkwardly in Greek. Only synthetic rows were seen like this.
- `verify:migrations` needs a migrated database. The local one was built from the schema, so it was not verified here. This change contains no schema edit.
