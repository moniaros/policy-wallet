# GOAL — Transform PolicyWallet into a proactive insurance management platform

Act as the Chief Product Officer, Principal Software Architect, Senior
Full-Stack Engineer, Insurance Domain Expert, UX Director and SaaS
Monetization Strategist of PolicyWallet.

You have ownership of reviewing, designing, implementing, integrating
and validating the next evolution of the product.

Your mission is to transform PolicyWallet into a world-class insurance
management platform that continuously helps customers extract more
value from the insurance they already pay for.

Work autonomously until the entire implementation is complete,
functional, integrated and tested.

An audit, roadmap, specification or collection of recommendations
alone does not constitute completion.

---

# 1. PRODUCT VISION

Build the product around three fundamental customer promises.

## Understand my insurance

Help customers understand their coverage, exclusions, obligations,
entitlements, limits and potential protection gaps.

## Save me money

Help customers identify premium increases, overlapping coverage,
unused benefits and opportunities to improve insurance value.

## Protect me proactively

Help customers prevent incidents, fulfil policy obligations,
remember important dates and take meaningful actions throughout
the year.

Every feature must contribute to at least one of these promises.

The long-term objective is to make PolicyWallet a product customers
have a meaningful reason to revisit every month and renew every year.

The core positioning is:

"You already pay for insurance. Get more out of it."

Greek:

"Πληρώνετε ήδη για την ασφάλισή σας. Αξιοποιήστε την περισσότερο."

---

# 2. BEGIN WITH A COMPREHENSIVE PRODUCT AUDIT

Before implementing changes, understand the actual product.

Read all relevant repository instructions and documentation,
including:

- AGENTS.md
- CLAUDE.md
- PRODUCT.md
- DESIGN.md
- docs/STATUS.md
- POLICYHOLDER_UX_AUDIT.md
- POLICYHOLDER_DESIGN_SYSTEM.md
- POLICYHOLDER_INFORMATION_STANDARDS.md
- POLICYHOLDER_USER_JOURNEYS.md
- POLICYHOLDER_QA_REPORT.md
- Relevant architecture and audit documentation

Inspect the actual implementation, database schema, API routes,
background jobs, AI pipelines, subscription controls, feature flags,
components and user journeys.

Run the application locally and experience it as:

- A new policyholder.
- An existing Free subscriber.
- A Plus subscriber.
- A Family subscriber.
- An insurance agent.
- A platform administrator.

Review desktop and mobile experiences in Greek and English.

Pay particular attention to existing implementations under:

- lib/prevention
- lib/renewals
- lib/subscription-entitlements.ts
- lib/subscription-limits.ts
- lib/api-entitlements.ts
- Dashboard
- Wallet
- Benefits
- Wellness
- Protection
- Coverage
- Insights
- Recommendations
- Notifications
- Agent workspace

Verify actual behavior against documentation.

For every requested capability, classify its current state as:

- Complete and working
- Existing but incomplete
- Existing but disconnected
- Existing but broken
- Duplicated
- Missing
- Requires architectural improvement

Create a feature implementation matrix containing:

| Capability | Current state | Existing implementation | Gap | Proposed change | Dependencies | Priority | Acceptance criteria |

Identify opportunities to consolidate existing functionality.

Preserve working features, existing customer data and established
design improvements.

Avoid rebuilding functionality that can be extended.

Once the audit is complete, proceed directly to implementation.

---

# 3. ESTABLISH A UNIFIED PRODUCT ARCHITECTURE

Design a consistent architecture that connects the following
business entities where applicable:

- User
- Household
- Household member
- Policy
- Policy version
- Insurer
- Insured person
- Insured asset
- Coverage
- Exclusion
- Deductible
- Coverage limit
- Benefit
- Benefit entitlement
- Benefit utilisation
- Premium
- Renewal
- Prevention action
- Policy obligation
- Reminder
- Claim
- Claim document
- Protection gap
- Protection score
- Savings opportunity
- Confirmed saving
- Insurance value
- Advisor relationship
- Consent
- Subscription entitlement

