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

The selected test environment uses lookup key `pw_insurance_intelligence_individual_eur_month_49`. Find the dedicated portal by the service metadata above. On 23 December 2026, a temporary verified agent signed into the full Vercel QA app and started a subscription from Market Desk. Hosted Checkout and the automatic renewal each settled €39.52 net plus €9.48 VAT on the same subscription. Customer Portal cancellation preserved the paid term. At expiry the existing session and a fresh sign-in both showed the subscription offer with no market content. No third invoice was issued.

The Vercel QA receiver verified the signatures and forwarded the original signed payloads to the protected Preview. All seven event IDs matched processed rows in the development database. The test read Supabase Auth after the invoice and deletion events, before each subsequent Market Desk request. The first return stopped at a neutral page and the report was closed during renewal and expiry. No event replay or manual receipt update was needed. The temporary agent was removed after testing.

### Renewal retest

The first run exposed a gap between the start of the new period and the first collection attempt. The update keeps the prior receipt unchanged while Stripe prepares a consecutive automatic renewal. The server verifies the same customer, subscription, monthly price, billing periods, prior invoice and captured charge. It also checks for refunds, disputes, cancellation, collection holds and invoice errors. The invoice must be an unattempted, automatically advancing draft or open invoice for €49. First purchases require payment.

This waiting period ends at the first charge attempt or 24 hours after the prior paid period ends, whichever comes first. The limit is fixed. Page visits and repeated webhooks cannot restart it. Only a verified payment can issue a new receipt. An unsuccessful charge removes access and leaves the billing portal available. A visible report rechecks at the paid boundary and every 60 seconds during collection. Returning to a visible tab resumes those checks.

A new signed-in test agent bought one subscription in Vercel QA on 23 December 2026. Both renewal drafts retained the preceding receipt. The first renewal paid €49 and the open report displayed the new date. The next invoice received a decline on its first attempt. The subscription became `past_due`, the receipt cleared and the open page locked with a billing portal link. A reload confirmed the lock. No manual page refresh was required for either outcome. All ten signed events returned HTTP 200 and matched processed rows in the development database. No event replay, forced payment or receipt edit was needed.

The test used Stripe's simulated time. It does not measure live collection delays. After observing the decline, the tester canceled the test subscription to stop retries, verified a separate deletion event and removed the temporary identity. The 24-hour limit and recovery after a later successful payment also have unit coverage.

The final QA deployment uses ordinary redirects and customer creation. Its only public ingress for billing is the test webhook receiver. The trusted route targets a specific protected deployment. Retarget and verify it after a QA redeploy. QA uses local rate limits for one tester and has no scheduled jobs. No changes were made to production.

### Repeating the clock test

1. Use the test-only key and a new test customer on a Stripe Test Clock. Allow Test Clocks read access for the test runtime and write access for the test runner. Never grant this permission for live billing. Keep customer ownership tied to the synthetic agent. Do not seed a subscription or a receipt.
2. Start the purchase from the agent's market desk. Verify the Stripe sandbox, account and €49 monthly amount before using a Stripe test card. Confirm one paid invoice and exactly one subscription.
3. Advance just past the paid boundary. Wait for the clock to become ready. Check the draft, zero payment attempts, unchanged receipt, renewal notice and visible report. Advance beyond automatic collection. Check the paid invoice, consecutive period, updated receipt and renewed date on the open page. Live subscriptions always use server time.
4. For a decline, select the [Stripe card that fails after attachment](https://docs.stripe.com/testing#declined-payments) in the customer portal. Repeat the two clock steps. Verify a preserved receipt during the draft, then a failed payment, cleared receipt, locked report and management link without another purchase offer. Check webhook results before cleanup. Cancel the synthetic subscription after collecting evidence.
5. Test scheduled cancellation separately on a paid subscription. Cancel in the portal, verify access through term and advance past the cancellation time. Check for zero active subscriptions, no new invoice, a cleared receipt and a locked report after a fresh login.

## Runtime

A dedicated customer is linked to one claimed agent identity in admin-managed Auth metadata before creating a session. The invoice receipt is separate from previously paid named seats. Events are signed and deduplicated. Every server read reconciles the authoritative subscription and invoice payment, including after a missed or stale event. A return URL or a cached receipt alone cannot grant access. A full refund or dispute blocks access. Refunding one invoice does not itself cancel future Stripe renewals. Subscription management remains available via the portal for linked customers. Account erasure removes the dedicated customer before removing their Auth account.
