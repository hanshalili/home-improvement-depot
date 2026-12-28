# Owner handover

How to give a finished site to its owner. Part 1 is for the builder. Part 2 is for the owner and needs no technical knowledge.

*Using an AI assistant? Give it only this file. It links to the longer guides if they are needed.*

## Part 1: For the builder

**The rule:** build and test with your own email, but the owner should end up controlling every account. Never hand over by sharing your own password.

### Move each account

| What | How to hand it over | Done when |
| --- | --- | --- |
| Hosting and domain settings (Cloudflare) | [Invite the owner](https://developers.cloudflare.com/fundamentals/manage-members/manage/) as Super Administrator. If the account also holds your other projects, deploy to an account of the owner's instead. | The owner signs in with their own email |
| Domain registration | Confirm who is the registrant, who pays, and when it renews. The registrar may be a separate account. | The owner can renew it |
| Website sign-in (`/admin`) | See "Owner sign-in" below. | The owner signs in and your test login no longer works |
| Incoming email | Add the owner's inbox as a [destination address](https://developers.cloudflare.com/email-service/configuration/destination-addresses/). The owner clicks the verification link, then you point the forwarding rule to it. | A test email reaches the owner |
| New-request alerts | If alerts are set up, change `NOTIFICATION_EMAIL` in the private configuration and redeploy. | A test request alerts the owner |
| Payments (Stripe) | The business that will receive the money opens or confirms its own Stripe account and enters its own legal and bank details. Agree who that is first. Then replace the test keys and webhook secret. See [payments](PAYMENTS.md). | Stripe shows the right business and bank account |
| Code (GitHub) | [Transfer the repository](https://docs.github.com/en/repositories/creating-and-managing-repositories/transferring-a-repository) or agree that you will keep maintaining it. A transfer must be accepted within one day. | You both know who maintains it |
| Private keys and backups | Put the data key, the backup key and a fresh backup in the owner's password manager. Never use email, chat or GitHub. | The owner can open them |

> **Do not change `DATA_ENCRYPTION_KEY` during a handover.** Saved customer requests cannot be read without the original key.

### Owner sign-in

The first deployment creates one owner login from `ADMIN_EMAIL` and `ADMIN_PASSWORD_BASE64`. After that, changing those values does nothing, and there is no "change email" or "reset password" screen. `npm run setup:admin` changes only a local copy, not the live Cloudflare site.

- **New project:** test on a separate copy with your email. Use the owner's email the first time you deploy the real site.
- **Already live with your email:** a login change has to be built before handover. Do not erase the live database to get around this.

### Handover day

1. Make a backup with `npm run cloudflare:backup`.
2. Work through the table with the owner present.
3. Archive your test requests in `/admin`.
4. Send one request from the public site. Check that it appears in `/admin`, and that the alert arrives if alerts are set up.
5. Let the owner do Part 2 while you watch.
6. After the owner confirms their access, remove yours, or agree in writing what you keep. Replace any key you no longer need to know, except the data key.

### Reusing this for another store

Change the domain and Worker name in `cloudflare.config.ts`, and the Worker name in `scripts/backup-cloudflare.ts`. Replace the store details in `data/`, `lib/seo.ts`, the footer, and the contact and privacy pages. Use new keys and your own photos and branding. Follow the [deployment guide](CLOUDFLARE-LAUNCH.md) to publish.

## Part 2: For the owner

### How your site works

1. A customer browses products and sends a request.
2. The request is saved in your private workspace.
3. You contact the customer and agree on the work and price.
4. If you want online payment, you create a payment link and send it to them.
5. Stripe takes the payment and sends the money to the bank account set up in Stripe.

The site never charges anyone by itself, and an appointment is not booked until you confirm it.

### Everyday tasks

Go to your website address followed by `/admin` and sign in.

| I want to | Do this |
| --- | --- |
| See new requests | Open **Inquiries** and select a name |
| Track a job | Change **Project status**: new, contacted, in progress, completed or archived |
| Hide a product | Open **Products**, find it, and choose **Hide product**. **Publish product** brings it back. |
| Ask for a payment | Open the request, enter the agreed amount and description, choose **Prepare payment request**, then **Copy link** and send it yourself |
| Cancel a payment link | Choose **Revoke unused link** before the customer starts paying |
| Check a payment or give a refund | Sign in to Stripe |
| Change text, prices or photos | Ask whoever maintains the site |

Try it once: send yourself a request from the public site, find it in **Inquiries**, then archive it.

### Your accounts

| Account | What it does |
| --- | --- |
| Website `/admin` | Requests, products and payment links |
| Cloudflare | Keeps the site online and forwards your domain email |
| Domain registrar | Keeps your web address. **If it is not renewed, the site and email stop.** |
| Stripe | Card payments, refunds and payouts |
| GitHub | Stores the website's code |

### Stay safe

- Use a different password for each account and turn on two-step sign-in for Cloudflare, Stripe, GitHub and your email.
- Keep the private keys in your password manager. Nobody needs them by email or chat.
- Send a payment link only to the customer it is for.
- Ask your maintainer how often backups are made. They are not scheduled automatically in the Cloudflare setup.

### If something goes wrong

| Problem | First step |
| --- | --- |
| No alert email | Check `/admin`. Requests are saved there even if the email fails. |
| Payment looks unpaid | Check Stripe before asking the customer to pay again |
| Cannot sign in | Contact your maintainer. There is no reset button yet. |
| Site is down | Check that the domain is renewed, then contact your maintainer |
