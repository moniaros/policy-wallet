# Subscription policy
| Feature | Free | Plus | Family |
|---|---|---|---|
| Catalogue baseline per year / policies | €0 / 1 | €39 / 10 | €79 / 25 |
| Existing tracking, history, chosen reminders, contact numbers, basic interpretation | yes | yes | yes |
| Continuous monitoring and optional digest | preview | notifications entitlement | notifications entitlement |
| Dated benefit records and multiple receipts | basic use log only | personal | personal and household labels |
| Full value, renewal insights, negotiation export, claim preparation | preview | yes | yes |
| Advanced case records, family calendar and private household register | no | no | yes |
| Scenario evidence | deterministic | deterministic and limited questions | extended |
| Detailed gap analysis | no | no | existing entitlement |

The direct request keeps previously shipped basic features free, including the read-only history, overlap review and personal use log. Existing invite and agent access rules remain in force. Recheck a live non-agent subscription at every paid operation. Preserve records on downgrade. On Plus the owner can correct the amount while the stored Family label stays read-only. The catalogue governs live public prices, trials and availability. No changes to payment providers or production settings.

## Lifecycle
Use lib/subscription-entitlements.ts for a live non-agent entitlement. Stripe and RevenueCat rows follow the synchronised active status. Local and manual grants also check the period end when present. Cancellation scheduled at period end keeps access while active. Webhook reconciliation determines failed-payment and recovery state. Trial eligibility remains with the existing catalogue and checkout path. Nothing in the review issues a trial, purchase, refund or billing override.

A downgrade suspends new paid writes and outgoing sharing that requires the lost entitlement. Owners retain review history, removal, downloads and revocation. Existing policy-count restrictions still govern additions and do not erase excess policies. Expired and restored grants are resolved again at request time. A retained sharing grant or notification preference can resume with reactivation if still valid. Revoke or delete it to prevent resumption. Approval of that retention behaviour and a staging rehearsal are release dependencies.

## Proposed packaging and existing access

The published catalogue remains the price source. The requested 1 / 10 / 25 policy limits and €0 / €39 / €79 annual prices are the baseline. Do not remove a previously available feature without reviewing the customer commitment and effective version. No live products, charges or checkout states changed.

| Requested distinction | Implemented boundary |
|---|---|
| Free preview versus paid prevention | Basic use, individually selected reminders, read-only history and overlap remain available. Automatic monitoring, period comparisons, receipts, extra questions and negotiation reports require current paid rights. |
| Plus versus Family | Plus adds a personal case log. Family adds case evidence, follow-up reminders, member assignments and sharing. Detailed gaps use the existing analysis entitlement. |
| Calendar invitations | Only Family initiates the narrow invite and shares events. A verified recipient may accept, read selected events or leave without purchasing. Downgrade hides outgoing events and still allows ending access. The existing full wallet invitation is separately labelled. |
| Advisor collaboration | Requires the configured collaboration capability plus a verified recipient with current policy access. Sharing a calendar event grants no advisor access. |

The customer can dismiss a contextual prompt and continue using basic functions. The plan picker receives the originating review query, with no case text in it. Test the final paid return in a provider sandbox before enabling checkout.
