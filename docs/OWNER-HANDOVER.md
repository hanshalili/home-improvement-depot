# Owner handover

How to give the finished site to its owner. Part 1 is for the builder. Part 2 is for the owner and needs no technical knowledge.

> **Where it stands:** requests, the dashboard and email alerts are live. Online ordering through Shopify is planned and **not live yet**. Steps marked *(Shopify)* apply once it is.

## Part 1: For the builder

Build and test with your own email, then give the owner control of every account. Never hand over by sharing your password.

| What | How to hand it over | Done when |
| --- | --- | --- |
| Cloudflare (hosting, domain settings) | [Invite the owner](https://developers.cloudflare.com/fundamentals/manage-members/manage/) as Super Administrator. If the account holds your other projects, use a separate account for the owner. | The owner signs in with their own email |
| Domain name | Confirm who it is registered to, who pays, and when it renews | The owner can renew it |
| Dashboard sign-in (`/admin`) | Sign in, open the **Sign-in & people** tab, then **Change sign-in email or password**, enter the owner's email, and let the owner type the new password | The owner signs in on their own device and your old login no longer works |
| Incoming email and alerts | Add the owner's inbox as a [destination address](https://developers.cloudflare.com/email-service/configuration/destination-addresses/) and have them click the verification link. Point the forwarding rule and `NOTIFICATION_EMAIL` to it, then [redeploy](CLOUDFLARE-LAUNCH.md). | A test email and a test request both reach the owner |
| Store account *(Shopify)* | Add the owner as a user, then [change the store owner](https://help.shopify.com/en/manual/your-account/manage-orgs-and-stores/change-transfer-ownership). They enter their own business, tax and bank details. | Shopify shows the right owner and bank account |
| Code (GitHub) | [Transfer the repository](https://docs.github.com/en/repositories/creating-and-managing-repositories/transferring-a-repository), or agree that you will maintain it | You both know who maintains it |
| Private keys | Put the data key, backup key and a fresh backup in the owner's password manager. Never use email, chat or GitHub. | The owner can open them |

> **Two warnings**
>
> - **Dashboard sign-in:** check the new email carefully, and confirm it in Cloudflare first. The "Forgot password" link is sent there. If the second step is on, turn it off so the owner can set it up on their own phone.
> - **Data key:** never change `DATA_ENCRYPTION_KEY`. Saved customer requests cannot be read without the original.

### Handover day

1. Back up the site with `npm run cloudflare:backup`.
2. Work through the table with the owner present.
3. Archive your test requests, then send one new request and check that the owner gets it.
4. *(Shopify)* Place one small real order and refund it.
5. Let the owner try Part 2 while you watch.
6. Once their access works, remove yours or agree in writing what you keep.

## Part 2: For the owner

### How your site works

1. A customer browses products and sends a request.
2. The site saves it and emails you.
3. You sign in, contact the customer, and agree on the work and price.

An appointment is not booked until you confirm it.

**What Shopify will add:** customers will be able to order and pay online. You will manage prices, stock, orders and refunds in Shopify. Quote and design requests will stay in your dashboard.

### Everyday tasks

Go to your website address followed by `/admin` and sign in.

| I want to | Do this |
| --- | --- |
| See new requests | Press **Open this request** in the alert email, or open **Inquiries** and select a name |
| Answer a quote request | Open it and follow "Before you send the quote". **Email the quote** opens your own email with the order filled in; type the prices over the blanks and send |
| Print an order | Open it and press **Print** |
| Track a job | Change **Project status** |
| Hide or show a product | Open **Products**, then choose **Hide product** or **Publish product** |
| Change my sign-in email or password | Open the **Sign-in & people** tab, then **Change sign-in email or password** |
| Change text or photos | Ask whoever maintains the site |

Try it once: send yourself a request from the public site, find it in **Inquiries**, then archive it.

### Your accounts

| Account | What it is for |
| --- | --- |
| Website `/admin` | Requests and which products show |
| Cloudflare | Keeps the site online and forwards your email |
| Domain registrar | Keeps your web address. **If it is not renewed, the site and email stop.** |
| GitHub | Stores the website's code |
| Shopify, once live | Prices, stock, orders, payments and refunds |

Use a different password for each one and turn on two-step sign-in where it is offered. Nobody needs your passwords or private keys by email or chat.

### If something goes wrong

| Problem | First step |
| --- | --- |
| No alert email | Check `/admin`. Requests are saved there even if the email fails. |
| Cannot sign in | Use "Forgot password?" on the sign-in page. No phone? Use a backup code. If neither works, contact your maintainer (see "Signing in to the dashboard"). |
| Site is down | Check that the domain is renewed, then contact your maintainer |
| Worried about losing data | Ask your maintainer when the last backup was made. They are not scheduled automatically. |

## Signing in to the dashboard

- **Second step.** In the **Sign-in & people** tab of `/admin`, open "Second sign-in step", scan the code with an authenticator app and save the ten backup codes. Nothing changes until a code from the phone has been checked. A backup code works once in place of the phone.
- **Forgot password.** The link on the sign-in page emails a one-time link, valid for 30 minutes, to the owner's sign-in email. On Cloudflare's free email plan that address must be a confirmed destination address, so confirm a new address in Cloudflare before changing the sign-in email to it. The second step still applies after a password change.
- **Other people.** In the same tab, under "People with access", the owner makes an invitation link and passes it on. An invited person manages products, prices and requests under their own name, and can be removed at any time. If they forget their password or lose their phone, invite the same email again.
- **Locked out of everything.** Whoever controls the Cloudflare account can publish the website once with a new recovery value: `OWNER_RECOVERY=$(openssl rand -hex 16) npm run cloudflare:build`, then deploy as usual. This turns off the owner's second step once and signs everyone out. To set a new password at the same time, put `ADMIN_EMAIL` and `ADMIN_PASSWORD_BASE64` in the private secrets file for that publish, then empty the password again. Customer requests are not affected.
