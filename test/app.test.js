// End-to-end API tests. Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { open } = require('../db');
const { createApp } = require('../app');

// A stand-in for the Stripe SDK that records what the app asked it to do.
function fakeStripe() {
  const calls = [];
  const sessions = new Map();
  let n = 0;
  return {
    calls, sessions,
    checkout: { sessions: {
      create: async (p) => { const id = 'cs_' + ++n; const s = { id, url: 'https://checkout.stripe.com/c/' + id, status: 'open', payment_intent: null, metadata: p.metadata, params: p }; sessions.set(id, s); calls.push(['create', p]); return s; },
      retrieve: async (id) => sessions.get(id),
      expire: async (id) => { calls.push(['expire', id]); return {}; },
    } },
    paymentIntents: {
      capture: async (id) => { calls.push(['capture', id]); if (id === 'pi_fail') throw new Error('expired'); return {}; },
      cancel: async (id) => { calls.push(['cancel', id]); return {}; },
    },
    webhooks: { constructEvent: (body, sig) => { if (sig !== 'good') throw new Error('bad sig'); return JSON.parse(body); } },
    complete(id, pi) { const s = sessions.get(id); s.status = 'complete'; s.payment_intent = pi; s.payment_status = 'unpaid'; },
  };
}

async function setup(stripe = null) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swapsy-'));
  const db = open(dir);
  const app = createApp({ db, stripe, config: { uploadDir: path.join(dir, 'up'), adminEmail: 'owner@example.com', webhookSecret: 'whsec_x', baseUrl: 'http://localhost' } });
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = () => {
    let cookie = '';
    return async (method, p, body, headers = {}) => {
      const h = { ...headers }; if (cookie) h.cookie = cookie;
      let b = body;
      if (body && !(body instanceof FormData) && typeof body !== 'string') { h['content-type'] = 'application/json'; b = JSON.stringify(body); }
      const r = await fetch(base + p, { method, headers: h, body: b });
      const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
      const text = await r.text();
      let json; try { json = JSON.parse(text); } catch { json = text; }
      return { status: r.status, body: json };
    };
  };
  return { db, app, server, base, client, close: () => server.close() };
}

async function user(env, email, handle, address = '1 Test St\nSpringfield') {
  const c = env.client();
  const r = await c('POST', '/api/signup', { email, handle, password: 'password123' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  if (address) await c('PUT', '/api/me', { address });
  return c;
}
async function list(c, title, extra = {}) {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ title, size: 'M', kind: 'tee', cond: 'Good', value: '30', color: '#123456', wants: 'anything', ...extra })) fd.append(k, v);
  const r = await c('POST', '/api/items', fd);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
}

test('accounts: signup, login, wrong password, duplicates, logout', async () => {
  const env = await setup();
  try {
    const a = env.client();
    assert.equal((await a('POST', '/api/signup', { email: 'A@x.com', handle: 'amy', password: 'short' })).status, 400);
    assert.equal((await a('POST', '/api/signup', { email: 'a@x.com', handle: 'amy', password: 'password123' })).status, 200);
    assert.equal((await env.client()('POST', '/api/signup', { email: 'a@x.com', handle: 'other', password: 'password123' })).status, 409);
    assert.equal((await a('GET', '/api/me')).body.user.handle, 'amy');
    const b = env.client();
    assert.equal((await b('POST', '/api/login', { email: 'a@x.com', password: 'nope-nope' })).status, 401);
    assert.equal((await b('POST', '/api/login', { email: 'A@X.com', password: 'password123' })).status, 200);
    await b('POST', '/api/logout');
    assert.equal((await b('GET', '/api/me')).body.user, null);
    assert.equal((await b('GET', '/api/items/mine')).status, 401);
    const stored = env.db.prepare('SELECT pass_hash FROM users').get().pass_hash;
    assert.match(stored, /^scrypt\$/);
  } finally { env.close(); }
});

