# Swapsy

A clothing-swap marketplace. People list clothes, offer one of their items for someone else's, and pay a flat **$1 trade fee**. The fee is held on their card when they make the offer, **charged only if the other person accepts**, and released if the offer is declined, withdrawn or expires (after 6 days).

## Features

- Shop feed with search, categories, brand chips, size, condition and value filters, sorting, and a "following" feed
- Item pages with up to 4 photos, description, seller rating, more from the seller and similar items
- Profiles with bio, location, star rating, reviews, trade count, followers and following
- Private messages, optionally about a specific item
- Likes and a Saved page
- Trade offers with the fee held, charged on acceptance and released otherwise; shipping addresses and tracking shared after acceptance; reviews after each trade
- Owner earnings page

`npm run build:demo` writes `dist/demo.html`, a single-file version of the site that runs on sample data in the browser (no server), for showing people what it looks like.

## Try it on your computer

Install Node.js 22.13 or newer (nodejs.org), then in this folder run:

```bash
npm install
```

```bash
ADMIN_EMAIL=you@example.com npm start
```

Open http://localhost:3000. Without Stripe keys it runs in **demo mode**: a yellow banner shows and offers go through without charging anyone. Sign up with the `ADMIN_EMAIL` address to see the Earnings page.

## Put it online (about 30 minutes)

You need three things: a host to run the server, a Stripe account to collect fees, and your domain.

### 1. Stripe (to collect the $1 fees)
1. Create an account at stripe.com and finish account activation (bank details for payouts).
2. Developers → API keys: copy the **secret key** (`sk_live_...`). Use the `sk_test_...` key first to try it with test cards.
3. You'll add the webhook in step 3, once the site has an address.

### 2. Hosting (Render is the easiest; Railway or Fly.io also work)
1. Put this folder in a GitHub repository (don't upload `node_modules`, `data` or `.env`; the `.gitignore` already leaves them out).
2. For a free test, open https://render.com/deploy?repo=https://github.com/noahhhpetracci-sys/swapsy and click through. It uses `render.yaml`, which runs on the free plan in demo-payment mode; data resets on every restart.
   **Going live:** in the Render dashboard, switch the service to the Starter plan (about $7 a month), add a disk mounted at `/var/data`, and add the variables below plus `NODE_ENV=production` and `DATA_DIR=/var/data`. The disk is needed because the database and photos are stored there.
3. Fill in the environment variables it asks for:
   - `BASE_URL`: your domain, e.g. `https://swapsy.com`
   - `ADMIN_EMAIL`: the email you'll sign up with
   - `STRIPE_SECRET_KEY`: from step 1
   - `STRIPE_WEBHOOK_SECRET`: fill in after step 3 below

Any host that runs Docker works too: the `Dockerfile` is ready. Mount a persistent volume at `/var/data`.

### 3. Domain and webhook
1. In Render: your service → Settings → Custom Domains → add your domain, then add the DNS records it shows at the company you bought the domain from. HTTPS is set up automatically.
2. In Stripe: Developers → Webhooks → Add endpoint → `https://yourdomain.com/api/stripe/webhook`, event `checkout.session.completed`. Copy the signing secret (`whsec_...`) into `STRIPE_WEBHOOK_SECRET` and redeploy.
3. Visit your site, sign up with your `ADMIN_EMAIL`, and make a test trade between two accounts.

## How much you actually keep

Stripe charges about 2.9% + 30¢ per successful card payment in the US, so a $1 fee nets roughly **$0.67**. Holds that are released (declined or expired offers) are not charged. To keep more per trade, raise `TRADE_FEE_CENTS` (e.g. `150` for $1.50).

## Before you launch

- Add terms of service and a privacy policy (you store emails and shipping addresses).
- Decide how you'll handle disputes, such as an item never arriving. Each person's tracking number is recorded on the trade.
- Back up the `/var/data` disk regularly (Render offers disk snapshots).

## Development

```bash
npm test
```

The tests cover accounts, listings, photo checks, the full trade flow, and the Stripe hold, charge and release logic (using a fake Stripe client).

| File | What it does |
| --- | --- |
| `server.js` | Starts the server, reads settings |
| `app.js` | All API routes, payments, security |
| `db.js` | SQLite database tables |
| `public/` | The website (HTML, CSS, browser JS) |
