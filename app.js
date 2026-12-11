// Swapsy HTTP app. createApp() is used by server.js and by the tests.
const express = require('express');
const multer = require('multer');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { tx } = require('./db');

const KINDS = ['tee', 'hoodie', 'jacket', 'jeans', 'dress', 'skirt', 'sneaker', 'cap', 'bag'];
const CONDS = ['Like new', 'Good', 'Worn in'];
const CATS = { men: ['tee', 'jeans', 'hoodie', 'jacket'], women: ['dress', 'skirt'], shoes: ['sneaker'], outer: ['jacket', 'hoodie'], acc: ['cap', 'bag'] };
const DAY = 864e5;
const SESSION_DAYS = 30;
const OFFER_DAYS = 6; // card holds last about 7 days, so offers expire before the hold does

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (msg) => new HttpError(400, msg);

// ---------- passwords and sessions ----------
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}
function checkPassword(pw, stored) {
  const [, salt, key] = String(stored).split('$');
  if (!salt || !key) return false;
  const got = crypto.scryptSync(pw, Buffer.from(salt, 'hex'), 64);
  const want = Buffer.from(key, 'hex');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
function parseCookies(h) {
  const out = {};
  for (const part of String(h || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

// ---------- validation helpers ----------
function str(v, name, { min = 0, max = 200 } = {}) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < min) throw bad(min > 0 && !s ? `${name} is required` : `${name} is too short`);
  if (s.length > max) throw bad(`${name} is too long (max ${max})`);
  return s;
}
function intId(v) {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(404, 'Not found');
  return n;
}
// Check a file's first bytes so only real images are stored.
function sniffImage(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (buf.length > 6 && /^GIF8[79]a$/.test(buf.toString('ascii', 0, 6))) return 'gif';
  return null;
}

function createApp({ db, stripe = null, config = {} }) {
  const cfg = {
    feeCents: 100,
    baseUrl: 'http://localhost:3000',
    adminEmail: '',
    uploadDir: path.join(__dirname, 'uploads'),
    secureCookies: false,
    webhookSecret: '',
    ...config,
  };
  fs.mkdirSync(cfg.uploadDir, { recursive: true });
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // ---------- security headers ----------
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'self' https://checkout.stripe.com; base-uri 'self'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'X-Frame-Options': 'DENY',
    });
    next();
  });

  // ---------- Stripe webhook (needs the raw body, so it comes before express.json) ----------
  app.post('/api/stripe/webhook', express.raw({ type: 'application/json', limit: '1mb' }), (req, res) => {
    if (!stripe || !cfg.webhookSecret) return res.status(404).end();
    let event;
    try { event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], cfg.webhookSecret); }
    catch (e) { return res.status(400).send('Bad signature'); }
    if (event.type === 'checkout.session.completed') {
      const s = event.data.object;
      const ok = markPaid(Number(s.metadata?.offer_id), s.id, s.payment_intent, s.payment_status);
      // Paid for an offer that was already closed: release the hold straight away.
      if (!ok && s.payment_intent) stripe.paymentIntents.cancel(s.payment_intent).catch(() => {});
    }
    res.json({ received: true });
  });

  app.use(express.json({ limit: '50kb' }));
  app.use((req, res, next) => { if (!req.body || typeof req.body !== 'object') req.body = {}; next(); });

  // Block cross-site form posts: state-changing requests must come from our own origin.
  app.use((req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.headers.origin;
    if (origin && origin !== `${req.protocol}://${req.get('host')}` && origin !== cfg.baseUrl) {
      return res.status(403).json({ error: 'Cross-site request blocked' });
    }
    next();
  });

  // ---------- current user ----------
  app.use((req, res, next) => {
    const sid = parseCookies(req.headers.cookie).sid;
    req.user = null;
    if (sid) {
      req.user = db.prepare(`SELECT u.id, u.email, u.handle, u.address, u.bio, u.location FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > ?`).get(sha(sid), Date.now()) || null;
    }
    next();
  });
  const auth = (req, res, next) => (req.user ? next() : res.status(401).json({ error: 'Please log in first' }));
  const isAdmin = (u) => !!u && !!cfg.adminEmail && u.email === cfg.adminEmail.toLowerCase();

  function startSession(res, userId) {
    const token = crypto.randomBytes(32).toString('base64url');
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(sha(token), userId, Date.now() + SESSION_DAYS * DAY);
    res.cookie('sid', token, { httpOnly: true, sameSite: 'lax', secure: cfg.secureCookies, maxAge: SESSION_DAYS * DAY, path: '/' });
  }

  // Simple in-memory limit on login and signup attempts per IP.
  const attempts = new Map();
  function limit(req, res, next) {
    const now = Date.now(), key = req.ip;
    const a = (attempts.get(key) || []).filter((t) => now - t < 15 * 60e3);
    if (a.length >= 20) return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
    a.push(now); attempts.set(key, a); next();
  }

  const me = (u) => u && { id: u.id, handle: u.handle, email: u.email, address: u.address, bio: u.bio || '', location: u.location || '', admin: isAdmin(u) };

  // ---------- accounts ----------
  app.post('/api/signup', limit, (req, res) => {
    const email = str(req.body.email, 'Email', { min: 3, max: 120 }).toLowerCase();
    const handle = str(req.body.handle, 'Username', { min: 3, max: 20 }).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('Enter a valid email');
    if (!/^[a-z0-9._]+$/.test(handle)) throw bad('Username can use letters, numbers, dots and underscores');
    if (password.length < 8 || password.length > 200) throw bad('Password must be at least 8 characters');
    if (db.prepare('SELECT 1 FROM users WHERE email = ? OR handle = ?').get(email, handle)) throw new HttpError(409, 'That email or username is taken');
    const r = db.prepare('INSERT INTO users (email, handle, pass_hash, created_at) VALUES (?, ?, ?, ?)').run(email, handle, hashPassword(password), Date.now());
    startSession(res, Number(r.lastInsertRowid));
    res.json({ user: me(db.prepare('SELECT * FROM users WHERE id = ?').get(r.lastInsertRowid)) });
  });

  app.post('/api/login', limit, (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const u = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!u || !checkPassword(String(req.body.password || ''), u.pass_hash)) throw new HttpError(401, 'Wrong email or password');
    startSession(res, u.id);
    res.json({ user: me(u) });
  });

  app.post('/api/logout', (req, res) => {
    const sid = parseCookies(req.headers.cookie).sid;
    if (sid) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(sid));
    res.clearCookie('sid', { path: '/' });
    res.json({ ok: true });
  });

  const counts = (u) => u && {
    offers: db.prepare(`SELECT COUNT(*) n FROM offers WHERE to_id = ? AND status = 'pending'`).get(u.id).n,
    messages: db.prepare('SELECT COUNT(*) n FROM messages WHERE to_id = ? AND read_at IS NULL').get(u.id).n,
  };
  app.get('/api/me', (req, res) => res.json({ user: me(req.user), counts: counts(req.user), feeCents: cfg.feeCents, payments: stripe ? 'stripe' : 'demo' }));

  app.put('/api/me', auth, (req, res) => {
    const cur = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    const b = req.body;
    const address = b.address === undefined ? cur.address : str(b.address, 'Shipping address', { max: 400 });
    const bio = b.bio === undefined ? cur.bio : str(b.bio, 'Bio', { max: 300 });
    const location = b.location === undefined ? cur.location : str(b.location, 'Location', { max: 60 });
    db.prepare('UPDATE users SET address = ?, bio = ?, location = ? WHERE id = ?').run(address, bio, location, req.user.id);
    res.json({ user: me({ ...req.user, address, bio, location }) });
  });

  // ---------- profiles ----------
  const userByHandle = (h) => db.prepare('SELECT * FROM users WHERE handle = ?').get(String(h || '').toLowerCase());
  function profile(u, viewer) {
    const r = db.prepare('SELECT COUNT(*) n, AVG(stars) avg FROM reviews WHERE to_id = ?').get(u.id);
    return {
      handle: u.handle, bio: u.bio, location: u.location, created_at: u.created_at,
      rating: r.n ? Math.round(r.avg * 10) / 10 : null, reviews_count: r.n,
      trades: db.prepare(`SELECT COUNT(*) n FROM offers WHERE status = 'accepted' AND (from_id = ? OR to_id = ?)`).get(u.id, u.id).n,
      followers: db.prepare('SELECT COUNT(*) n FROM follows WHERE followee_id = ?').get(u.id).n,
      following: db.prepare('SELECT COUNT(*) n FROM follows WHERE follower_id = ?').get(u.id).n,
      is_following: !!viewer && !!db.prepare('SELECT 1 FROM follows WHERE follower_id = ? AND followee_id = ?').get(viewer.id, u.id),
      is_me: !!viewer && viewer.id === u.id,
    };
  }
  app.get('/api/users/:handle', (req, res) => {
    const u = userByHandle(req.params.handle);
    if (!u) throw new HttpError(404, 'No one with that username');
    const items = db.prepare(`SELECT ${itemCols} FROM items i JOIN users u ON u.id = i.owner_id WHERE i.owner_id = ? AND i.status = 'active' ORDER BY i.created_at DESC LIMIT 100`).all(u.id);
    const reviews = db.prepare(`SELECT r.stars, r.body, r.created_at, f.handle AS from_handle FROM reviews r JOIN users f ON f.id = r.from_id WHERE r.to_id = ? ORDER BY r.created_at DESC LIMIT 50`).all(u.id);
    res.json({ user: profile(u, req.user), items: items.map((i) => pubItem(i, req)), reviews });
  });
  app.post('/api/users/:handle/follow', auth, (req, res) => {
    const u = userByHandle(req.params.handle);
    if (!u) throw new HttpError(404, 'No one with that username');
    if (u.id === req.user.id) throw bad("You can't follow yourself");
    db.prepare('INSERT OR IGNORE INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)').run(req.user.id, u.id, Date.now());
    res.json({ user: profile(u, req.user) });
  });
  app.delete('/api/users/:handle/follow', auth, (req, res) => {
    const u = userByHandle(req.params.handle);
    if (!u) throw new HttpError(404, 'No one with that username');
    db.prepare('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?').run(req.user.id, u.id);
    res.json({ user: profile(u, req.user) });
  });

  // ---------- items ----------
  const itemCols = `i.id, i.title, i.brand, i.size, i.cond, i.kind, i.color, i.value, i.wants, i.description, i.photos, i.status, i.created_at,
    u.handle AS owner, i.owner_id, (SELECT COUNT(*) FROM likes l WHERE l.item_id = i.id) AS likes`;
  function likedSet(req) {
    if (!req.user) return new Set();
    if (!req._liked) req._liked = new Set(db.prepare('SELECT item_id FROM likes WHERE user_id = ?').all(req.user.id).map((r) => r.item_id));
    return req._liked;
  }
  function pubItem(i, req) {
    if (!i) return i;
    let photos = [];
    try { photos = JSON.parse(i.photos || '[]'); } catch { photos = []; }
    return { ...i, photos, photo: photos[0] || null, mine: !!req.user && i.owner_id === req.user.id, liked: likedSet(req).has(i.id), owner_id: undefined };
  }
  const SORTS = { new: 'i.created_at DESC', value_desc: 'i.value DESC, i.created_at DESC', value_asc: 'i.value ASC, i.created_at DESC', popular: 'likes DESC, i.created_at DESC' };

  app.get('/api/items', (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase().slice(0, 80);
    const cat = String(req.query.cat || 'all');
    const where = [`i.status = 'active'`], args = [];
    if (q) { where.push(`lower(i.title || ' ' || i.brand || ' ' || i.wants || ' ' || i.kind || ' ' || i.description) LIKE ? ESCAPE '\\'`); args.push('%' + q.replace(/[\\%_]/g, '\\$&') + '%'); }
    if (CATS[cat]) { where.push(`i.kind IN (${CATS[cat].map(() => '?').join(',')})`); args.push(...CATS[cat]); }
    if (req.query.brand) { where.push('lower(i.brand) = ?'); args.push(String(req.query.brand).toLowerCase().slice(0, 30)); }
    if (req.query.size) { where.push('lower(i.size) = ?'); args.push(String(req.query.size).toLowerCase().slice(0, 12)); }
    if (CONDS.includes(req.query.cond)) { where.push('i.cond = ?'); args.push(req.query.cond); }
    const min = Number(req.query.min), max = Number(req.query.max);
    if (min > 0) { where.push('i.value >= ?'); args.push(min); }
    if (max > 0) { where.push('i.value <= ?'); args.push(max); }
    if (req.query.following === '1' && req.user) { where.push('i.owner_id IN (SELECT followee_id FROM follows WHERE follower_id = ?)'); args.push(req.user.id); }
    const order = SORTS[req.query.sort] || SORTS.new;
    const rows = db.prepare(`SELECT ${itemCols} FROM items i JOIN users u ON u.id = i.owner_id WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT 200`).all(...args);
    res.json({ items: rows.map((r) => pubItem(r, req)) });
  });

  app.get('/api/brands', (req, res) => {
    const rows = db.prepare(`SELECT brand, COUNT(*) AS n FROM items WHERE status = 'active' AND brand != '' GROUP BY lower(brand) ORDER BY n DESC, brand LIMIT 12`).all();
    res.json({ brands: rows });
  });

  app.get('/api/items/mine', auth, (req, res) => {
    const rows = db.prepare(`SELECT ${itemCols} FROM items i JOIN users u ON u.id = i.owner_id WHERE i.owner_id = ? AND i.status != 'removed' ORDER BY i.created_at DESC`).all(req.user.id);
    res.json({ items: rows.map((r) => pubItem(r, req)) });
  });

  app.get('/api/likes', auth, (req, res) => {
    const rows = db.prepare(`SELECT ${itemCols} FROM likes lk JOIN items i ON i.id = lk.item_id JOIN users u ON u.id = i.owner_id
      WHERE lk.user_id = ? AND i.status != 'removed' ORDER BY lk.created_at DESC`).all(req.user.id);
    res.json({ items: rows.map((r) => pubItem(r, req)) });
  });

  app.get('/api/items/:id', (req, res) => {
    const it = db.prepare(`SELECT ${itemCols} FROM items i JOIN users u ON u.id = i.owner_id WHERE i.id = ? AND i.status != 'removed'`).get(intId(req.params.id));
    if (!it) throw new HttpError(404, 'Listing not found');
    const more = db.prepare(`SELECT ${itemCols} FROM items i JOIN users u ON u.id = i.owner_id WHERE i.owner_id = ? AND i.id != ? AND i.status = 'active' ORDER BY i.created_at DESC LIMIT 6`).all(it.owner_id, it.id);
    const similar = db.prepare(`SELECT ${itemCols} FROM items i JOIN users u ON u.id = i.owner_id WHERE i.kind = ? AND i.owner_id != ? AND i.status = 'active' ORDER BY abs(i.value - ?) LIMIT 6`).all(it.kind, it.owner_id, it.value);
    res.json({ item: pubItem(it, req), seller: profile(userByHandle(it.owner), req.user), more: more.map((r) => pubItem(r, req)), similar: similar.map((r) => pubItem(r, req)) });
  });

  app.post('/api/items/:id/like', auth, (req, res) => {
    const id = intId(req.params.id);
    if (!db.prepare(`SELECT 1 FROM items WHERE id = ? AND status != 'removed'`).get(id)) throw new HttpError(404, 'Listing not found');
    db.prepare('INSERT OR IGNORE INTO likes (user_id, item_id, created_at) VALUES (?, ?, ?)').run(req.user.id, id, Date.now());
    res.json({ liked: true, likes: db.prepare('SELECT COUNT(*) n FROM likes WHERE item_id = ?').get(id).n });
  });
  app.delete('/api/items/:id/like', auth, (req, res) => {
    const id = intId(req.params.id);
    db.prepare('DELETE FROM likes WHERE user_id = ? AND item_id = ?').run(req.user.id, id);
    res.json({ liked: false, likes: db.prepare('SELECT COUNT(*) n FROM likes WHERE item_id = ?').get(id).n });
  });

  function itemFields(b) {
    const item = {
      title: str(b.title, 'Title', { min: 2, max: 60 }),
      brand: str(b.brand, 'Brand', { max: 30 }),
      size: str(b.size, 'Size', { min: 1, max: 12 }),
      cond: CONDS.includes(b.cond) ? b.cond : 'Good',
      kind: KINDS.includes(b.kind) ? b.kind : 'tee',
      color: /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : '#2b3cff',
      value: Math.round(Number(b.value)),
      wants: str(b.wants, 'Would swap for', { max: 60 }),
      description: str(b.description, 'Description', { max: 1000 }),
    };
    if (!Number.isFinite(item.value) || item.value < 1 || item.value > 5000) throw bad('Value must be between $1 and $5000');
    return item;
  }
  function savePhotos(files) {
    const checked = (files || []).map((f) => ({ f, ext: sniffImage(f.buffer) }));
    if (checked.some((c) => !c.ext)) throw bad('Photos must be JPEG, PNG, WebP or GIF');
    return checked.map(({ f, ext }) => {
      const name = crypto.randomBytes(12).toString('hex') + '.' + ext;
      fs.writeFileSync(path.join(cfg.uploadDir, name), f.buffer);
      return '/uploads/' + name;
    });
  }

  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 6 * 1024 * 1024, files: 4, fields: 20 } });
  app.post('/api/items', auth, upload.array('photos', 4), (req, res) => {
    const item = itemFields(req.body || {});
    const photos = savePhotos(req.files);
    const r = db.prepare(`INSERT INTO items (owner_id, title, brand, size, cond, kind, color, value, wants, description, photos, photo, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(req.user.id, item.title, item.brand, item.size, item.cond, item.kind, item.color, item.value, item.wants, item.description, JSON.stringify(photos), photos[0] || null, Date.now());
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  // Edit a listing. New photos, if any are sent, replace the old ones.
  app.put('/api/items/:id', auth, upload.array('photos', 4), (req, res) => {
    const id = intId(req.params.id);
    const it = db.prepare(`SELECT * FROM items WHERE id = ? AND owner_id = ? AND status != 'removed'`).get(id, req.user.id);
    if (!it) throw new HttpError(404, 'Listing not found');
    const item = itemFields(req.body || {});
    const photos = req.files && req.files.length ? savePhotos(req.files) : JSON.parse(it.photos || '[]');
    db.prepare(`UPDATE items SET title = ?, brand = ?, size = ?, cond = ?, kind = ?, color = ?, value = ?, wants = ?, description = ?, photos = ?, photo = ? WHERE id = ?`)
      .run(item.title, item.brand, item.size, item.cond, item.kind, item.color, item.value, item.wants, item.description, JSON.stringify(photos), photos[0] || null, id);
    res.json({ ok: true });
  });

  app.delete('/api/items/:id', auth, async (req, res) => {
    const id = intId(req.params.id);
    const it = db.prepare('SELECT * FROM items WHERE id = ? AND owner_id = ?').get(id, req.user.id);
    if (!it || it.status === 'removed') throw new HttpError(404, 'Listing not found');
    db.prepare(`UPDATE items SET status = 'removed' WHERE id = ?`).run(id);
    await closeOffersFor([id], 'cancelled');
    res.json({ ok: true });
  });

  // Put a traded item you received back up for trade.
  app.post('/api/items/:id/relist', auth, (req, res) => {
    const r = db.prepare(`UPDATE items SET status = 'active', created_at = ? WHERE id = ? AND owner_id = ? AND status = 'traded'`).run(Date.now(), intId(req.params.id), req.user.id);
    if (!r.changes) throw new HttpError(404, 'Listing not found');
    res.json({ ok: true });
  });

  // ---------- messages ----------
  app.get('/api/threads', auth, (req, res) => {
    const me_ = req.user.id;
    const rows = db.prepare(`SELECT CASE WHEN from_id = ? THEN to_id ELSE from_id END AS other, MAX(created_at) AS at,
      SUM(CASE WHEN to_id = ? AND read_at IS NULL THEN 1 ELSE 0 END) AS unread
      FROM messages WHERE from_id = ? OR to_id = ? GROUP BY other ORDER BY at DESC LIMIT 100`).all(me_, me_, me_, me_);
    const last = db.prepare(`SELECT body, from_id FROM messages WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?) ORDER BY created_at DESC, id DESC LIMIT 1`);
    const handle = db.prepare('SELECT handle FROM users WHERE id = ?');
    res.json({ threads: rows.map((r) => { const l = last.get(me_, r.other, r.other, me_); return { with: handle.get(r.other).handle, at: r.at, unread: r.unread, last: l.body, last_mine: l.from_id === me_ }; }) });
  });
  app.get('/api/threads/:handle', auth, (req, res) => {
    const u = userByHandle(req.params.handle);
    if (!u) throw new HttpError(404, 'No one with that username');
    const msgs = db.prepare(`SELECT m.id, m.body, m.created_at, m.item_id, m.from_id = ? AS mine FROM messages m
      WHERE (m.from_id = ? AND m.to_id = ?) OR (m.from_id = ? AND m.to_id = ?) ORDER BY m.created_at, m.id LIMIT 500`).all(req.user.id, req.user.id, u.id, u.id, req.user.id);
    db.prepare('UPDATE messages SET read_at = ? WHERE to_id = ? AND from_id = ? AND read_at IS NULL').run(Date.now(), req.user.id, u.id);
    const itemIds = [...new Set(msgs.map((m) => m.item_id).filter(Boolean))];
    const items = {};
    for (const id of itemIds) { const it = db.prepare(`SELECT ${itemCols} FROM items i JOIN users u ON u.id = i.owner_id WHERE i.id = ?`).get(id); if (it) items[id] = pubItem(it, req); }
    res.json({ with: profile(u, req.user), messages: msgs.map((m) => ({ ...m, mine: !!m.mine })), items });
  });
  app.post('/api/threads/:handle', auth, (req, res) => {
    const u = userByHandle(req.params.handle);
    if (!u) throw new HttpError(404, 'No one with that username');
    if (u.id === req.user.id) throw bad("You can't message yourself");
    const body = str(req.body.body, 'Message', { min: 1, max: 1000 });
    let itemId = null;
    if (req.body.item) { itemId = intId(req.body.item); if (!db.prepare('SELECT 1 FROM items WHERE id = ?').get(itemId)) itemId = null; }
    const recent = db.prepare('SELECT COUNT(*) n FROM messages WHERE from_id = ? AND created_at > ?').get(req.user.id, Date.now() - 60e3).n;
    if (recent >= 20) throw new HttpError(429, "You're sending messages too fast. Wait a minute.");
    db.prepare('INSERT INTO messages (from_id, to_id, item_id, body, created_at) VALUES (?, ?, ?, ?, ?)').run(req.user.id, u.id, itemId, body, Date.now());
    res.status(201).json({ ok: true });
  });

  // ---------- payments ----------
  // Without Stripe keys the server runs in demo mode: offers are marked paid at once.
  function markPaid(offerId, sessionId, paymentIntent, paymentStatus) {
    if (!offerId) return false;
    // With manual capture, a completed checkout has payment_status 'unpaid' but an authorized intent.
    const r = db.prepare(`UPDATE offers SET status = 'pending', payment_intent = ?, paid_at = ?
      WHERE id = ? AND status = 'awaiting_payment' AND checkout_session = ?`).run(paymentIntent || null, Date.now(), offerId, sessionId);
    return r.changes > 0;
  }
  async function release(offer) {
    if (stripe && !offer.payment_intent && offer.checkout_session && offer.status === 'awaiting_payment') {
      try { await stripe.checkout.sessions.expire(offer.checkout_session); } catch (e) { /* already finished or expired */ }
    }
    if (stripe && offer.payment_intent) {
      try { await stripe.paymentIntents.cancel(offer.payment_intent); }
      catch (e) { console.error('Could not release hold', offer.id, e.message); }
    }
  }
  // Close every open offer that involves any of these items.
  async function closeOffersFor(itemIds, status, exceptId = 0) {
    if (!itemIds.length) return;
    const marks = itemIds.map(() => '?').join(',');
    const open = db.prepare(`SELECT * FROM offers WHERE status IN ('pending','awaiting_payment') AND id != ?
      AND (give_item IN (${marks}) OR get_item IN (${marks}))`).all(exceptId, ...itemIds, ...itemIds);
    for (const o of open) {
      db.prepare('UPDATE offers SET status = ?, decided_at = ? WHERE id = ?').run(status, Date.now(), o.id);
      await release(o);
    }
  }

  // ---------- offers ----------
  app.post('/api/offers', auth, async (req, res) => {
    const give = db.prepare('SELECT * FROM items WHERE id = ?').get(intId(req.body.give));
    const get = db.prepare('SELECT * FROM items WHERE id = ?').get(intId(req.body.get));
    if (!give || give.owner_id !== req.user.id || give.status !== 'active') throw bad('Pick one of your own active listings to offer');
    if (!get || get.status !== 'active') throw bad('That listing is no longer available');
    if (get.owner_id === req.user.id) throw bad("You can't trade with yourself");
    if (!req.user.address) throw bad('Add your shipping address in Account before trading');
    const dup = db.prepare(`SELECT id FROM offers WHERE from_id = ? AND give_item = ? AND get_item = ? AND status = 'pending'`).get(req.user.id, give.id, get.id);
    if (dup) throw new HttpError(409, 'You already offered that swap');

    const r = db.prepare(`INSERT INTO offers (from_id, to_id, give_item, get_item, status, fee_cents, created_at)
      VALUES (?, ?, ?, ?, 'awaiting_payment', ?, ?)`).run(req.user.id, get.owner_id, give.id, get.id, cfg.feeCents, Date.now());
    const offerId = Number(r.lastInsertRowid);

    if (!stripe) {
      db.prepare(`UPDATE offers SET status = 'pending', checkout_session = 'demo', paid_at = ? WHERE id = ?`).run(Date.now(), offerId);
      return res.status(201).json({ id: offerId, status: 'pending' });
    }
    // Authorize the fee now and capture it only if the trade is accepted.
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: cfg.feeCents,
        product_data: { name: 'Swapsy trade fee', description: `Swap: ${give.title} for ${get.title}. Only charged if accepted.` } } }],
      payment_intent_data: { capture_method: 'manual', metadata: { offer_id: String(offerId) } },
      metadata: { offer_id: String(offerId) },
      customer_email: req.user.email,
      success_url: `${cfg.baseUrl}/?paid=${offerId}&session_id={CHECKOUT_SESSION_ID}#offers`,
      cancel_url: `${cfg.baseUrl}/?unpaid=${offerId}#offers`,
      expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
    });
    db.prepare('UPDATE offers SET checkout_session = ? WHERE id = ?').run(session.id, offerId);
    res.status(201).json({ id: offerId, status: 'awaiting_payment', checkoutUrl: session.url });
  });

  // Called when the buyer returns from Stripe, in case the webhook hasn't arrived yet.
  app.post('/api/offers/:id/confirm', auth, async (req, res) => {
    const o = db.prepare('SELECT * FROM offers WHERE id = ? AND from_id = ?').get(intId(req.params.id), req.user.id);
    if (!o) throw new HttpError(404, 'Offer not found');
    if (o.status === 'awaiting_payment' && stripe && o.checkout_session) {
      const s = await stripe.checkout.sessions.retrieve(o.checkout_session);
      if (s.status === 'complete') markPaid(o.id, s.id, s.payment_intent, s.payment_status);
    }
    res.json({ status: db.prepare('SELECT status FROM offers WHERE id = ?').get(o.id).status });
  });

  app.get('/api/offers', auth, (req, res) => {
    // Proposers don't see checkouts they abandoned; recipients only see offers that were paid for.
    const rows = db.prepare(`SELECT o.*, f.handle AS from_handle, t.handle AS to_handle, f.address AS from_address, t.address AS to_address
      FROM offers o JOIN users f ON f.id = o.from_id JOIN users t ON t.id = o.to_id
      WHERE (o.from_id = ? AND o.paid_at IS NOT NULL) OR (o.to_id = ? AND o.paid_at IS NOT NULL)
      ORDER BY o.created_at DESC LIMIT 200`).all(req.user.id, req.user.id);
    const item = db.prepare(`SELECT ${itemCols} FROM items i JOIN users u ON u.id = i.owner_id WHERE i.id = ?`);
    const review = db.prepare('SELECT stars, body, created_at FROM reviews WHERE offer_id = ? AND from_id = ?');
    const out = rows.map((o) => {
      const incoming = o.to_id === req.user.id;
      return {
        id: o.id, incoming, status: o.status, fee_cents: o.fee_cents, created_at: o.created_at,
        from: o.from_handle, to: o.to_handle,
        give: pubItem(item.get(o.give_item), req), get: pubItem(item.get(o.get_item), req),
        my_review: o.status === 'accepted' ? review.get(o.id, req.user.id) || null : null,
        their_review: o.status === 'accepted' ? review.get(o.id, incoming ? o.from_id : o.to_id) || null : null,
        // Addresses are shared only once both people have agreed to the swap.
        their_address: o.status === 'accepted' ? (incoming ? o.from_address : o.to_address) : null,
        my_tracking: incoming ? o.to_tracking : o.from_tracking,
        their_tracking: incoming ? o.from_tracking : o.to_tracking,
      };
    });
    res.json({ offers: out });
  });

  app.post('/api/offers/:id/accept', auth, async (req, res) => {
    const o = db.prepare('SELECT * FROM offers WHERE id = ? AND to_id = ?').get(intId(req.params.id), req.user.id);
    if (!o || o.status !== 'pending') throw bad('This offer is no longer open');
    if (!req.user.address) throw bad('Add your shipping address in Account before accepting');
    const give = db.prepare('SELECT * FROM items WHERE id = ?').get(o.give_item);
    const get = db.prepare('SELECT * FROM items WHERE id = ?').get(o.get_item);
    if (give.status !== 'active' || give.owner_id !== o.from_id || get.status !== 'active' || get.owner_id !== o.to_id) {
      db.prepare(`UPDATE offers SET status = 'cancelled', decided_at = ? WHERE id = ?`).run(Date.now(), o.id);
      await release(o);
      throw bad('One of these items has already been traded or removed');
    }
    // Lock the offer so a second click can't capture twice.
    const lock = db.prepare(`UPDATE offers SET status = 'accepting' WHERE id = ? AND status = 'pending'`).run(o.id);
    if (!lock.changes) throw bad('This offer is no longer open');
    if (stripe && o.payment_intent) {
      try { await stripe.paymentIntents.capture(o.payment_intent); }
      catch (e) {
        db.prepare(`UPDATE offers SET status = 'expired', decided_at = ? WHERE id = ?`).run(Date.now(), o.id);
        throw bad("The proposer's payment could not be collected, so this offer has expired");
      }
    }
    tx(db, () => {
      db.prepare(`UPDATE items SET owner_id = ?, status = 'traded' WHERE id = ?`).run(o.to_id, give.id);
      db.prepare(`UPDATE items SET owner_id = ?, status = 'traded' WHERE id = ?`).run(o.from_id, get.id);
      db.prepare(`UPDATE offers SET status = 'accepted', decided_at = ? WHERE id = ?`).run(Date.now(), o.id);
      db.prepare('INSERT INTO fees (offer_id, payer_id, amount_cents, created_at) VALUES (?, ?, ?, ?)').run(o.id, o.from_id, o.fee_cents, Date.now());
    });
    await closeOffersFor([give.id, get.id], 'declined', o.id);
    res.json({ ok: true });
  });

  async function endOffer(req, who, status) {
    const o = db.prepare(`SELECT * FROM offers WHERE id = ? AND ${who} = ?`).get(intId(req.params.id), req.user.id);
    if (!o || !['pending', 'awaiting_payment'].includes(o.status)) throw bad('This offer is no longer open');
    db.prepare('UPDATE offers SET status = ?, decided_at = ? WHERE id = ?').run(status, Date.now(), o.id);
    await release(o);
  }
  app.post('/api/offers/:id/decline', auth, async (req, res) => { await endOffer(req, 'to_id', 'declined'); res.json({ ok: true }); });
  app.post('/api/offers/:id/cancel', auth, async (req, res) => { await endOffer(req, 'from_id', 'cancelled'); res.json({ ok: true }); });

  app.post('/api/offers/:id/tracking', auth, (req, res) => {
    const o = db.prepare(`SELECT * FROM offers WHERE id = ? AND status = 'accepted' AND (from_id = ? OR to_id = ?)`).get(intId(req.params.id), req.user.id, req.user.id);
    if (!o) throw new HttpError(404, 'Offer not found');
    const t = str(req.body.tracking, 'Tracking number', { min: 3, max: 80 });
    db.prepare(`UPDATE offers SET ${o.from_id === req.user.id ? 'from_tracking' : 'to_tracking'} = ? WHERE id = ?`).run(t, o.id);
    res.json({ ok: true });
  });

  app.post('/api/offers/:id/review', auth, (req, res) => {
    const o = db.prepare(`SELECT * FROM offers WHERE id = ? AND status = 'accepted' AND (from_id = ? OR to_id = ?)`).get(intId(req.params.id), req.user.id, req.user.id);
    if (!o) throw new HttpError(404, 'Trade not found');
    const stars = Number(req.body.stars);
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw bad('Pick 1 to 5 stars');
    const body = str(req.body.body, 'Review', { max: 500 });
    const r = db.prepare('INSERT OR IGNORE INTO reviews (offer_id, from_id, to_id, stars, body, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(o.id, req.user.id, o.from_id === req.user.id ? o.to_id : o.from_id, stars, body, Date.now());
    if (!r.changes) throw new HttpError(409, 'You already reviewed this trade');
    res.status(201).json({ ok: true });
  });

  // ---------- owner earnings ----------
  app.get('/api/admin/earnings', auth, (req, res) => {
    if (!isAdmin(req.user)) throw new HttpError(403, 'Only the site owner can see earnings');
    const tot = db.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents), 0) AS cents FROM fees').get();
    const rows = db.prepare(`SELECT fe.created_at, fe.amount_cents, p.handle AS payer, f.handle AS from_handle, t.handle AS to_handle
      FROM fees fe JOIN offers o ON o.id = fe.offer_id JOIN users p ON p.id = fe.payer_id JOIN users f ON f.id = o.from_id JOIN users t ON t.id = o.to_id
      ORDER BY fe.created_at DESC LIMIT 200`).all();
    const stats = db.prepare(`SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM items WHERE status = 'active') AS listings,
      (SELECT COUNT(*) FROM offers WHERE status = 'pending') AS open_offers`).get();
    res.json({ trades: tot.n, cents: tot.cents, rows, stats, payments: stripe ? 'stripe' : 'demo' });
  });

  // ---------- housekeeping: expire old offers so card holds never lapse silently ----------
  async function sweep() {
    const now = Date.now();
    const stale = db.prepare(`SELECT * FROM offers WHERE (status = 'pending' AND created_at < ?) OR (status = 'awaiting_payment' AND created_at < ?)`)
      .all(now - OFFER_DAYS * DAY, now - 2 * 60 * 60e3);
    for (const o of stale) {
      db.prepare('UPDATE offers SET status = ?, decided_at = ? WHERE id = ?').run(o.status === 'pending' ? 'expired' : 'cancelled', now, o.id);
      await release(o);
    }
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
    return stale.length;
  }
  app.locals.sweep = sweep;

  // ---------- static files ----------
  app.use('/uploads', express.static(cfg.uploadDir, { maxAge: '30d', immutable: true, index: false }));
  app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html' }));
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  // ---------- errors ----------
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Photo must be under 6 MB' : 'Upload failed' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Bad request' });
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Something went wrong. Please try again.' : err.message });
  });

  return app;
}

module.exports = { createApp, hashPassword, checkPassword, sniffImage };
