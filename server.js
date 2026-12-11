// Start the Swapsy server. Settings come from environment variables (see .env.example).
const path = require('node:path');
const fs = require('node:fs');

// Load a local .env file if there is one (production hosts set real env vars instead).
const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const { open } = require('./db');
const { createApp } = require('./app');

const env = process.env;
const port = Number(env.PORT) || 3000;
const dataDir = env.DATA_DIR || path.join(__dirname, 'data');
const prod = env.NODE_ENV === 'production';

let stripe = null;
if (env.STRIPE_SECRET_KEY) {
  stripe = require('stripe')(env.STRIPE_SECRET_KEY);
  if (!env.STRIPE_WEBHOOK_SECRET) console.warn('STRIPE_WEBHOOK_SECRET is not set: payments still confirm when buyers return from Stripe, but set it for reliability.');
} else if (prod) {
  console.error('STRIPE_SECRET_KEY is required in production. Refusing to start in demo-payment mode.');
  process.exit(1);
} else {
  console.log('No STRIPE_SECRET_KEY: running in demo mode, offers are marked paid without charging.');
}

const db = open(dataDir);
const app = createApp({
  db,
  stripe,
  config: {
    feeCents: Number(env.TRADE_FEE_CENTS) || 100,
    baseUrl: (env.BASE_URL || `http://localhost:${port}`).replace(/\/$/, ''),
    adminEmail: env.ADMIN_EMAIL || '',
    uploadDir: env.UPLOAD_DIR || path.join(dataDir, 'uploads'),
    secureCookies: prod,
    webhookSecret: env.STRIPE_WEBHOOK_SECRET || '',
  },
});

const timer = setInterval(() => app.locals.sweep().catch((e) => console.error('sweep failed', e)), 15 * 60e3);
timer.unref();
app.locals.sweep().catch(() => {});

app.listen(port, () => console.log(`Swapsy running at http://localhost:${port}`));