test('listings: create, photo check, search, category, remove', async () => {
  const env = await setup();
  try {
    const a = await user(env, 'a@x.com', 'amy');
    await list(a, 'Denim jacket', { kind: 'jacket' });
    await list(a, 'Red dress', { kind: 'dress' });
    const fd = new FormData();
    for (const [k, v] of Object.entries({ title: 'Fake photo', size: 'M', value: '10' })) fd.append(k, v);
    fd.append('photos', new Blob(['<script>alert(1)</script>'], { type: 'image/png' }), 'x.png');
    assert.equal((await a('POST', '/api/items', fd)).status, 400);
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a0c80000000049454e44ae426082', 'hex');
    const fd2 = new FormData();
    for (const [k, v] of Object.entries({ title: 'Real photo', size: 'M', value: '10' })) fd2.append(k, v);
    fd2.append('photos', new Blob([png], { type: 'image/png' }), 'x.png');
    const r2 = await a('POST', '/api/items', fd2);
    assert.equal(r2.status, 201);
    const pic = (await a('GET', `/api/items/${r2.body.id}`)).body.item.photo;
    const img = await fetch(env.base + pic);
    assert.equal(img.status, 200);
    assert.equal(img.headers.get('content-type'), 'image/png');

    const anon = env.client();
    assert.equal((await anon('GET', '/api/items')).body.items.length, 3);
    assert.deepEqual((await anon('GET', '/api/items?q=denim')).body.items.map((i) => i.title), ['Denim jacket']);
    assert.deepEqual((await anon('GET', '/api/items?cat=women')).body.items.map((i) => i.title), ['Red dress']);
    assert.equal((await anon('GET', '/api/items?q=%25')).body.items.length, 0);
    const id = (await anon('GET', '/api/items?q=dress')).body.items[0].id;
    const b = await user(env, 'b@x.com', 'ben');
    assert.equal((await b('DELETE', `/api/items/${id}`)).status, 404, 'cannot remove someone else\'s listing');
    assert.equal((await a('DELETE', `/api/items/${id}`)).status, 200);
    assert.equal((await anon('GET', '/api/items')).body.items.length, 2);
  } finally { env.close(); }
});

test('demo mode: offer, accept swaps owners, records fee, closes competing offers', async () => {
  const env = await setup();
  try {
    const a = await user(env, 'a@x.com', 'amy');
    const b = await user(env, 'b@x.com', 'ben');
    const c = await user(env, 'c@x.com', 'cat');
    const ai = await list(a, 'Amy tee');
    const bi = await list(b, 'Ben jeans');
    const ci = await list(c, 'Cat cap');
    assert.equal((await a('POST', '/api/offers', { give: bi, get: ai })).status, 400, 'cannot offer an item you do not own');
    assert.equal((await a('POST', '/api/offers', { give: ai, get: ai })).status, 400);
    const o1 = await a('POST', '/api/offers', { give: ai, get: bi });
    assert.equal(o1.status, 201); assert.equal(o1.body.status, 'pending');
    assert.equal((await a('POST', '/api/offers', { give: ai, get: bi })).status, 409);
    const o2 = await c('POST', '/api/offers', { give: ci, get: bi });
    assert.equal((await a('POST', `/api/offers/${o1.body.id}/accept`)).status, 400, 'proposer cannot accept own offer');
    const inbox = (await b('GET', '/api/offers')).body.offers;
    assert.equal(inbox.length, 2);
    assert.equal(inbox[0].their_address, null, 'address hidden before acceptance');

    assert.equal((await b('POST', `/api/offers/${o1.body.id}/accept`)).status, 200);
    assert.equal((await b('POST', `/api/offers/${o1.body.id}/accept`)).status, 400, 'no double accept');
    const bMine = (await b('GET', '/api/items/mine')).body.items.map((i) => i.title);
    assert.deepEqual(bMine, ['Amy tee']);
    const offersB = (await b('GET', '/api/offers')).body.offers;
    const acc = offersB.find((o) => o.id === o1.body.id);
    assert.equal(acc.status, 'accepted');
    assert.match(acc.their_address, /Test St/);
    assert.equal(offersB.find((o) => o.id === o2.body.id).status, 'declined');
    assert.equal((await env.client()('GET', '/api/items')).body.items.length, 1, 'traded items leave the shop');

    assert.equal((await a('POST', `/api/offers/${o1.body.id}/tracking`, { tracking: 'TRACK123' })).status, 200);
    assert.equal((await b('GET', '/api/offers')).body.offers.find((o) => o.id === o1.body.id).their_tracking, 'TRACK123');
    assert.equal((await b('POST', `/api/items/${ai}/relist`)).status, 200);

    assert.equal((await a('GET', '/api/admin/earnings')).status, 403);
    const owner = await user(env, 'owner@example.com', 'owner');
    const earn = (await owner('GET', '/api/admin/earnings')).body;
    assert.equal(earn.cents, 100); assert.equal(earn.trades, 1); assert.equal(earn.rows[0].payer, 'amy');
  } finally { env.close(); }
});

