# imprint shop backend

The website (`landing/`) stays static on Netlify. Ordering adds:

| Piece | Where | Cost |
|---|---|---|
| Sign-in (Google, email + password with a mobile number, hidden guest accounts) | Firebase Auth | free |
| Orders, customers, daily counters | Firestore | free tier |
| Original print files + previews | Firebase Storage | free up to 5 GB (Blaze plan) |
| Pricing, payments, marking orders paid | Netlify Functions (`backend/functions`) | free tier |
| Payments | Cashfree | ~2% per payment (0% on the new-merchant offer) |
| New-order email to you | Resend | free (3,000/month) |

Prices live in `landing/js/pricing.js`. The server charges from that file, so a browser can't change the amount.

## How an order flows

1. **Builder → cart.** The design settings and the customer's *original* files are kept in the browser (IndexedDB) until checkout.
2. **Checkout.** The browser signs in as a guest if needed, and `create-order` checks the cart, prices it and saves the order as `pending_payment`. It then opens a Cashfree order.
3. **Upload.** The browser uploads each original file (never resized) plus a preview to `orders/{orderId}/{item}/…`. Only that buyer can upload, and only while the order is unpaid.
4. **Pay.** Cashfree's checkout popup. `verify-payment` asks Cashfree whether the order is paid (and for how much) and marks it `paid`. The signed `cashfree-webhook` does the same if the buyer closes the tab. Either way the order is marked paid exactly once, and you get an email.
5. **You.** `/admin` → Orders → open the order → **Download** each original file. Set the status (Printing → Shipped with tracking → Delivered); the customer sees it on their order page.

## Run it locally (no accounts needed)

Uses the Firebase emulators and fake payments ("Pay (test)" button).

```bash
cd backend && npm install
# terminal 1, Firebase emulators (needs Java 21+; Homebrew's openjdk works):
JAVA_HOME=/opt/homebrew/opt/openjdk PATH=/opt/homebrew/opt/openjdk/bin:$PATH npx firebase emulators:start --project demo-imprint
# terminal 2, from nfc-writer/: website + functions on http://localhost:8888
npx netlify-cli@17 dev --offline
# make an account admin (after creating it on the site):
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIREBASE_PROJECT_ID=demo-imprint node scripts/make-admin.mjs 98765XXXXX
```

The Emulator UI at http://127.0.0.1:4000 shows users, orders and files. `nfc-writer/.env` (git-ignored) holds the local settings.

## Go live

### 1. Firebase
1. Create a project at console.firebase.google.com. Switch it to **Blaze** and add a **budget alert** (e.g. ₹100) under Billing → Budgets. Alerts only email you; they don't stop charges.
2. **Build → Authentication → Sign-in method:** enable **Email/Password** (sign-in plus free "forgot password" emails; the mobile number is saved on the profile), **Google**, and **Anonymous** (guest checkout). Under Settings → Authorized domains, add `imprint.3ambuilds.com`.
3. **Firestore:** create the database (production mode). `asia-south1` (Mumbai) is closest to customers.
4. **Storage:** create the default bucket. The free 5 GB applies to US buckets (`us-central1`, `us-east1`, `us-west1`), so pick one of those to stay at ₹0.
5. **Project settings → Your apps → Web app:** copy `firebaseConfig` into `LIVE_FIREBASE` in `landing/js/config.js`. These values are public; the rules protect the data.
6. Deploy the security rules and index:
   ```bash
   cd backend && npx firebase deploy --only firestore,storage --project YOUR_PROJECT_ID
   ```
7. **Project settings → Service accounts → Generate new private key.** Put three of its fields in Netlify (next step) and then delete the downloaded file. Never commit it.

### 2. Netlify environment variables
Site settings → Environment variables:

| Name | Value |
|---|---|
| `FIREBASE_PROJECT_ID` | project id |
| `FIREBASE_CLIENT_EMAIL` | `client_email` from the key file |
| `FIREBASE_PRIVATE_KEY` | `private_key` from the key file (the whole `-----BEGIN…` block) |
| `FIREBASE_STORAGE_BUCKET` | e.g. `your-project.firebasestorage.app` |
| `CASHFREE_APP_ID` / `CASHFREE_SECRET_KEY` | Cashfree → Developers → API keys (start with test keys) |
| `CASHFREE_ENV` | `sandbox` with test keys, `production` with live keys |
| `RESEND_API_KEY` | resend.com → API keys |
| `ADMIN_EMAIL` | where new-order emails go (with Resend's test sender it must be your Resend login email) |
| `EMAIL_FROM` | sender for all emails, e.g. `imprint <orders@3ambuilds.com>` (domain verified in Resend) |
| `SUPPORT_EMAIL` | where customer replies go |
| `ORDER_LINK_SECRET` | optional. Signs the private order links in customer emails. Without it they're signed with the service-account key; changing either one breaks links already sent |

Never set `PAYMENTS_MODE` on Netlify. Mock payments also need the emulators, so they can't switch on live anyway.

### 3. Cashfree
1. Get **test** keys first (`CASHFREE_ENV=sandbox`). Place an order on the live site with a test card or UPI to check the whole flow.
2. Each order tells Cashfree where to send its webhook (`/.netlify/functions/cashfree-webhook`), signed with your secret key, so no webhook secret is needed. You can also add that URL under Developers → Webhooks.
3. Whitelist `imprint.3ambuilds.com` in Cashfree (Developers → Whitelisting) or the checkout won't open on live.
4. To accept real payments, finish KYC, switch to live keys and set `CASHFREE_ENV=production`. Cashfree checks the site has Terms, Privacy, Refund, Shipping and Contact pages.
5. Then set `PAYMENTS_LIVE = true` in `landing/js/config.js`.

### 4. Make yourself admin
Sign in on the site (Google or email), open `/admin`, and it shows your user id. In Firestore, create collection `admins` → document with that id (any field, e.g. `label: "me"`).

### 5. Optional
- `GA_ID` in `landing/js/config.js` for Google Analytics (traffic sources, devices).
- `SUPPORT_EMAIL` in `landing/js/config.js`, shown on order pages for questions.

## Deploy
From `nfc-writer/` (uses `netlify.toml`: publishes `landing/`, bundles `backend/functions`):
```bash
npx netlify-cli@17 deploy --prod --site ffa4574c-b053-40a2-9060-29ca3f160639
```

### Promo codes
Firestore → collection `promos` → document id = the code in capitals (e.g. `DIWALI10`). Fields:

| Field | Example | Meaning |
|---|---|---|
| `kind` | `percent` / `flat` / `each` | % off the cards, ₹ off the cards, or a fixed ₹ price per card |
| `value` | `10` | the number for `kind` |
| `freeShipping` | `true` | optional |
| `active` | `true` | set `false` to switch a code off |
| `adminOnly` | `true` | only admin accounts can use it (for test codes) |
| `maxUses` | `100` | optional limit; `uses` counts paid orders |
| `expiresAt` | timestamp | optional |

The cart checks codes with `check-promo`; `create-order` checks again before charging. The total never goes below ₹1.
