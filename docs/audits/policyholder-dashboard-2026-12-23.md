# Policyholder dashboard, every section (2026-12-23)

Scope: the signed-in policyholder pages. No database, price, plan or checkout change.
Walked locally with synthetic accounts: 12 policies, a 23-policy household, 3 policies in English and an empty wallet; 320, 390 and 1360 px; light and dark. The matrix was sampled, not every page in every combination.

## Broken (fixed)
- Protection said a branch had no policy and one policy in the same row when its cover had not started yet. It now says the cover has not started (`upcomingOnly`).
- The coverage gaps widget overlapped its own text on the home page.
- The same insurer appeared under different spellings across the home page, renewals and history. All read the canonical name.
- With nothing to review, the review page offered the prevention plan as the next step. It now asks for a policy.
- The «Έγγραφα» button on the policy page broke mid-word at 1360 px.

## UI/UX (changed)
- One page frame (`components/ui/WorkspacePage.tsx`): same title, lead, back link and width.
- Home: the next step first, then facts, policies and renewals. Three renewals are open and the rest sit behind «Δείτε και τα υπόλοιπα». An empty wallet starts with the first policy.
- Wallet: policies come before the monthly tools. Sorting and insurer filters sit behind a button on phones.
- Review shows the next step and links to «Ενέργειες» instead of printing the list again.
- Policy page: findings, actions and the plan offer are rows in their section, not cards inside cards.
- Status labels and headings are in sentence case, so Greek keeps its accents.
- Benefits: readable offers instead of a blurred lock.
- Activity: whole rows open the record.
- Prevention (checked with `PREVENTION_HUB_ENABLED=1`, as the live site runs): the plan is a quiet green card, and "no benefit found" is said once over the policies it applies to, not once per policy.
- Tablet: the home rail starts at 1280 px instead of 1024, and the figures use three columns.

## Height at 390 px, 12 policies
| Page | Before | After |
|---|---|---|
| Home | 4905 | 4485 |
| Wallet | 3750 | 3669 (first policy about 1300 → 600) |
| Protection | 3674 | 3366 |
| Review | 2009 | 1503 |
| Activity | 2345 | 1645 |
| Policy | 5752 | 5282 |
| Prevention | 2742 | 2222 |

## Left alone
- The documents section of the policy page still opens by default for free accounts. That is a deliberate sales decision recorded in the code.
- PR 427 (prevention, on hold) may touch the same pages and will need a merge.

## Checks
9,602 unit tests, type check, lint, API guard, i18n and encoding checks pass. Browser specs: prevention hub, shell, protection accessibility, home facts at five widths.
Three browser specs do not pass on the local stack, in code this work does not touch:
- `policyholder-mobile-review` upload: the shared setup fills the free account's only policy slot, so the upload field is not shown.
- `dashboard-assets`: expects "1 δεν έχει αναλυθεί", but its fixture carries extraction data, which `lib/assets/asset-rows.ts` counts as analysed.
- `dashboard-protection-actions`, empty state: a new account is sent to onboarding first.
The overlap metric now skips links inside a closed disclosure, which have a box but cannot be tapped.

## Round 2, 2026-12-24

Every page was walked again at 390 px with a heavy account (12 policies). Round 1
fixed the frame and the main lists; this round took the pages one tap deeper.

### UI/UX (does not gate launch)

| Page | Was | Now |
| --- | --- | --- |
| `/protection/[branch]` | Seven stacked cards, titles in capitals, two status vocabularies | Policies first with one status pill, then findings, questions for the AI, next steps; background reading folded. 3,789 to 2,094 px |
| `/protection/areas/[area]` | Own frame, the same button on every row | Shared frame, whole rows are the link, questions beside the answer on desktop. 3,557 to 3,123 px |
| Coverage map (Home) | Nine equal tiles, six saying "not checked" | Lines with news as rows, the rest under one caption |
| `/wallet/[id]` | Two upload forms above the documents, long report block | Documents first, renewal upload visible, other uploads folded. 5,282 to 4,830 px |
| `/wallet/[id]#dates` and similar | Landed on a closed section | The named section opens and scrolls into view |
| `/wallet/[id]/card` | Plain list | A card with status, print-safe, with a link to the incident guide |
| `/wallet/[id]/edit` | White page with its own header bar and 40 px buttons | Shared frame, 44 px buttons |
| `/incident/[what]`, `/review?view=claim` and `scenario` | A full card for every policy that could apply | Rows to pick from when more than two apply. Claim page 3,945 to 1,729 px |
| `/help/article/[slug]` | Content hidden until a scroll animation ran | Plain article in the shared frame |
| `/activity` | An agent feed, empty for a policyholder | Goes to `/account/history` |
| Settings and family | Action far from the value it changes | Action beside the value, 44 px links |

Insurer names use the short registry name everywhere on these pages.

### Broken / insecure (gates launch)

None found. No database, price or checkout change.

### Checked

320, 390, 768 and 1360 px, Greek and English, light and dark, with a free account of
3 policies and paid accounts of 12 and 23: no sideways scroll. axe reports no serious issue. Known local noise:
`viewport-overflow.spec.ts:36` waits for an idle network, and the offline-card request
on `/wallet` stays open in the browser because its body is never read.
