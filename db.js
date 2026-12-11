// SQLite database (built into Node 22). One file, kept in DATA_DIR.
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');

function open(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, 'swapsy.db'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      handle TEXT NOT NULL UNIQUE,
      pass_hash TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY,
      owner_id INTEGER NOT NULL REFERENCES users(id),
      title TEXT NOT NULL,
      brand TEXT NOT NULL DEFAULT '',
      size TEXT NOT NULL,
      cond TEXT NOT NULL,
      kind TEXT NOT NULL,
      color TEXT NOT NULL,
      value INTEGER NOT NULL,
      wants TEXT NOT NULL DEFAULT '',
      photo TEXT,
      status TEXT NOT NULL DEFAULT 'active',  -- active | traded | removed
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS items_status ON items(status, created_at);
    CREATE INDEX IF NOT EXISTS items_owner ON items(owner_id);
    CREATE TABLE IF NOT EXISTS offers (
      id INTEGER PRIMARY KEY,
      from_id INTEGER NOT NULL REFERENCES users(id),
      to_id INTEGER NOT NULL REFERENCES users(id),
      give_item INTEGER NOT NULL REFERENCES items(id),
      get_item INTEGER NOT NULL REFERENCES items(id),
      -- awaiting_payment | pending | accepted | declined | cancelled | expired
      status TEXT NOT NULL,
      fee_cents INTEGER NOT NULL,
      checkout_session TEXT,
      payment_intent TEXT,
      from_tracking TEXT NOT NULL DEFAULT '',
      to_tracking TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      paid_at INTEGER,
      decided_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS offers_from ON offers(from_id);
    CREATE INDEX IF NOT EXISTS offers_to ON offers(to_id);
    CREATE TABLE IF NOT EXISTS fees (
      id INTEGER PRIMARY KEY,
      offer_id INTEGER NOT NULL UNIQUE REFERENCES offers(id),
      payer_id INTEGER NOT NULL REFERENCES users(id),
      amount_cents INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
  `);
  return db;
}

// Run fn inside a transaction; roll back if it throws.
function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}

module.exports = { open, tx };