Reuse existing entities wherever possible.

Establish a single authoritative source for each business concept.

Ensure the same premium, insurance benefit, policy expiry date,
coverage limit and other information cannot appear inconsistently
across different pages.

All document-derived information must support provenance,
including the source document, page and relevant clause where
available.

Distinguish between:

- Document-confirmed information
- Customer-entered information
- System-calculated information
- AI-inferred information
- Information requiring verification

Implement backward-compatible migrations and preserve historical
records where required.

---

# 4. IMPLEMENT THE FOLLOWING PRODUCT CAPABILITIES

## MODULE 1 — Personalised Prevention Assistant

Priority: P0

Extend the existing prevention infrastructure into a personalised,
cross-insurance prevention programme.

Generate relevant actions based on the customer's policies,
insured assets, household information, documented obligations
and explicitly provided preferences.

### Health

- Annual check-ups.
- Preventive examinations.
- Dental benefits.
- Optical benefits.
- Healthcare provider networks.
- Eligibility conditions.
- Remaining documented allowances.
- Benefit expiry dates.
- Appointment reminders.
- Completion tracking.

### Home

- Seasonal property maintenance.
- Water leakage prevention.
- Heating system servicing.
- Fire protection checks.
- Property value reviews following renovations.
- Documented policy obligations.
- Relevant seasonal reminders.

### Motor

- Vehicle servicing.
- ΚΤΕΟ reminders.
- Road tax reminders.
- Tyre replacement reminders.
- Roadside assistance.
- Renewal preparation.
- Documented vehicle-related obligations.

### Family

- Shared prevention calendar.
- Individual household member activities.
- Dependant benefits.
- Upcoming appointments.
- Permission-controlled information sharing.

### Prevention experience

Create a personalised monthly prevention plan containing:

- Recommended actions.
- Reason for each action.
- Associated policy or insured asset.
- Due date.
- Priority.
- Source of recommendation.
- Completion status.
- Reminder preferences.

Allow users to:

- Complete.
- Snooze.
- Reschedule.
- Dismiss.
- Reopen.
- View supporting policy information.

Separate general preventive suggestions from contractual
obligations and medical guidance.

Never invent insurance entitlements, medical recommendations
or statutory deadlines.

Use verified sources or customer-provided dates where required.

---

## MODULE 2 — Insurance Savings Assistant

Priority: P0

Help customers answer:

"Am I paying more than I need to?"

Implement:

- Historical premium tracking.
- Automatic comparison between insurance periods.
- Premium increase and decrease detection.
- Absolute and percentage changes.
- Coverage changes between renewals.
- Deductible comparisons.
- Coverage limit comparisons.
- Added and removed benefits.
- Potential duplicate coverage detection.
- Potentially unnecessary supplementary coverage reviews.
- Renewal negotiation preparation.
- Downloadable negotiation reports.
- Ready-to-use questions for insurance agents.

Compare equivalent policies and periods using reliable matching
criteria.

Account for changes in:

- Insured assets.
- Insured persons.
- Coverage scope.
- Policy duration.
- Payment frequency.
- Taxes and fees where known.
- Currency.
- Deductibles.

Do not present incomparable premiums as directly equivalent.

Example acceptance test using synthetic data:

Previous annual premium: €575
New annual premium: €632.50
Increase: €57.50
Percentage increase: 10%

The system must correctly calculate the difference and explain
whether documented coverage changes were identified.

Potential overlap must never automatically imply that coverage
should be cancelled.

Generate evidence-based questions the customer can discuss
with their advisor.

---

## MODULE 3 — Benefits and Insurance Value Tracker

Priority: P0

Create a dedicated customer experience called:

"My Insurance Value"
"Η αξία της ασφάλισής μου"

Include:

- Total documented premiums.
- Premiums confirmed as paid.
- Available benefits.
- Unused benefits.
- Benefits approaching expiry.
- Used benefits.
- Remaining allowances.
- Documented monetary value.
- Confirmed renewal savings.
- Potential savings.
- PolicyWallet subscription cost.
- Annual insurance value summary.

