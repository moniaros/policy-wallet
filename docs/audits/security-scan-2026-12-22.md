# Security scan, review and fixes (22 December 2026)

Follow-up to the [whole-app review](whole-app-review-2026-12-22.md) of the same day. Everything here is "broken or insecure"; nothing is a matter of taste.

**How.** `npm audit`; gitleaks over the available history (the clone is shallow: 2,424 commits); semgrep (TypeScript, React, Next.js, OWASP Top Ten, secrets, GitHub Actions) over 1,581 files; then three separate readings of all 50 server-action files, all 115 route handlers, and all pages, emails, redirects, uploads and logs. Every finding was checked against the code before it was fixed. Each fix below has a test that fails on the old code.

## Fixed

| Severity | What was possible | Now |
|---|---|---|
| Critical | **Account takeover from an email address alone.** Emailed reset codes and sign-up links share a table. The public verify-email action looked up any entry its caller named, so a stranger could try all million codes there, uncounted, and tell a hit from the wording. The five-guess limit applied only to the reset form. | The action refuses every entry that is not a plain address and gives one answer to all failures. Reset codes are stored under a server secret, so they cannot be computed outside. |
| High | **Sharing with an address gave access to whoever had registered it**, proven or not. | An unproven account gets the emailed invitation; access waits for the inbox. The second share route, which no screen used and which also skipped the plan check, is deleted (closes SHARE-ROUTE-ENTITLEMENT-GAP). |
| Medium | **Phishing from our own address.** A profile name went into invitation emails as HTML. | The shared email shell escapes everything it is given. Names are one line and at most 80 characters in emails. Names in the digest, the greetings and admin-written notifications are escaped too, as are the approval and rejection letters to advisors. |
| Medium | **Reset links and invitations reached Google Analytics and Vercel** as page addresses. | Both receive addresses with tokens and emails removed, through the filter Sentry already used. |
| Medium | A team seat could be taken by whoever had registered the invited address. | It needs a proven inbox. |
| Medium | `POST /api/v1/policies` ignored the plan's policy limit. | Same check and same lock as the app's own form. |
| Medium | The production deploy ran the newest published Vercel CLI with the production token, and trusted any CI run on a branch with the right name. Workflow inputs were pasted into scripts. | Exact CLI version; only pushes to this repository; inputs passed as data; read-only tokens. `tests/unit/workflows-hold-least.test.ts` keeps it so. |
| Low | `PATCH /api/v1/policies/[id]` could delete with edit rights only, or restore a deleted policy past the limit. | Neither. |
| Low | An advisor could point their conversation at another advisor's opportunity and receive its private notes. | The request can no longer name linked records, and notes are looked up inside the advisor's own relationship. |
| Low | Parallel requests passed the customer limit (bulk import, manual add). | Counted again under a lock when writing. |
| Low | The onboarding status check accepted a query operator as an id and could read another run's status. | Strings only. |
| Low | A renewal reminder could be sent to one customer thousands of times. | Once per renewal per day. |
| Low | Sharing had no hourly limit and left several live links. | 20 an hour; an open invitation is renewed. |
| Low | Server errors returned the database's message. | Logged, not returned (`createApiError`). |
| Low | Erasing an account wrote the erased address to the log. | A fingerprint is written. |
| Low | Unsent questionnaire answers stayed in the browser after sign-out. | Removed on sign-out. A session that only expires keeps them. |

`vitest` moved to 4.1.12 (three moderate advisories, development only).

## Follow-up the same day

| Severity | What was wrong | Now |
|---|---|---|
| Medium | **An invitation to a mistyped address stayed usable for seven days, out of sight.** After a reload the policy said "not shared yet" and nothing could take the link back. | The policy lists every unanswered invitation with its expiry, and the owner can cancel it. |
| Medium | **The owner's security activity left out password sign-ins and password resets.** Someone else using the password looked like "no activity yet". | Both are recorded, passkey sign-ins too. `tests/unit/security-events.test.ts` finds every path that starts a session or sets a password and fails on one that is not recorded. A person who calls the auth server directly, without our sign-in page, still leaves no row. |
| Low | Withdrawing someone's access left any other open link to the same person working. | It ends in the same transaction. A link sent before they proved their address ends when access is given. |
| Low | People invited by a policyholder were told their name, phone and tax number had come from an advisor. Clients' invitations to advisors carried no notice. | They are told what is true: we hold their email address, and who gave it. |
| Low | Signing up with Google from an invitation created the account and dropped the invitation. | Google returns to the invitation, which is then accepted. |
| Low | Inviting a customer and scan-to-create could pass the plan's customer limit in parallel. | Counted again under the same lock as bulk import and manual add. |
| Low | A web address typed as a profile name became a link in our emails. | It does not. |
| Low | Production pages were allowed to evaluate strings. | Not any more. Plugins, a moved base address and framing are refused too. Pages for all three roles were opened in a browser with no script blocked. |

A policy that no analysis has ever checked used to read "we found nothing that needs your attention". It now says its cover has not been checked.

## Needs the owner

1. **Revoke the Firebase service-account key** beginning `7647dfa5b2`. It is deleted from the tree but remains in git history, and [the incident](../audit/S0-SECURITY-INCIDENT.md) has no record of revocation. Deleting a file does not disable a key.
2. **Decide on email verification.** The switch exists: `auth.enforce_email_verification` under `/admin/automation/flags`, off by default. It guards pages, not API calls. The harm found from unproven accounts is closed above.

## Left as is

- Job and webhook secrets are compared with `===`. Guessing a random secret by timing over the internet is not practical; the change would touch 20 files.
- The queue's signature check does not include the destination address. Reuse would need a message our own queue signed.
- Accepting an emailed share gives access to that policy without creating an advisor relationship, as before. The customer can withdraw it on the policy. Creating one would give the advisor more than was shared.
- Accepting an invitation does not mark the email address as proven: the sharer sees the same link, so opening it proves nothing about the inbox.
- Five moderate advisories inside Sentry's build tools. The fix is Sentry's next major version.
- GitHub's own actions are pinned by version tag, not by commit.
- The content policy still allows inline scripts. No way to inject one was found.
- Sharing tells the sender whether an address belongs to a confirmed advisor.

## Not covered

Supabase's own settings and advisories, whether storage buckets are private, row-level security as it stands today (last recorded 22 August), Google Analytics' redaction settings, repository settings on GitHub (no access), and history older than the shallow clone.
