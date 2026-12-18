# Subscription policy
| Feature | Free | Plus | Family |
|---|---|---|---|
| Catalogue baseline per year / policies | €0 / 1 | €39 / 10 | €79 / 25 |
| Existing tracking, history, chosen reminders, contact numbers, basic interpretation | yes | yes | yes |
| Continuous monitoring and optional digest | preview | notifications entitlement | notifications entitlement |
| Full value, renewal insights, negotiation export, claim preparation | preview | yes | yes |
| Advanced case records, family calendar and private household register | no | no | yes |
| Scenario evidence | deterministic | deterministic and limited questions | extended |
| Detailed gap analysis | no | no | existing entitlement |

The direct request keeps previously shipped basic features free, including the read-only history, overlap review and personal use log. Existing invite and agent access rules remain in force. Recheck a live non-agent subscription at every paid operation. Preserve records on downgrade. The catalogue governs live public prices, trials and availability. No changes to payment providers or production settings.

## Lifecycle
Use lib/subscription-entitlements.ts for a live non-agent entitlement. Stripe and RevenueCat rows follow the synchronised active status. Local and manual grants also check the period end when present. Cancellation scheduled at period end keeps access while active. Webhook reconciliation determines failed-payment and recovery state. Trial eligibility remains with the existing catalogue and checkout path. Nothing in the review issues a trial, purchase, refund or billing override.

A downgrade suspends new paid writes and outgoing sharing that requires the lost entitlement. Owners retain review history, removal, downloads and revocation. Existing policy-count restrictions still govern additions and do not erase excess policies. Expired and restored grants are resolved again at request time. A retained sharing grant or notification preference can resume with reactivation if still valid. Revoke or delete it to prevent resumption. Approval of that retention behaviour and a staging rehearsal are release dependencies.