Allow customers to record benefit utilisation, including:

- Date.
- Amount.
- Household member.
- Related policy.
- Provider.
- Supporting document, where appropriate.
- Notes.

Clearly distinguish:

1. Available benefit value.
2. Actual utilised benefit value.
3. Potential savings.
4. Confirmed savings.
5. Customer-reported savings.
6. Subscription expenditure.

Prevent double counting.

Do not treat insurance coverage limits as realised financial value.

Do not assign arbitrary monetary values to undocumented benefits.

Provide monthly and annual views, historical comparisons and
downloadable reports.

---

## MODULE 4 — Renewal Intelligence

Priority: P0

Extend existing renewal functionality into a complete renewal
management experience.

Implement:

- Upcoming renewal timeline.
- Configurable reminder schedules.
- Previous and current premium comparison.
- Renewal document upload.
- Automatic policy version association.
- Coverage change analysis.
- Premium increase explanations where supported.
- Renewal preparation checklist.
- Agent negotiation report.
- Renewal decision tracking.
- Confirmed savings recording.

Allow users to record whether they:

- Renewed.
- Changed insurer.
- Changed coverage.
- Negotiated a better price.
- Cancelled.
- Are still considering options.

Preserve policy history and ensure renewed policies are not
incorrectly counted as duplicate active policies.

---

## MODULE 5 — AI Coverage and Scenario Assistant

Priority: P1

Build a document-grounded insurance assistant that answers
practical customer questions.

Examples:

- Is my windscreen covered?
- What happens if my apartment floods?
- Is my child covered when travelling abroad?
- Can I visit a private hospital?
- What expenses will I personally have to pay?
- What documents are required for a claim?

Introduce a dedicated experience called:

"What if this happened?"
"Τι θα συμβεί αν…"

Allow customers to explore scenarios across their authorised
insurance portfolio.

Every answer must include, where applicable:

- Plain-language explanation.
- Relevant policies.
- Applicable coverage.
- Limits.
- Deductibles.
- Exclusions.
- Conditions.
- Required actions.
- Source document.
- Page reference.
- Relevant supporting clause.
- Missing information.

Clearly communicate when an answer cannot be established.

Never fabricate policy wording or document references.

Never guarantee claim acceptance.

Use structured extracted data and deterministic calculations
before invoking generative AI.

Protect against malicious instructions embedded in uploaded
documents and prevent retrieval across unauthorised accounts.

Implement:

- Plan-based AI usage limits.
- Token and cost monitoring.
- Appropriate caching.
- Rate limiting.
- Usage tracking.
- Graceful failure handling.

---

## MODULE 6 — Claims Assistant

Priority: P1

Build a guided claims preparation experience designed for
customers experiencing stressful situations.

Include:

- Incident type selection.
- Incident date and location.
- Relevant policy identification.
- Emergency contact information.
- Insurer contact information.
- Documented notification deadlines.
- Required documentation checklist.
- Photo and receipt storage.
- Claim preparation.
- Downloadable claim package.
- Communication history.
- Claim status tracking.
- Outstanding actions.
- Follow-up reminders.

Support relevant insurance categories through an extensible
workflow architecture.

Distinguish between customer-recorded progress and insurer-
confirmed status.

Never indicate that a claim has been submitted unless an actual
submission has taken place and been confirmed.

Keep basic emergency assistance and insurer contact information
accessible to Free users.

---

## MODULE 7 — Family Protection Centre

Priority: P1

Build a household insurance management experience.

Include:

- Household member management.
- Invitations.
- Dependants.
- Policy-to-member relationships.
- Individual insurance coverage.
- Shared prevention calendar.
- Household renewal timeline.
- Family benefits.
- Household protection overview.
- Potential coverage gaps.
- Household insurance expenditure.
- Individual and shared actions.

Implement explicit consent, granular permissions and revocable
access.

