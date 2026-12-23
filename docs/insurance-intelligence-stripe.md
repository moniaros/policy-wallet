# Insurance Intelligence subscription

## One-time setup

Use the owner-selected Stripe test environment and a development Auth project first. Keep public test checkout off production. Set the four private environment variables in the host's secret manager. Production requires live credentials and a separate webhook signing secret. Never edit the CRM billing variables or expose server values to the browser. Do not copy sandbox customer bindings into production.

| Variable | Value |
|---|---|
| INTELLIGENCE_STRIPE_KEY | Restricted key for the specific account with access to customers (read, write and deletion for account erasure), prices, products, read access to Tax Settings and Tax Registrations, Checkout Sessions, Billing Portal configurations and sessions, subscriptions, invoice payments and charges. Allow reads for expanded invoices and PaymentIntents. |
| INTELLIGENCE_STRIPE_PRICE_ID | Dedicated active EUR per-unit licensed monthly price of 4900 cents with one unit, inclusive tax behavior and both product and price metadata `service=policywallet_insurance_intelligence`. The product must be active and use the approved business software code txcd_10103001. Do not rotate this price while existing contracts use it without migrating or grandfathering them. |
| INTELLIGENCE_STRIPE_PORTAL_ID | Active non-default portal configuration with metadata `service=policywallet_insurance_intelligence` and hosted login disabled. Enable payment method changes, invoice history and cancellation at period end. Disable plan changes, discounts and retention offers. |
| INTELLIGENCE_STRIPE_WEBHOOK_SECRET | Signing secret for the snapshot event destination below, unique to this deployment. |

Use the app deployment's HTTPS origin and path `/api/v1/billing/intelligence/webhook`. The production origin is `https://app.policywallet.gr`. Match the installed Stripe SDK version. For local testing, use the Stripe CLI forwarding to localhost port 3000 with its own signing secret and only a sandbox key.

Subscribe to the following events.

- checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed
- invoice.paid, invoice.payment_failed, invoice.payment_action_required, invoice.voided
- customer.subscription.created, customer.subscription.updated, customer.subscription.deleted, customer.subscription.paused, customer.subscription.resumed
- charge.refunded, charge.dispute.created, charge.dispute.closed

Confirm Stripe's receipt, failed-payment notification, retry and cancellation settings for the merchant before activation. Configure customer self-service payment updates. Check existing products before changing any account-wide behavior. The Stripe account controls email delivery. Enable only the approved payment methods for the checkout. Verify invoice and tax handling with the merchant before going live. Automatic tax is enabled at Checkout. Require an active Stripe Tax account and an active Greek registration in the same mode. Verify the merchant’s actual registrations before using live mode. Test settings never activate live tax. The app does not file tax returns.

## Release verification

1. Check agent signup, sign-in and the price in both languages. A missing setting or invalid price must prevent purchase. Ensure the price on Checkout matches the approved monthly total. An agent starting twice should reach a single session. A dashboard user without the agent role must never reach checkout.
2. With Stripe test payments, test failure, required authentication, successful payment, asynchronous completion and abandonment. Confirm a signed webhook arrives, the paid report opens, and no existing PolicyWallet plan changed. Reload without the return link. Replay the event. Confirm no duplicate subscription and no second entitlement. Try a forged return link while unpaid.
3. Check portal card changes, invoice history, renewal, failed renewal and recovery, end-of-period cancellation, expiry, full refund, dispute, and a subsequent new purchase. Simulate an interrupted webhook. Compare the current invoice and its charge with the bound customer's access after a reload.
4. Only after approval repeat configuration in live mode and deploy. Verify the public routes and logged-in price without placing a real order. Keep the previous deployment available. To stop new purchases archive the price in Stripe. Keep the webhook, key, price ID and portal configured for subscribers.

## Verified test scope

The published price is a single value in `lib/intelligence/plan.ts`. Static pages refresh their sales availability after five minutes. The server verifies the price, currency, interval, tax, product and portal again on purchase. An unavailable service keeps the rate visible with a closed-sales notice and subscriber sign-in. Existing paid customers can still manage their subscription when new sales are paused.

The shared test environment uses lookup key `pw_insurance_intelligence_individual_eur_month_49`. Find the dedicated portal by the service metadata above. In the approved test account the standard Greek registration and the business software product produced a standard-rated test invoice with €39.52 net, €9.48 tax and €49 settled. The API test session and API-paid subscription were separate. Signed delivery to a deployed endpoint and a card payment from the hosted page remain separate acceptance checks.

## Runtime

A dedicated customer is linked to one claimed agent identity in admin-managed Auth metadata before creating a session. The invoice receipt is separate from previously paid named seats. Events are signed and deduplicated. Every server read reconciles the authoritative subscription and invoice payment, including after a missed or stale event. A return URL or a cached receipt alone cannot grant access. A full refund or dispute blocks access. Refunding one invoice does not itself cancel future Stripe renewals. Subscription management remains available via the portal for linked customers. Account erasure removes the dedicated customer before removing their Auth account.
