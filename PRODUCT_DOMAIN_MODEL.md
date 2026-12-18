# Sources of truth
User → owned Policy → validated PolicyDocument versions → extracted fields → verified source page and clause when available. Resolve current terms with policy-status and policy-facts. Insurer, subject, asset and branch come from policy-identity, taxonomy and ACORD. Never join policies on a display label. CoverageTerms, conditions, deductible, limit and exclusion stay with their document. GapInstance and the protection engine remain responsible for gaps.

PreventionPolicy items derive from current evidence. PreventionProgress records choices. HealthBenefitUsage remains authoritative for annual check-ups. PreventionBenefitUse records other use per period. An owner-only journal supplements this with personal receipts, decisions, claim progress and preferences. Use stable keys for upserts and release dependent evidence when a policy is removed. Store customer amounts as integer cents. The original receipt key is the serialized item, period and source. Subsequent visits append the form UUID. The user, type and key remain unique. A serializable transaction checks matching visits and rejects conflicting versions. No migration or backfill is required. A claim attachment belongs to its case. No file goes to a model.

The journal never changes an insurer record. PolicyRenewal tracks operational milestones separately from a customer's own decision. NotificationEvent stores delivery and dedupe. Recipient access requires a current wallet membership, an independent calendar grant or an authorised advisor relationship, depending on the operation. None opens the private journal. Effective subscription comes from resolveUserEntitlements. Analytics are internal event counts, never case content.

## Follow-up to 8a7089cc

| Concept | Authority and lifetime |
|---|---|
| Next action | lib/review/agenda.ts combines current terms, policy conditions, user dates and open owner records. Nothing materialises a second calendar. |
| Renewal preparation | Optional reading and prepared fields on the existing term decision. The newest two schedule identifiers scope the selected questions. A replacement invalidates the displayed checks. |
| Claim communications | Optional contacts array inside the case, bounded at 100. Only the server appends to the authenticated owner's saved version. Case removal removes its log and linked evidence. |
| Limited calendar invitation | Invite with calendar type and 14-day deadline. A matching verified account must accept in the app. It has no general invitation-link redemption. |
| Limited calendar grant | A dedicated ReviewEntry of kind calendarAccess, never a WalletMembership. The grant belongs to the inviter, has one recipient and no policy. It is read only by calendar consent logic. Ending access detaches the shared event recipients. A new consent gets a new identifier. Existing independent wallet rights remain separate. |
| Advisor follow-up | Reply and progress on the existing packet. Only the verified current recipient may respond. A version check prevents a stale response from overwriting a newer one. |

The journal remains additive. Old entries without these fields still parse. Reuse the established owner export, erasure, authenticated attachment path and event log. No production backfill.
