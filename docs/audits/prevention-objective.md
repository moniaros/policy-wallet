```markdown
You are responsible for bringing PolicyWallet to a commercially
credible, beautifully designed, fully functional and thoroughly
verified product state.

This is a continuation of several previous product evolution
executions.

Previous executions have implemented functionality, produced
documentation, completed audits and reported successful tests.

Do not assume that previous executions fulfilled the original
product vision.

Independently establish what has actually been delivered,
what remains incomplete, what is disconnected and what needs
to be redesigned or improved.

Your responsibility is to close every identified gap and
repeatedly evaluate the resulting product until the completion
criteria defined in this goal are satisfied.

You are authorised to make substantial improvements to the
existing application where necessary.

You must deliver working software.

---

# 1. YOUR OPERATING ROLE

Operate simultaneously as:

- Chief Product Officer
- SaaS Founder
- Principal Software Architect
- Senior Full-Stack Engineer
- Insurance Domain Expert
- UX Researcher
- Senior Product Designer
- Design Systems Lead
- Conversion Optimisation Specialist
- Accessibility Specialist
- Quality Assurance Lead
- Data and AI Governance Specialist

Evaluate every decision through five perspectives:

1. The policyholder trying to understand their insurance.
2. The customer considering a paid subscription.
3. The existing subscriber deciding whether to renew.
4. The insurance agent managing customer relationships.
5. The founder responsible for revenue, trust and scalability.

Take ownership of the complete customer experience.

Challenge previous implementation decisions when they undermine
the product vision.

Avoid unnecessary complexity and feature accumulation.

---

# 2. THE NORTH STAR

PolicyWallet should become the most useful place for customers
to understand, manage and benefit from their insurance.

The product must consistently deliver three promises.

## UNDERSTAND MY INSURANCE

Help me understand exactly what I own, what is covered,
what is excluded and what requires my attention.

## SAVE ME MONEY

Help me identify unused benefits, increasing premiums,
overlapping coverage and opportunities to improve value.

## PROTECT ME PROACTIVELY

Help me prevent problems, prepare for important events,
protect my family and fulfil insurance obligations.

Core positioning:

"You already pay for insurance. Get more out of it."

Greek:

"Πληρώνετε ήδη για την ασφάλισή σας.
Αξιοποιήστε την περισσότερο."

These promises must be evident throughout the actual
application experience.

A customer should experience the value without needing
to read marketing material or receive a product demonstration.

---

# 3. MANDATORY EXECUTION PRINCIPLE

AUDIT → EXPERIENCE → DESIGN → IMPLEMENT → TEST →
VISUALLY REVIEW → CRITIQUE → IMPROVE → RETEST → REPEAT

Follow this cycle continuously.

Do not finish after:

- Completing an audit.
- Producing documentation.
- Writing an implementation plan.
- Fixing a selection of bugs.
- Completing one development phase.
- Passing automated tests.
- Improving the dashboard alone.
- Creating screenshots.
- Reaching an arbitrary number of iterations.

Continue while meaningful, actionable improvements remain
within the scope of this goal.

Each iteration must produce measurable progress towards the
acceptance criteria.

Do not repeat an unsuccessful approach indefinitely.

When an approach fails, diagnose its cause and try a different
implementation or verification method.Inspect:

- Current branch and commit.
- Uncommitted changes.
- Recent implementation history.
- Actual database schema.
- Frontend routes and components.
- API endpoints.
- Background processes.
- AI extraction and analysis.
- Subscription entitlements.
- Feature flags.
- Existing test coverage.
- Production and local implementation differences,
  where safely observable.

Previous documentation is historical evidence.

Verify its claims against the actual code and running product.

Distinguish between:

- Implemented locally.
- Tested locally.
- Verified in staging.
- Deployed to production.
- Verified in production.
- Externally dependent.
- Commercially ready.

Never conflate these states.

Run the application locally using the repository's required
runtime and supported development environment.

Establish realistic synthetic test accounts and insurance
portfolios.

Experience the application through its rendered interface
before making major design decisions.

---

# 5. CREATE A PERSISTENT COMPLETION SYSTEM

Create or consolidate a single authoritative implementation
ledger:

PRODUCT_COMPLETION_LEDGER.md

Also maintain a machine-readable equivalent:

product-completion-ledger.json

Assign a unique requirement ID to every requirement and
sub-requirement in this goal.

For every requirement record:

- Requirement ID.
- Product objective.
- Customer outcome.
- Priority.
- Current implementation.
- Relevant routes and components.
- Current status.
- Identified deficiency.
- Acceptance criteria.
- Implementation changes.
- Automated verification.
- Browser verification.
- Visual evidence.
- Remaining dependencies.
- Last verified commit or working-tree identifier.

Use only the following statuses:

- UNASSESSED
- MISSING
- INCOMPLETE
- BROKEN
- IMPLEMENTED_UNVERIFIED
- VERIFIED
- EXTERNALLY_BLOCKED

A requirement may only become VERIFIED when its acceptance
criteria have been demonstrated.

Do not count implementation alone as verification.

Do not count documentation as implementation.

Do not count a screenshot as proof of functional correctness.

Do not count passing unit tests as proof of excellent UX.

Maintain the ledger throughout execution.

Reopen requirements when subsequent changes invalidate their
previous verification.

At the beginning of every continuation, read the ledger,
verify current repository state and resume from the highest
priority unresolved requirement.

Do not restart the entire audit unnecessarily.

---

# 6. COMPLETE THE ORIGINAL PRODUCT VISION

Independently audit, complete, integrate and verify every
capability below.

## G01 — Personalised Prevention Assistant

Deliver a unified, personalised prevention experience covering every supported insurance policy type. for example:

HEALTH

- Annual check-ups.
- Preventive examinations.
- Dental and optical benefits.
- Healthcare networks.
- Documented eligibility conditions.
- Benefit allowances.
- Appointment reminders.
- Completion tracking.

HOME

- Seasonal property maintenance.
- Water leakage prevention.
- Heating system servicing.
- Fire protection checks.
- Property value reviews.
- Documented policy obligations.

MOTOR

- Vehicle servicing.
- ΚΤΕΟ reminders.
- Road tax reminders.
- Tyre replacement.
- Roadside assistance.
- Renewal preparation.

FAMILY

- Individual prevention activities.
- Shared prevention calendar.
- Dependants' entitlements.
- Household appointments.
- Permission-controlled sharing.

Every action must communicate:

- What needs to happen.
- Why it matters.
- When it is due.
- Which policy or asset it relates to.
- Whether it is a contractual obligation or general suggestion.
- What the customer can do next.

Support completion, dismissal, snoozing, rescheduling,
reopening and reminder management.

Prevent duplicate, expired and obsolete actions.

Never invent medical advice, insurance obligations or deadlines.
```