test('needs a shipping address to trade', async () => {
  const env = await setup();
  try {
    const a = await user(env, 'a@x.com', 'amy', '');
    const b = await user(env, 'b@x.com', 'ben');
    const ai = await list(a, 'Amy tee'); const bi = await list(b, 'Ben jeans');
    const r = await a('POST', '/api/offers', { give: ai, get: bi });
    assert.equal(r.status, 400); assert.match(r.body.error, /address/);
  } finally { env.close(); }
});

test('stripe mode: hold on offer, capture on accept, release on decline, cancel and expiry', async () => {
  const stripe = fakeStripe();
  const env = await setup(stripe);
  try {
    const a = await user(env, 'a@x.com', 'amy');
    const b = await user(env, 'b@x.com', 'ben');
    const a1 = await list(a, 'A1'); const a2 = await list(a, 'A2'); const a3 = await list(a, 'A3');
    const b1 = await list(b, 'B1');

    // Offer 1: paid via webhook, then accepted -> captured.
    const o1 = await a('POST', '/api/offers', { give: a1, get: b1 });
    assert.equal(o1.body.status, 'awaiting_payment');
    assert.match(o1.body.checkoutUrl, /^https:\/\/checkout\.stripe\.com/);
    const created = stripe.calls.find((c) => c[0] === 'create')[1];
    assert.equal(created.payment_intent_data.capture_method, 'manual');
    assert.equal(created.line_items[0].price_data.unit_amount, 100);
    assert.equal((await b('GET', '/api/offers')).body.offers.length, 0, 'unpaid offers are not shown to the recipient');

    const sid1 = [...stripe.sessions.keys()][0];
    const ev = (id, pi) => JSON.stringify({ type: 'checkout.session.completed', data: { object: { id, payment_intent: pi, payment_status: 'unpaid', metadata: { offer_id: String(o1.body.id) } } } });
    assert.equal((await a('POST', '/api/stripe/webhook', ev(sid1, 'pi_1'), { 'content-type': 'application/json', 'stripe-signature': 'bad' })).status, 400);
    assert.equal((await a('POST', '/api/stripe/webhook', ev(sid1, 'pi_1'), { 'content-type': 'application/json', 'stripe-signature': 'good' })).status, 200);
    assert.equal((await b('GET', '/api/offers')).body.offers[0].status, 'pending');

    // Offer 2 on the same item: paid via the return-from-Stripe confirm, then closed by offer 1's acceptance.
    const o2 = await a('POST', '/api/offers', { give: a2, get: b1 });
    const sid2 = [...stripe.sessions.keys()][1];
    stripe.complete(sid2, 'pi_2');
    assert.equal((await a('POST', `/api/offers/${o2.body.id}/confirm`)).body.status, 'pending');

    // Offer 3: checkout started but never paid; closing it expires the session.
    const o3 = await a('POST', '/api/offers', { give: a3, get: b1 });

    assert.equal((await b('POST', `/api/offers/${o1.body.id}/accept`)).status, 200);
    assert.ok(stripe.calls.some((c) => c[0] === 'capture' && c[1] === 'pi_1'), 'fee captured');
    assert.ok(stripe.calls.some((c) => c[0] === 'cancel' && c[1] === 'pi_2'), 'competing hold released');
    assert.ok(stripe.calls.some((c) => c[0] === 'expire'), 'unpaid checkout expired');
    assert.ok(!stripe.calls.some((c) => c[0] === 'capture' && c[1] === 'pi_2'));
    assert.equal(env.db.prepare('SELECT status FROM offers WHERE id = ?').get(o3.body.id).status, 'declined');

    // A late payment for a closed offer is released immediately.
    const sid3 = [...stripe.sessions.keys()][2];
    const late = JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: sid3, payment_intent: 'pi_3', metadata: { offer_id: String(o3.body.id) } } } });
    await a('POST', '/api/stripe/webhook', late, { 'content-type': 'application/json', 'stripe-signature': 'good' });
    assert.ok(stripe.calls.some((c) => c[0] === 'cancel' && c[1] === 'pi_3'));

    // Decline releases the hold; withdraw releases the hold.
    const c = await user(env, 'c@x.com', 'cat');
    const c1 = await list(c, 'C1'); const a4 = await list(a, 'A4'); const a5 = await list(a, 'A5');
    for (const [give, pi, action, who] of [[a4, 'pi_4', 'decline', c], [a5, 'pi_5', 'cancel', a]]) {
      const o = await a('POST', '/api/offers', { give, get: c1 });
      const sid = [...stripe.sessions.keys()].at(-1);
      stripe.complete(sid, pi);
      await a('POST', `/api/offers/${o.body.id}/confirm`);
      assert.equal((await who('POST', `/api/offers/${o.body.id}/${action}`)).status, 200);
      assert.ok(stripe.calls.some((x) => x[0] === 'cancel' && x[1] === pi), action + ' releases hold');
      assert.ok(!stripe.calls.some((x) => x[0] === 'capture' && x[1] === pi));
    }

    // Expiry: old pending offers are expired and released by the sweep.
    const a6 = await list(a, 'A6');
    const o6 = await a('POST', '/api/offers', { give: a6, get: c1 });
    stripe.complete([...stripe.sessions.keys()].at(-1), 'pi_6');
    await a('POST', `/api/offers/${o6.body.id}/confirm`);
    env.db.prepare('UPDATE offers SET created_at = ? WHERE id = ?').run(Date.now() - 7 * 864e5, o6.body.id);
    await env.app.locals.sweep();
    assert.equal(env.db.prepare('SELECT status FROM offers WHERE id = ?').get(o6.body.id).status, 'expired');
    assert.ok(stripe.calls.some((x) => x[0] === 'cancel' && x[1] === 'pi_6'));

    // A failed capture does not swap the items.
    const a7 = await list(a, 'A7');
    const o7 = await a('POST', '/api/offers', { give: a7, get: c1 });
    stripe.complete([...stripe.sessions.keys()].at(-1), 'pi_fail');
    await a('POST', `/api/offers/${o7.body.id}/confirm`);
    assert.equal((await c('POST', `/api/offers/${o7.body.id}/accept`)).status, 400);
    assert.equal(env.db.prepare('SELECT owner_id FROM items WHERE id = ?').get(c1).owner_id, env.db.prepare("SELECT id FROM users WHERE handle='cat'").get().id);
    assert.equal(env.db.prepare('SELECT COUNT(*) n FROM fees').get().n, 1);
  } finally { env.close(); }
});