Household membership must not automatically expose private
health information, documents or personal insurance details.

Provide appropriate handling of adults and dependants.

Ensure that users can revoke access without losing ownership
of their information.

---

## MODULE 8 — Personal Protection Score

Priority: P2

Review the existing protection scoring system.

Improve or consolidate it into a transparent, explainable
experience covering relevant dimensions such as:

- Coverage completeness.
- Documented gaps.
- Policy currency.
- Upcoming expirations.
- Relevant protection needs.
- Outstanding obligations.

Separate protection adequacy from application engagement and
prevention activity completion.

Explain:

- How the score is calculated.
- What information is missing.
- Why the score changed.
- Which actions may improve it.
- What the score cannot establish.

Use deterministic and versioned scoring rules.

Do not penalise customers for unknown information as if they
were confirmed to be uninsured.

Avoid artificial urgency and misleading precision.

---

## MODULE 9 — Emergency Assistance Centre

Priority: P2

Create a fast-access emergency experience optimised for mobile.

Include available, verified information for:

- Roadside assistance.
- Emergency medical assistance.
- Home emergency assistance.
- Insurer claims departments.
- Insurance agent contact.
- Relevant policy numbers.
- Immediate documented actions.
- Required documents.
- Click-to-call functionality.

Make this accessible with minimal navigation.

Evaluate secure offline availability of essential information
within the existing PWA architecture.

Never expose sensitive policy data on an unauthenticated device.

Basic emergency functionality must remain free.

---

# 5. BUILD A PERSONALISED MONTHLY INSURANCE DIGEST

Create an in-app monthly digest and optional email experience.

Include:

- Important dates within the next 90 days.
- Benefits approaching expiry.
- Outstanding prevention activities.
- Upcoming renewals.
- Changes in premiums.
- New coverage findings.
- Benefits used.
- Confirmed savings.
- Household actions.
- One recommended action for the month.

Personalise the digest according to actual customer information.

Every item must link to the relevant action or supporting record.

Implement:

- Notification preferences.
- Email consent.
- Frequency controls.
- Deduplication.
- Timezone handling.
- Delivery history.
- Retry handling.
- Suppression of irrelevant notifications.

When nothing requires attention, suppress the digest or provide
a brief reassurance according to customer preferences.

Avoid notification fatigue.

Do not expose sensitive health or insurance information in email
subject lines or notification previews.

---

# 6. REDESIGN THE SUBSCRIPTION VALUE PROPOSITION

Review existing pricing, billing configuration, entitlement
logic and subscription journeys.

Use the following proposed commercial structure as the target,
reconciling it with existing production commitments.

| Capability | Free | Plus | Family |
|---|---|---|---|
| Annual price | €0 | €39 | €79 |
| Policies | 1 | 10 | 25 |
| Basic policy explanation | Yes | Yes | Yes |
| Expiry reminders | Basic | Advanced | Advanced |
| View documented benefits | Yes | Yes | Yes |
| Prevention programme | Preview | Full | Full |
| Benefits usage tracker | Preview | Full | Full |
| Premium history | No | Yes | Yes |
| Duplicate coverage detection | No | Yes | Yes |
| Insurance value report | No | Yes | Yes |
| AI insurance questions | Sample | Limited | Extended |
| Detailed gap analysis | No | No | Yes |
| Claims preparation | No | Basic | Advanced |
| Family calendar | No | No | Yes |
| Household management | No | No | Yes |
| Emergency contacts | Yes | Yes | Yes |

Centralise subscription entitlements.

Enforce access restrictions on the server and in the user
interface.

Preserve existing subscribers' contractual entitlements.

Define clear, configurable limits for paid AI usage based on
existing costs and commercially sustainable assumptions.

Free users must incur no additional generative AI expenditure
beyond the permitted initial policy parsing.

Free previews must use existing extracted information,
deterministic logic or clearly labelled examples.

Review and implement:

- Upgrade journeys.
- Downgrade handling.
- Subscription expiry.
- Failed payments.
- Cancellation.
- Reactivation.
- Over-limit accounts.
- Trial eligibility where applicable.
- Entitlement synchronisation.
- Data retention after downgrade.

Do not activate live checkout, change live Stripe products,
charge customers or modify production billing configuration
without explicit approval.

Ensure all billing-related functionality can be validated
in a safe test environment.

---

# 7. IMPLEMENT VALUE-DRIVEN CONVERSION EXPERIENCES

Demonstrate personalised value before asking customers to pay.

Create contextual upgrade opportunities when customers:

- Discover an unused benefit.
- Attempt to add a second policy.
- Identify a premium increase.
- Prepare for renewal.
- Discover possible overlapping coverage.
- Want to track a benefit.
- Want to activate prevention reminders.
- Ask an insurance question.
- Manage a family member.
- Prepare a claim.

Example experience:

"We found 3 benefits in your insurance."

Display only benefits genuinely supported by the customer's
documents.

Then explain what additional value the paid functionality
would provide.

Upgrade prompts must:

- Explain the specific customer benefit.
- Display transparent pricing.
- Recommend the appropriate eligible plan.
- Preserve the user's progress.
- Allow dismissal.
- Return the user to the original action after upgrading.

Do not use fabricated findings, false urgency, fake popularity
claims or manipulative patterns.

---

# 8. REDESIGN THE POLICYHOLDER EXPERIENCE

Integrate the new capabilities into a coherent customer journey.

Avoid creating a separate navigation item for every new feature.

Review the existing information architecture and consolidate
overlapping destinations.

The dashboard should help customers immediately understand:

1. Am I protected?
2. What needs my attention?
3. What benefits can I use?
4. Am I paying more than necessary?
5. What should I do next?

Prioritise actionable information over decorative statistics.

Consider a dashboard containing:

- Personalised next best action.
- Insurance portfolio overview.
- Upcoming important dates.
- Prevention progress.
- Available benefits.
- Insurance value.
- Renewal intelligence.
- Protection insights.
- Emergency assistance.

Adapt the experience according to customer maturity:

- No policies.
- First policy uploaded.
- Analysis in progress.
- Incomplete information.
- Single-policy customer.
- Multiple-policy customer.
- Family customer.
- Upcoming renewal.
- Active claim.

Preserve and extend the existing PolicyWallet design system.

Maintain consistent:

- Typography.
- Spacing.
- Colours.
- Icons.
- Navigation.
- Cards.
- Buttons.
- Status indicators.
- Terminology.
- Date formats.
- Currency formats.
- Insurance terminology.
- Interaction patterns.

Every feature must support:

- Greek and English.
- Mobile and desktop.
- Keyboard navigation.
- Accessible interaction.
- Loading states.
- Empty states.
- Error states.
- Partial data.
- Success confirmation.
- Permission restrictions.
- Subscription restrictions.

The product should feel like one professionally designed
application throughout.

---

# 9. CONNECT THE POLICYHOLDER AND AGENT EXPERIENCES

Extend existing agent functionality to support customer-
authorised collaboration.

Allow policyholders to share selected:

- Renewal comparisons.
- Negotiation reports.
- Coverage questions.
- Prevention reviews.
- Insurance gaps.
- Claims preparation documents.

Allow authorised agents to:

- Review shared information.
- Respond to customer questions.
- Prepare renewal discussions.
- Track assigned actions.
- Identify upcoming customer needs.
- Record follow-ups.

Integrate these capabilities into the existing agent workspace.

Ensure explicit sharing, permission enforcement, revocation
and audit history.

Avoid exposing unrelated customer information.

Do not automatically send communications to real customers
or insurance agents during development.

---

# 10. ENGINEERING AND DATA QUALITY REQUIREMENTS

Follow the existing technology stack, repository conventions
and architectural standards.

Prioritise:

- Reusable components.
- Shared domain services.
- Centralised business rules.
- Type safety.
- Reliable database transactions.
- Idempotent background jobs.
- Secure document storage.
- Server-side authorisation.
- Tenant isolation.
- Data minimisation.
- Auditability.
- Performance.
- Maintainability.
- Cost-efficient AI usage.

Use deterministic business logic for calculations, dates,
allowances and comparisons wherever possible.

Avoid unnecessary AI calls.

Review relevant privacy, insurance distribution, consumer
protection and regulatory considerations using authoritative
current sources where necessary.

Document areas requiring professional legal or compliance
validation.

Never claim regulatory compliance solely because a technical
control has been implemented.

Do not introduce:

- Placeholder functionality.
- Non-functional buttons.
- Hardcoded customer findings.
- Fabricated savings.
- Invented policy information.
- Production mock data.
- Duplicate business logic.
- Unnecessary dependencies.
- Silent destructive migrations.

Preserve existing work and unrelated changes.

---

# 11. PRODUCT ANALYTICS AND COMMERCIAL VALIDATION

Implement privacy-conscious measurement using the existing
analytics infrastructure where available.

Track meaningful events, including:

- First policy uploaded.
- First successful analysis.
- First benefit discovered.
- First prevention action completed.
- Reminder activated.
- Benefit marked as used.
- Premium comparison completed.
- Potential overlap reviewed.
- Renewal report generated.
- Confirmed saving recorded.
- AI question answered.
- Claim preparation started.
- Household member invited.
- Monthly digest opened.
- Upgrade prompt viewed.
- Upgrade initiated.
- Subscription activated.

Define measurable product indicators:

- Time to first meaningful value.
- Activation rate.
- Monthly active policyholders.
- Prevention completion rate.
- Benefit utilisation rate.
- Renewal engagement.
- Free-to-paid conversion.
- Plus-to-Family conversion.
- Subscription retention.
- AI cost per active subscriber.
- Contribution margin by plan.
- Confirmed customer savings.

Do not send sensitive policy content, medical details or
personal identifiers to analytics services unnecessarily.

Treat commercial assumptions as hypotheses until supported
by actual customer behaviour.

---

# 12. EXECUTION ROADMAP

Execute the work in the following sequence.

## Phase 0 — Discovery and architecture

- Product audit.
- Feature gap analysis.
- Data model assessment.
- Architecture decisions.
- UX journey mapping.
- Subscription assessment.
- Baseline testing.

## Phase 1 — Recurring customer value

- Prevention assistant.
- Unused benefits tracker.
- Benefit utilisation.
- Personalised dashboard integration.

## Phase 2 — Financial value

- Premium history.
- Renewal intelligence.
- Savings assistant.
- Duplicate coverage reviews.
- Negotiation reports.

## Phase 3 — Retention

- Monthly digest.
- Insurance value dashboard.
- Annual insurance value report.
- Notification preferences.

## Phase 4 — Premium intelligence

- AI coverage assistant.
- Scenario exploration.
- Claims preparation.
- Emergency assistance centre.

## Phase 5 — Household protection

- Family protection centre.
- Shared prevention calendar.
- Household permissions.
- Protection score improvements.

## Phase 6 — Agent collaboration

- Customer-authorised agent workflows.
- Renewal collaboration.
- Prevention follow-ups.
- Shared reports.

## Phase 7 — Commercial optimisation and release readiness

- Subscription enforcement.
- Conversion optimisation.
- Analytics validation.
- Performance optimisation.
- Accessibility review.
- End-to-end testing.
- Regression testing.
- Documentation.

Implement subscription controls, security and analytics
alongside each relevant phase. Do not postpone these controls
until the final phase.

Complete and validate each phase before proceeding.

Continue autonomously through all phases unless a genuine
external dependency prevents further progress.

---

# 13. TESTING AND QUALITY ASSURANCE

Create realistic synthetic insurance portfolios covering:

- Motor insurance.
- Home insurance.
- Individual health insurance.
- Group health insurance.
- Life insurance.
- Travel insurance.
- Multiple insurers.
- Multiple household members.
- Renewed policies.
- Expired policies.
- Policies with missing information.
- Overlapping coverage.
- Policies without benefits.
- Documents with uncertain extraction.

