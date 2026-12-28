# Activate store payments

Hosting and verified-staff email stay on Cloudflare Free. Stripe charges its standard processing fees for successful live payments; do not enable optional paid products for this integration.

## Owner steps

1. Open [Stripe business activation](https://dashboard.stripe.com/account/onboarding). The store's legal owner supplies business verification, customer-facing details, payout bank information and two-step authentication directly to Stripe, and accepts Stripe's terms. A sandbox cannot receive real payments.
2. Connect that live merchant account to the Stripe plugin. Confirm the account represents this store before switching the website. The current Green Key & Company sandbox remains a development environment.
3. Create a restricted live key for the hosted Checkout integration using [Stripe's key settings](https://dashboard.stripe.com/apikeys). Grant only the integration's required permissions; test the equivalent permissions in the sandbox. Store it in the private vault as `STRIPE_LIVE_SECRET_KEY`.
4. Register the live endpoint below in [Workbench webhooks](https://dashboard.stripe.com/workbench/webhooks). Store its dedicated signing secret as `STRIPE_LIVE_WEBHOOK_SECRET`. Do not use the local CLI or sandbox signing secret.

## Exact webhook configuration

URL: `https://thehomeimprovementdepot.com/api/payments/webhook`

Events:

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `checkout.session.async_payment_failed`
- `checkout.session.expired`

The installed Stripe SDK uses API version `2026-12-16.endive`. Match the endpoint's event version. Fulfillment verifies a fresh Checkout Session and the approved quote before marking payment paid; a browser return never settles a payment.

## Operator activation

Before changing production, verify the selected account ID, its store/business identity, `charges_enabled`, `payouts_enabled`, submitted business details and any outstanding verification requirements. Keep the existing encryption key and database unchanged.

Only after the account and both live secrets are ready, atomically update the private Cloudflare configuration:

```dotenv
STRIPE_MODE=live
PAYMENTS_ENABLED=true
PAYMENTS_LIVE_APPROVED=true
STRIPE_SECRET_KEY=<live key from the vault>
STRIPE_WEBHOOK_SECRET=<live endpoint secret from the vault>
```

These names are Cloudflare secrets, not client-side variables. Never commit a completed configuration or paste keys in chat. Existing sandbox quotes cannot become live charges because each quote is bound to its original mode.

After deployment, verify HTTPS, private quote access, live-mode configuration and invalid-signature rejection. A real payment test requires the owner's chosen amount and authorization; Stripe test cards are for sandboxes. Do not report live settlement as tested before an actual provider-confirmed live payment.

References: [go-live checklist](https://docs.stripe.com/get-started/checklist/go-live), [key security](https://docs.stripe.com/keys-best-practices), [pricing](https://stripe.com/pricing).