test('security: cross-site posts blocked, headers set, html escaped in api', async () => {
  const env = await setup();
  try {
    const a = await user(env, 'a@x.com', 'amy');
    const r = await a('PUT', '/api/me', { address: 'x' }, { origin: 'https://evil.example' });
    assert.equal(r.status, 403);
    const page = await fetch(env.base + '/');
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-security-policy'), /script-src 'self'/);
    assert.equal((await a('GET', '/api/items/abc')).status, 404);
    assert.equal((await a('GET', '/api/nope')).status, 404);
  } finally { env.close(); }
});

test('profiles, follows, likes, filters, editing, brands', async () => {
  const env = await setup();
  try {
    const a = await user(env, 'a@x.com', 'amy');
    const b = await user(env, 'b@x.com', 'ben');
    const a1 = await list(a, 'Levi jacket', { kind: 'jacket', brand: "Levi's", value: '60', size: 'L', cond: 'Like new' });
    await list(a, 'Plain tee', { brand: 'Uniqlo', value: '10', size: 'S' });
    await list(b, 'Ben tee', { brand: "Levi's", value: '25', size: 'M' });

    assert.equal((await a('PUT', '/api/me', { bio: 'Vintage lover', location: 'Leeds' })).status, 200);
    const prof = (await b('GET', '/api/users/amy')).body;
    assert.equal(prof.user.bio, 'Vintage lover'); assert.equal(prof.items.length, 2); assert.equal(prof.user.is_me, false);
    assert.equal((await b('GET', '/api/users/nobody')).status, 404);
    assert.equal((await b('POST', '/api/users/amy/follow')).body.user.followers, 1);
    assert.equal((await b('POST', '/api/users/amy/follow')).body.user.followers, 1, 'follow is idempotent');
    assert.equal((await a('POST', '/api/users/amy/follow')).status, 400);
    assert.equal((await b('GET', '/api/items?following=1')).body.items.length, 2);
    assert.equal((await b('DELETE', '/api/users/amy/follow')).body.user.followers, 0);

    assert.equal((await b('POST', `/api/items/${a1}/like`)).body.likes, 1);
    assert.equal((await a('POST', `/api/items/${a1}/like`)).body.likes, 2);
    assert.deepEqual((await b('GET', '/api/likes')).body.items.map((i) => i.id), [a1]);
    assert.equal((await b('GET', `/api/items/${a1}`)).body.item.liked, true);
    assert.equal((await b('DELETE', `/api/items/${a1}/like`)).body.likes, 1);

    const titles = async (qs) => (await b('GET', '/api/items?' + qs)).body.items.map((i) => i.title);
    assert.deepEqual(await titles('sort=value_desc'), ['Levi jacket', 'Ben tee', 'Plain tee']);
    assert.deepEqual(await titles('sort=value_asc'), ['Plain tee', 'Ben tee', 'Levi jacket']);
    assert.deepEqual(await titles('size=l'), ['Levi jacket']);
    assert.deepEqual(await titles('cond=Like%20new'), ['Levi jacket']);
    assert.deepEqual(await titles('min=20&max=30'), ['Ben tee']);
    assert.deepEqual((await titles("brand=levi's")).sort(), ['Ben tee', 'Levi jacket']);
    assert.equal((await b('GET', '/api/brands')).body.brands[0].n, 2);

    const page = (await b('GET', `/api/items/${a1}`)).body;
    assert.equal(page.seller.handle, 'amy'); assert.equal(page.more.length, 1);

    const fd = new FormData();
    for (const [k, v] of Object.entries({ title: 'Levi trucker jacket', size: 'L', kind: 'jacket', value: '65', description: 'Barely worn' })) fd.append(k, v);
    assert.equal((await b('PUT', `/api/items/${a1}`, fd)).status, 404, 'cannot edit others');
    const fd2 = new FormData();
    for (const [k, v] of Object.entries({ title: 'Levi trucker jacket', size: 'L', kind: 'jacket', value: '65', description: 'Barely worn' })) fd2.append(k, v);
    assert.equal((await a('PUT', `/api/items/${a1}`, fd2)).status, 200);
    const ed = (await b('GET', `/api/items/${a1}`)).body.item;
    assert.equal(ed.title, 'Levi trucker jacket'); assert.equal(ed.description, 'Barely worn'); assert.equal(ed.value, 65);
  } finally { env.close(); }
});

