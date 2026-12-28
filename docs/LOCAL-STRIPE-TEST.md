# Local Stripe sandbox test

The official Stripe plugin/MCP connection is authenticated. It cannot read your personal vault or inject its keys into the local app. The official Stripe CLI 1.57.0 is installed privately under `.local/stripe-cli` for localhost webhook forwarding.

1. Open the project terminal and run `npm run stripe:connect`.
2. Copy the **test** secret/restricted key from your vault and paste it at the hidden prompt. Never paste it in chat. An already injected `STRIPE_SECRET_KEY` is used automatically.
3. The helper connects the CLI in test mode, captures its signing secret without displaying it, and atomically saves both keys to ignored `.env.local` with private permissions. It preserves the existing data encryption key, forces live approval off, and enables test checkout only after receiving a signing secret. A restricted key needs Checkout permissions and the CLI-session permission for local forwarding.
4. Keep that terminal running. Have Codex restart the app so it loads the new settings.
5. Create a clearly labeled synthetic inquiry and approve a small test quote. Open its private link, complete hosted test Checkout, and verify the app records `paid` from the actual signed webhook. A generic `stripe trigger` event has no approved quote association and is expected to be rejected.

The listener forwards only the four supported Checkout session events to `http://127.0.0.1:3000/api/payments/webhook`, using the latest provider API version. No public tunnel or Dashboard webhook registration is needed for this local test. A deployed website requires its own HTTPS webhook endpoint and separate signing secret.

Helper checks used only stubbed provider output: live-key refusal, preservation of existing configuration, private file permissions, duplicate removal, safe signing-secret capture, no secret output/command arguments, and symlink refusal. Real connection and payment confirmation remain pending until the vault key is supplied.

References: [Stripe local webhook listener](https://docs.stripe.com/cli/listen) and [Stripe test payments](https://docs.stripe.com/testing).

## Completed verification

The vault key has now been connected. A real USD 1.00 sandbox Checkout and actual signed webhook succeeded; see [results](STRIPE-TEST-RESULT.md). The earlier pending note describes the helper-only check before this provider test.
