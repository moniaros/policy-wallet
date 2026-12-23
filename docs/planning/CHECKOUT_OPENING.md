# Opening the checkout

Proposal of 2026-12-23, asked for by the owner. Covers Plus, Family and the paid agent plans.
Insurance Intelligence sells separately and is not affected.

**Open on Monday 11 January 2027, if one real purchase and one real cancellation have gone through by Friday 8 January.**
The date gives way to the test, never the other way round. If the test passes sooner, open sooner.

## How it works now

| Vercel production settings | Visitors and customers | Admins and `CHECKOUT_TEST_EMAILS` |
|---|---|---|
| Stripe test key (today) | Purchases paused | Purchases paused |
| Live key, no `CHECKOUT_OPEN` | Purchases paused | Can buy for real |
| Live key and `CHECKOUT_OPEN=true` | Can buy | Can buy |

Before this change the live key alone opened every paid plan to everyone at once.
Code: `lib/pricing/stripe-mode.ts`. A setting takes effect on the next deployment.

## Read from the live Stripe account on 2026-12-23

- Charges and payouts are on, with nothing outstanding.
- The payment notice address `https://www.policywallet.gr/api/v1/billing/webhook` is on, with all seven events.
- The default billing portal cancels at the end of the paid period, updates cards and shows invoices.
- Stripe Tax is active, with a Greek registration.
- **Card statements read "AGENTRISE PLATFORM".** Customers will not recognise it, and unrecognised names lead to disputes.
- The trial-ending email setting cannot be read through the API.

## Before the test (owner, needs dashboard access)

1. Stripe, live mode: change the public business name and the card statement name to PolicyWallet. The account is shared, so check what else is sold on it first.
2. Stripe, Billing, Subscriptions and emails: turn on the email about expiring trials.
3. Vercel, project policy-wallet, Production: set `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` and `STRIPE_WEBHOOK_SECRET` (of the address above) to their live values, and `STRIPE_POLICYHOLDER_TAX_CODE` to `txcd_10103000` (software for personal use). Leave `CHECKOUT_OPEN` out. Redeploy.
4. Open `/admin/launch-readiness`: the five `stripe_` rows should pass.

## The test (one admin account, about 20 minutes)

1. Buy Plus monthly with a real card, €4.99. The plan opens and the invoice shows VAT.
2. Stop the renewal in Account, Plan. It shows the end date and access stays.
3. Start Family. The payment page shows 14 days free, once per person, and €0 today. Cancel it.
4. Start Family again. There must be no trial this time.
5. In Stripe, check that the notices to the address above were answered with 200, then refund the €4.99.

## Opening

1. Counsel has read the withdrawal wording, and someone reads the withdrawal inbox every working day.
2. Set `CHECKOUT_OPEN=true` and redeploy. `/pricing` shows the buttons.
3. Watch the first ten purchases in Stripe and in `/admin/billing-reconciliation`.

4. Everyone who pressed «Ενημερώστε με» gets one email at the next daily run of `/api/v1/jobs/engagement-drip`, and their address is then deleted. Nothing is sent while purchases are paused, with a test key, or before `CHECKOUT_OPEN=true`. See who is waiting in Admin, Submissions, «Αναμονή πλάνου».

To close again: remove `CHECKOUT_OPEN` and redeploy. Running subscriptions keep renewing and can still be cancelled.