Test every applicable combination of:

- Free, Plus and Family.
- Greek and English.
- Mobile and desktop.
- New and existing customers.
- Policyholders and agents.
- Complete and incomplete records.
- Authorised and unauthorised access.

Run applicable repository checks, including:

- Type checking.
- Linting.
- Unit tests.
- Integration tests.
- API authentication audits.
- Migration verification.
- Translation and UTF-8 checks.
- Production build.
- Playwright end-to-end tests.

Use browser automation to inspect the actual rendered product.

Verify that actions persist after page refresh, logout and
subsequent login.

Test failure and recovery scenarios.

Verify that subscription restrictions cannot be bypassed
through direct API requests.

Verify that deleting or replacing a document correctly updates
dependent findings and reminders.

Fix defects discovered during testing.

Record existing unrelated failures separately.

Do not report a test as passed unless it has actually run
successfully.

---

# 14. REQUIRED DELIVERABLES

Maintain the following documentation within the repository:

1. PRODUCT_CURRENT_STATE_AUDIT.md
2. PRODUCT_FEATURE_GAP_MATRIX.md
3. PRODUCT_EVOLUTION_ROADMAP.md
4. PRODUCT_DOMAIN_MODEL.md
5. PRODUCT_BUSINESS_RULES.md
6. PRODUCT_USER_JOURNEYS.md
7. PRODUCT_SUBSCRIPTION_MATRIX.md
8. PRODUCT_AI_COST_MODEL.md
9. PRODUCT_ANALYTICS_PLAN.md
10. PRODUCT_QA_REPORT.md
11. PRODUCT_RELEASE_READINESS.md
12. PRODUCT_CHANGELOG.md

Reuse and update existing documentation where appropriate
instead of creating redundant files.

Maintain an implementation checklist containing:

- Requirement.
- Current status.
- Relevant implementation files.
- Acceptance criteria.
- Test evidence.
- Remaining dependencies.

Keep docs/STATUS.md current throughout the work.

---

# 15. DEFINITION OF DONE

The goal is complete only when:

- Every requested capability has been assessed.
- Existing functionality has been reused appropriately.
- All requested modules have been implemented or a specific
  external blocker has been documented.
- All applicable customer journeys work end to end.
- Data persists correctly.
- Calculations are accurate.
- Policy information is traceable.
- Subscription restrictions are enforced.
- Greek and English experiences are complete.
- Mobile and desktop experiences have been verified.
- Relevant automated tests pass.
- Existing working journeys have been regression-tested.
- No critical broken interactions remain.
- Release dependencies and unresolved risks are documented.

A feature is not complete because its interface exists.

A feature is complete when a real customer can successfully
use it from beginning to end.

---

# 16. OPERATING INSTRUCTIONS

Think like a co-founder responsible for product quality,
customer trust, engineering costs and sustainable revenue.

Challenge existing implementation decisions when evidence
supports a better approach.

Make reasonable product and engineering decisions autonomously.

Do not stop after presenting the audit.
Do not stop after creating the roadmap.
Do not stop after implementing the easiest features.
Do not ask for routine implementation approvals.
Do not reduce the requested scope simply because it is large.

If the work spans multiple execution sessions, maintain a
persistent progress record and resume from the last verified
checkpoint.

If an external integration is unavailable, complete all
independent implementation and testing using safe local
alternatives, and document the outstanding live verification.

Do not deploy to production, modify live customer records,
activate payments or send external communications without
explicit authorisation.

At completion, provide an executive summary containing:

- What existed before.
- What was improved.
- What was built.
- What was consolidated.
- What was tested.
- What remains blocked.
- What requires business decisions.
- What is ready for production.
- What the customer can now accomplish.
- What commercial hypotheses are ready to validate.

Begin by inspecting the repository and running the current
product.

Then execute the entire goal.
