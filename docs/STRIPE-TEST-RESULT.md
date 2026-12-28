# Real sandbox payment verification

Verified 2026-12-28T05:26:43.475Z.

- Reference: HID-20261228-7096C2DE.
- Authorized synthetic deposit: USD 1.00; Stripe sandbox, livemode false.
- App inquiry, owner authentication, quote approval and hosted Checkout creation succeeded through production API routes.
- Completed hosted Checkout with Stripe's published test card in the browser. No real funds moved.
- Stripe reports Checkout complete and payment_status paid.
- Real CLI-forwarded checkout.session.completed webhook returned HTTP 200.
- App persisted paid status, timestamp and provider payment ID. Exactly one payment.confirmed audit entry and one applied event were saved.
- Customer return page visibly showed Payment confirmed.
- Another Checkout attempt for the paid quote returned 409; an invalid webhook signature returned 400.
- No API or webhook secret was printed. Original inquiry records remain intact.

This verifies local sandbox processing only. The CLI listener must remain running for localhost deliveries. Production requires its own HTTPS webhook endpoint/signing secret and owner-approved merchant setup.

## Hosted domain verification — 2026-12-28

The public website now has its own HTTPS webhook and signing secret. A USD 1 sandbox payment for synthetic reference HID-20261228-2702C386 completed on the live domain and displayed Payment confirmed. Stripe reports complete/paid, livemode false and zero pending webhook deliveries.

Equivalent signed retries with different JSON formatting/delivery counters returned 200 after correcting raw-byte deduplication. Changed event type/resource, invalid signatures and environment mismatches remain rejected. The final recovery snapshot had one paid quote, one payment event and exactly one confirmation audit. All 110 backend tests, typecheck and lint passed. Real merchant charges remain disabled.