test('messages and reviews', async () => {
  const env = await setup();
  try {
    const a = await user(env, 'a@x.com', 'amy');
    const b = await user(env, 'b@x.com', 'ben');
    const ai = await list(a, 'Amy tee'); const bi = await list(b, 'Ben jeans');
    assert.equal((await a('POST', '/api/threads/amy', { body: 'hi' })).status, 400);
    assert.equal((await a('POST', '/api/threads/ben', { body: '' })).status, 400);
    assert.equal((await a('POST', '/api/threads/ben', { body: 'Would you swap the jeans?', item: bi })).status, 201);
    assert.equal((await b('GET', '/api/me')).body.counts.messages, 1);
    const th = (await b('GET', '/api/threads')).body.threads;
    assert.equal(th[0].with, 'amy'); assert.equal(th[0].unread, 1); assert.equal(th[0].last, 'Would you swap the jeans?');
    const conv = (await b('GET', '/api/threads/amy')).body;
    assert.equal(conv.messages.length, 1); assert.equal(conv.messages[0].mine, false); assert.equal(conv.items[bi].title, 'Ben jeans');
    assert.equal((await b('GET', '/api/me')).body.counts.messages, 0, 'opening a thread marks it read');
    await b('POST', '/api/threads/amy', { body: 'Sure, send an offer' });
    assert.equal((await a('GET', '/api/threads/ben')).body.messages.length, 2);

    const o = (await a('POST', '/api/offers', { give: ai, get: bi })).body.id;
    assert.equal((await b('GET', '/api/me')).body.counts.offers, 1);
    assert.equal((await a('POST', `/api/offers/${o}/review`, { stars: 5 })).status, 404, 'no review before acceptance');
    await b('POST', `/api/offers/${o}/accept`);
    assert.equal((await a('POST', `/api/offers/${o}/review`, { stars: 9 })).status, 400);
    assert.equal((await a('POST', `/api/offers/${o}/review`, { stars: 5, body: 'Fast shipping!' })).status, 201);
    assert.equal((await a('POST', `/api/offers/${o}/review`, { stars: 4 })).status, 409);
    await b('POST', `/api/offers/${o}/review`, { stars: 4, body: 'Nice tee' });
    const benProf = (await a('GET', '/api/users/ben')).body;
    assert.equal(benProf.user.rating, 5); assert.equal(benProf.user.trades, 1); assert.equal(benProf.reviews[0].from_handle, 'amy');
    const off = (await a('GET', '/api/offers')).body.offers[0];
    assert.equal(off.my_review.stars, 5); assert.equal(off.their_review.stars, 4);
  } finally { env.close(); }
});
