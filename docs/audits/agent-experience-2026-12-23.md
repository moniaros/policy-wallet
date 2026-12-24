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

# Second pass, the same day

Asked for: security, speed in task completion, clarity and consistency in every
section. Walked by doing the work, not by looking at pages. No migration, plan row,
price or checkout change.

## Broken or insecure (now fixed)

| Where | What happened | Now |
|---|---|---|
| Renewals | Ticked rows survived a filter, so clients no longer on screen got reminders | Only visible rows that can be reached are ticked, and the count is confirmed before sending |
| Renewals | An outcome could be recorded twice and told the client twice; any text was stored as the outcome; clients who never accepted the advisor were messaged | One of four outcomes, once, and only accepted clients are told |
| Questionnaires | Editing a template renumbered its questions, so stored answers moved to other questions | Ids never change and are never reused |
| Questionnaires | A Greek select answer never reached the profile; "AI analysis" used no AI, was English only and its checks never fired | Answers are matched by value or label. The view shows the answers in the reader's language and concludes nothing |
| Questionnaires | All answers, including health answers, were sent to the browser with the list | Read only when one is opened |
| Team | An invitation could not be accepted anywhere | Accept or decline on `/team`, which says first what joining opens to the managers |
| Team | One tap removed a member or changed a role; database messages could reach the screen | Confirmed, and only named refusals are shown |
| Opportunities | Results of a book scan did not appear; a saved next action date looked empty | Both show |
| Tasks, opportunities, commission rates | The server stored whatever the browser sent | Validated before any write (`agent-actions-validate.test.ts`) |

## Faster and clearer (UI)

- Client and policy search in the top bar on every agent page (Ctrl K), without accents. On a phone, search is on Clients, Renewals, Opportunities and Questionnaires.
- Renewal filters run in the browser and no longer wait for the server.
- Send a questionnaire straight from its card. The WhatsApp link no longer disappears after two seconds.
- Dashboard: tasks are listed once and can be ticked off in place. No empty area. The activity card is about clients only.
- Plan limits are stated before a form is filled in.
- Closing a half-written template asks first.
- The same policy shows the same number of days everywhere.

## Left as is

- Moving a client to another advisor has a server action and no screen. The page no longer promises it.
- `team.service` still counts invited people in "total members".

## Found on the live site after the second release

- **Broken, fixed:** the dashboard filed an unconnected client with a lapsed policy or an open gap under "Inactive", below everyone else. Pending work now decides first (`classifyUrgencyTier`, `tests/unit/agent-urgency-tier.test.ts`).
- **Wording, fixed:** that group is now "Not connected". The client directory uses "Inactive" for relationships that ended, so the two pages disagreed on the count.

## Third pass: phone use and moving clients

Broken, fixed:
- The client was told that a new advisor "can see the policies that were shared". Access ends with the move and none passes on, so the message was false.
- `transferCustomer` accepted ended relationships, the same advisor, an advisor who already had the client (a database error) and an advisor over their plan's client limit. Each is refused before any write (`tests/unit/team-transfer.test.ts`).

Experience:
- Team: owners and managers can move a client, with every effect listed first. The action existed without a screen.
- Phone: client and policy search in the header; tasks replace insights in the bottom bar (insights stay in the menu).
- Phone: the first renewal and the first client come before the figures; list rows hold two facts per line (`pw-stacked-compact`).
- A notification that repeated its title as its text shows it once.

## Follow-up: what an advisor is told about a client

Seen on the live site after the third pass: three notifications with the same title, "A quarterly check", at the same minute.

Broken, fixed:
- When an event goes to both the client and the advisor, the advisor received the client's text. It did not say which client, and it addressed the advisor as the client ("your picture").
- The title was the reason for the review. A birth, a marriage or a divorce the client recorded would have reached the advisor as the title.
- Two notification paths and the opportunity playbook treated an `inactive` relationship as a living one.

Now each such event carries `advisorCopy` in the registry. It names the client as that advisor may see them, links to the client's record and leaves the reason out. Without that text, the advisor is not notified (`tests/unit/advisor-notification-copy.test.ts`).

Notifications already stored keep their old text.

## Fourth pass: working with a full book (24 December)

Walked every agent page with 160 synthetic clients, 400 policies and 137 renewals, at 390 and 1360 px, in Greek and English, light and dark. Earlier passes used a handful of clients, which hid most of this.

Broken, fixed:
- A client without policies got a due date in the queue that nothing recorded. It has none now.
- "Select all" on renewals ticked rows that were not on screen. It ticks only what is shown.
- Estimated commission showed on opportunities for plans without pipeline analytics.
- An expiring policy on the dashboard did not open that policy.
- "1 policies", "1 hours ago" and "from an unknown date" wording.

Experience:
- Clients, renewals, tasks and opportunities show 25 rows at a time, activity 20, dashboard groups 5, each with the full count and a "show more" button (`components/ui/ShowMore.tsx`).
- Queue and task rows lead with the client and the line; the kind of work comes second. A call button sits on the row, or email when there is no phone (`components/agent/ContactLink.tsx`). The synthetic address is never offered as an email.
- Tasks are grouped: overdue, today, next 7 days, later, no deadline.
- Clients can be sorted on a phone, also by next renewal.
- Client page: call, email, invite, new task, questionnaire and add policy are visible. The round button that hid them is gone.
- Book review: a sentence that was the same for every client appears once.

Phone numbers follow `agentMaySeeCustomerIdentity`, the same rule as the name. No database, price or checkout change.

Not checked here: the two upload tests in `document-gate-agent` need a provider key and stop at "AI analysis is not available" without one.
