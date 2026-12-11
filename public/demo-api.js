// In-browser stand-in for the Swapsy server, used only by the demo page (demo.html).
// It answers the same /api routes as app.js, keeps data in this browser's localStorage,
// and lets you switch between sample people to try both sides of a trade.
(() => {
const KEY = 'swapsy-demo-v2';
const FEE = 100;
const DAY = 864e5;
const CATS = { men: ['tee', 'jeans', 'hoodie', 'jacket'], women: ['dress', 'skirt'], shoes: ['sneaker'], outer: ['jacket', 'hoodie'], acc: ['cap', 'bag'] };
const CONDS = ['Like new', 'Good', 'Worn in'];
const KINDS = ['tee', 'hoodie', 'jacket', 'jeans', 'dress', 'skirt', 'sneaker', 'cap', 'bag'];

function seed() {
  const now = Date.now();
  const users = [
    ['you', 'Your demo account. Try listing something, then switch people to trade with yourself.', 'Portland, OR', '12 Demo St\nPortland, OR 97201', 40],
    ['maravintage', 'Workwear and 90s denim. Mostly L. I ship within 2 days.', 'Austin, TX', '4 Sample Ave\nAustin, TX 78701', 400],
    ['thriftjules', 'Band tees, ringers, anything faded.', 'Chicago, IL', '88 Example Rd\nChicago, IL 60601', 300],
    ['sophiescloset', 'Clearing out my closet. Size S/M, going-out tops wanted.', 'Brooklyn, NY', '21 Placeholder Pl\nBrooklyn, NY 11201', 250],
    ['denimdept', 'All denim, all the time. W28 to W32.', 'Denver, CO', '9 Test Ln\nDenver, CO 80202', 200],
    ['kicksbykai', 'Sneakers and caps. UK 7 to 9.', 'Seattle, WA', '3 Mock Blvd\nSeattle, WA 98101', 150],
  ].map(([handle, bio, location, address, days], i) => ({ id: i + 1, handle, email: handle + '@demo.swapsy', bio, location, address, created_at: now - days * DAY }));
  const u = (h) => users.find((x) => x.handle === h).id;
  const items = [
    ['maravintage', 'Washed chore jacket', 'Carhartt', 'L', 'Good', 'jacket', '#b5683a', 55, 'Baggy jeans or a fleece', 'Faded duck canvas, blanket lined. Small mark on the left cuff. Pit to pit 25in.', 1],
    ['thriftjules', 'Boxy band tee', 'Vintage', 'M', 'Worn in', 'tee', '#1d1d1f', 25, 'Anything 90s', 'Single stitch, soft and thin. Cracked print, which is the charm.', 2],
    ['sophiescloset', 'Slip midi dress', 'Reformation', 'S', 'Like new', 'dress', '#7a1f3d', 60, 'Going-out tops, size S', 'Worn once to a wedding. Bias cut, adjustable straps.', 2],
    ['denimdept', 'Wide-leg jeans', "Levi's", 'W30', 'Good', 'jeans', '#4a6fa5', 45, 'Size 9 sneakers', 'High rise, 31in inseam. Light fade on the thighs.', 3],
    ['kicksbykai', 'Court sneakers', 'Nike', 'UK 8', 'Good', 'sneaker', '#f7f7f7', 70, 'Outerwear in L', 'Cleaned and re-laced. Some creasing on the toe box. Box not included.', 3],
    ['maravintage', 'Fleece hoodie', 'Patagonia', 'M', 'Good', 'hoodie', '#2f6b4f', 50, 'Rain jacket', 'Synchilla, warm and light. No pilling.', 4],
    ['sophiescloset', 'Pleated mini skirt', 'Zara', 'XS', 'Like new', 'skirt', '#c9a227', 20, 'Cropped knits', 'Tags still on. Side zip.', 4],
    ['kicksbykai', 'Six-panel cap', 'Stüssy', 'One size', 'Good', 'cap', '#e2462b', 30, 'Graphic tees', 'Strapback, embroidered logo.', 5],
    ['thriftjules', 'Canvas tote', 'Handmade', 'One size', 'Like new', 'bag', '#d9c7a3', 15, 'Small accessories', 'Heavy canvas with an inside pocket.', 5],
    ['thriftjules', 'Ringer tee', 'Vintage', 'L', 'Worn in', 'tee', '#ffffff', 18, 'Other vintage tees', 'Red trim, boxy fit.', 6],
    ['maravintage', 'Puffer jacket', 'The North Face', 'M', 'Good', 'jacket', '#151515', 90, 'Two good pieces, size M', '700 fill, very warm. Hood stows in the collar.', 6],
    ['sophiescloset', 'Satin cami dress', '& Other Stories', 'M', 'Good', 'dress', '#9cc3a6', 35, 'Linen trousers', 'Sage satin, falls just above the knee.', 7],
    ['denimdept', 'Carpenter jeans', 'Dickies', 'W32', 'Good', 'jeans', '#2c3e63', 40, 'Workwear jackets', 'Hammer loop, double knee. Relaxed fit.', 7],
    ['denimdept', 'Suede trainers', 'Adidas', 'UK 6', 'Good', 'sneaker', '#8a5a3b', 55, 'Ballet flats or loafers', 'Gum soles. Suede brushed and protected.', 8],
    ['kicksbykai', 'Zip hoodie', 'Champion', 'S', 'Like new', 'hoodie', '#8b8fd6', 32, 'Track pants', 'Reverse weave, barely worn.', 9],
    ['maravintage', 'Corduroy bucket hat', 'Kangol', 'One size', 'Good', 'cap', '#3b5b3a', 22, 'Scarves', 'Wide wale cord, unlined.', 10],
    ['you', 'Corduroy jacket', 'Vintage', 'M', 'Good', 'jacket', '#6b4a2b', 48, 'Denim or a fleece', 'Sherpa collar, all buttons there.', 1],
    ['you', 'Graphic tee', 'Uniqlo', 'M', 'Like new', 'tee', '#3a7bd5', 15, 'Caps or totes', 'Worn twice.', 2],
    ['you', 'Mom jeans', 'Topshop', 'W28', 'Good', 'jeans', '#7fa3c9', 30, 'Dresses, size S/M', 'High waist, tapered leg.', 3],
  ].map(([owner, title, brand, size, cond, kind, color, value, wants, description, days], i) => ({
    id: i + 1, owner_id: u(owner), title, brand, size, cond, kind, color, value, wants, description, photos: [], status: 'active', created_at: now - days * DAY + i * 6e4,
  }));
  // Two finished trades, so profiles have reviews and the earnings page has history.
  const past = [
    { id: 101, owner_id: u('denimdept'), title: 'Denim overshirt', brand: "Levi's", size: 'M', cond: 'Good', kind: 'jacket', color: '#3f5f8f', value: 40, wants: '', description: '', photos: [], status: 'traded', created_at: now - 30 * DAY },
    { id: 102, owner_id: u('thriftjules'), title: 'Tour tee', brand: 'Vintage', size: 'M', cond: 'Worn in', kind: 'tee', color: '#222222', value: 35, wants: '', description: '', photos: [], status: 'traded', created_at: now - 30 * DAY },
    { id: 103, owner_id: u('maravintage'), title: 'Work pants', brand: 'Dickies', size: 'W32', cond: 'Good', kind: 'jeans', color: '#6b5a3a', value: 30, wants: '', description: '', photos: [], status: 'traded', created_at: now - 20 * DAY },
    { id: 104, owner_id: u('kicksbykai'), title: 'Trucker cap', brand: 'Vintage', size: 'One size', cond: 'Good', kind: 'cap', color: '#c23b22', value: 25, wants: '', description: '', photos: [], status: 'traded', created_at: now - 20 * DAY },
  ];
  const offers = [
    { id: 1, from_id: u('thriftjules'), to_id: u('denimdept'), give_item: 102, get_item: 101, status: 'accepted', created_at: now - 25 * DAY, from_tracking: '9400 1000 0000 0000 0001', to_tracking: '9400 1000 0000 0000 0002' },
    { id: 2, from_id: u('kicksbykai'), to_id: u('maravintage'), give_item: 104, get_item: 103, status: 'accepted', created_at: now - 15 * DAY, from_tracking: '', to_tracking: '' },
    { id: 3, from_id: u('maravintage'), to_id: u('you'), give_item: 1, get_item: 17, status: 'pending', created_at: now - 3 * 3600e3, from_tracking: '', to_tracking: '' },
  ];
  const fees = [{ offer_id: 1, payer_id: u('thriftjules'), amount_cents: FEE, created_at: now - 24 * DAY }, { offer_id: 2, payer_id: u('kicksbykai'), amount_cents: FEE, created_at: now - 14 * DAY }];
  const reviews = [
    { offer_id: 1, from_id: u('thriftjules'), to_id: u('denimdept'), stars: 5, body: 'Shipped next day, exactly as described.', created_at: now - 20 * DAY },
    { offer_id: 1, from_id: u('denimdept'), to_id: u('thriftjules'), stars: 5, body: 'Great tee, easy swap.', created_at: now - 20 * DAY },
    { offer_id: 2, from_id: u('kicksbykai'), to_id: u('maravintage'), stars: 4, body: 'Pants fit well. A bit slower to post.', created_at: now - 10 * DAY },
  ];
  const messages = [
    { from_id: u('maravintage'), to_id: u('you'), item_id: 17, body: 'Love this corduroy jacket. Would you take my chore jacket for it? Just sent an offer.', created_at: now - 3 * 3600e3 + 60e3, read_at: null },
  ];
  const likes = [[u('you'), 3], [u('you'), 5], [u('maravintage'), 17], [u('sophiescloset'), 2], [u('denimdept'), 5], [u('thriftjules'), 5], [u('kicksbykai'), 11], [u('sophiescloset'), 11]].map(([user_id, item_id]) => ({ user_id, item_id, created_at: now - DAY }));
  const follows = [[u('you'), u('maravintage')], [u('sophiescloset'), u('maravintage')], [u('denimdept'), u('maravintage')], [u('maravintage'), u('denimdept')]].map(([a, b]) => ({ follower_id: a, followee_id: b }));
  return { users, items: items.concat(past), offers, fees, reviews, messages, likes, follows, me: u('you'), next: 1000 };
}

let D;
try { D = JSON.parse(localStorage.getItem(KEY)) || seed(); } catch { D = seed(); }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch { /* storage full or blocked: keep going in memory */ } };
const nid = () => ++D.next;
const err = (status, msg) => { const e = new Error(msg); e.status = status; return e; };
const userById = (id) => D.users.find((u) => u.id === id);
const userBy = (h) => D.users.find((u) => u.handle === String(h).toLowerCase());
const me = () => userById(D.me);
const str = (v, name, max, min = 0) => { const s = typeof v === 'string' ? v.trim() : ''; if (s.length < min) throw err(400, `${name} is required`); if (s.length > max) throw err(400, `${name} is too long`); return s; };

function pubItem(i) {
  if (!i) return i;
  const m = me();
  return { id: i.id, title: i.title, brand: i.brand, size: i.size, cond: i.cond, kind: i.kind, color: i.color, value: i.value, wants: i.wants, description: i.description,
    photos: i.photos, photo: i.photos[0] || null, status: i.status, created_at: i.created_at, owner: userById(i.owner_id).handle,
    likes: D.likes.filter((l) => l.item_id === i.id).length, liked: D.likes.some((l) => l.item_id === i.id && l.user_id === m.id), mine: i.owner_id === m.id };
}
function profile(u) {
  const rs = D.reviews.filter((r) => r.to_id === u.id);
  return { handle: u.handle, bio: u.bio, location: u.location, created_at: u.created_at,
    rating: rs.length ? Math.round((rs.reduce((a, r) => a + r.stars, 0) / rs.length) * 10) / 10 : null, reviews_count: rs.length,
    trades: D.offers.filter((o) => o.status === 'accepted' && (o.from_id === u.id || o.to_id === u.id)).length,
    followers: D.follows.filter((f) => f.followee_id === u.id).length, following: D.follows.filter((f) => f.follower_id === u.id).length,
    is_following: D.follows.some((f) => f.follower_id === D.me && f.followee_id === u.id), is_me: u.id === D.me };
}
const item = (id) => D.items.find((i) => i.id === Number(id));
const meOut = () => { const u = me(); return { id: u.id, handle: u.handle, email: u.email, address: u.address, bio: u.bio, location: u.location, admin: u.handle === 'you' }; };
const counts = () => ({ offers: D.offers.filter((o) => o.to_id === D.me && o.status === 'pending').length, messages: D.messages.filter((m) => m.to_id === D.me && !m.read_at).length });

function closeOffersFor(ids, status, except) {
  for (const o of D.offers) if (o.id !== except && o.status === 'pending' && (ids.includes(o.give_item) || ids.includes(o.get_item))) o.status = status;
}
async function shrink(file) {
  if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) throw err(400, 'Photos must be JPEG, PNG, WebP or GIF');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(err(400, 'That photo could not be read')); i.src = url; });
    const z = 640, r = Math.max(z / img.width, z / img.height), c = document.createElement('canvas');
    c.width = c.height = z; c.getContext('2d').drawImage(img, (z - img.width * r) / 2, (z - img.height * r) / 2, img.width * r, img.height * r);
    return c.toDataURL('image/jpeg', 0.78);
  } finally { URL.revokeObjectURL(url); }
}
async function itemFields(fd) {
  const g = (k) => fd.get(k) || '';
  const it = { title: str(g('title'), 'Title', 60, 2), brand: str(g('brand'), 'Brand', 30), size: str(g('size'), 'Size', 12, 1), cond: CONDS.includes(g('cond')) ? g('cond') : 'Good',
    kind: KINDS.includes(g('kind')) ? g('kind') : 'tee', color: /^#[0-9a-f]{6}$/i.test(g('color')) ? g('color') : '#2b3cff', value: Math.round(Number(g('value'))),
    wants: str(g('wants'), 'Would swap for', 60), description: str(g('description'), 'Description', 1000) };
  if (!(it.value >= 1 && it.value <= 5000)) throw err(400, 'Value must be between $1 and $5000');
  const files = fd.getAll('photos').filter((f) => f && f.size);
  const photos = [];
  for (const f of files.slice(0, 4)) photos.push(await shrink(f));
  return { it, photos };
}

const routes = [
  ['GET', /^\/api\/me$/, () => ({ user: meOut(), counts: counts(), feeCents: FEE, payments: 'demo', demo: { users: D.users.map((u) => u.handle) } })],
  ['POST', /^\/api\/demo\/switch$/, (m, b) => { const u = userBy(b.handle); if (!u) throw err(404, 'No such person'); D.me = u.id; return { ok: true }; }],
  ['POST', /^\/api\/(signup|login|logout)$/, () => { throw err(400, 'This demo has sample accounts. Use the "Viewing as" buttons at the top to switch between them.'); }],
  ['PUT', /^\/api\/me$/, (m, b) => { const u = me(); if (b.address !== undefined) u.address = str(b.address, 'Shipping address', 400); if (b.bio !== undefined) u.bio = str(b.bio, 'Bio', 300); if (b.location !== undefined) u.location = str(b.location, 'Location', 60); return { user: meOut() }; }],
  ['GET', /^\/api\/users\/([^/]+)$/, (m) => { const u = userBy(decodeURIComponent(m[1])); if (!u) throw err(404, 'No one with that username');
    return { user: profile(u), items: D.items.filter((i) => i.owner_id === u.id && i.status === 'active').sort((a, b) => b.created_at - a.created_at).map(pubItem),
      reviews: D.reviews.filter((r) => r.to_id === u.id).sort((a, b) => b.created_at - a.created_at).map((r) => ({ stars: r.stars, body: r.body, created_at: r.created_at, from_handle: userById(r.from_id).handle })) }; }],
  ['POST', /^\/api\/users\/([^/]+)\/follow$/, (m) => { const u = userBy(decodeURIComponent(m[1])); if (!u) throw err(404, 'No one with that username'); if (u.id === D.me) throw err(400, "You can't follow yourself");
    if (!D.follows.some((f) => f.follower_id === D.me && f.followee_id === u.id)) D.follows.push({ follower_id: D.me, followee_id: u.id }); return { user: profile(u) }; }],
  ['DELETE', /^\/api\/users\/([^/]+)\/follow$/, (m) => { const u = userBy(decodeURIComponent(m[1])); D.follows = D.follows.filter((f) => !(f.follower_id === D.me && f.followee_id === u.id)); return { user: profile(u) }; }],
  ['GET', /^\/api\/items\?(.*)$/, (m) => {
    const p = new URLSearchParams(m[1]); const q = (p.get('q') || '').toLowerCase(); const cat = p.get('cat');
    let list = D.items.filter((i) => i.status === 'active');
    if (q) list = list.filter((i) => [i.title, i.brand, i.wants, i.kind, i.description].join(' ').toLowerCase().includes(q));
    if (CATS[cat]) list = list.filter((i) => CATS[cat].includes(i.kind));
    if (p.get('brand')) list = list.filter((i) => i.brand.toLowerCase() === p.get('brand').toLowerCase());
    if (p.get('size')) list = list.filter((i) => i.size.toLowerCase() === p.get('size').toLowerCase());
    if (p.get('cond')) list = list.filter((i) => i.cond === p.get('cond'));
    if (+p.get('min')) list = list.filter((i) => i.value >= +p.get('min'));
    if (+p.get('max')) list = list.filter((i) => i.value <= +p.get('max'));
    if (p.get('following') === '1') { const f = D.follows.filter((x) => x.follower_id === D.me).map((x) => x.followee_id); list = list.filter((i) => f.includes(i.owner_id)); }
    const out = list.map(pubItem);
    const sorts = { value_desc: (a, b) => b.value - a.value, value_asc: (a, b) => a.value - b.value, popular: (a, b) => b.likes - a.likes || b.created_at - a.created_at };
    return { items: out.sort(sorts[p.get('sort')] || ((a, b) => b.created_at - a.created_at)) };
  }],
  ['GET', /^\/api\/brands$/, () => { const c = {}; for (const i of D.items) if (i.status === 'active' && i.brand) { const k = i.brand.toLowerCase(); c[k] = c[k] || { brand: i.brand, n: 0 }; c[k].n++; }
    return { brands: Object.values(c).sort((a, b) => b.n - a.n || a.brand.localeCompare(b.brand)).slice(0, 12) }; }],
  ['GET', /^\/api\/items\/mine$/, () => ({ items: D.items.filter((i) => i.owner_id === D.me && i.status !== 'removed').sort((a, b) => b.created_at - a.created_at).map(pubItem) })],
  ['GET', /^\/api\/likes$/, () => ({ items: D.likes.filter((l) => l.user_id === D.me).sort((a, b) => b.created_at - a.created_at).map((l) => item(l.item_id)).filter((i) => i && i.status !== 'removed').map(pubItem) })],
  ['GET', /^\/api\/items\/(\d+)$/, (m) => { const it = item(m[1]); if (!it || it.status === 'removed') throw err(404, 'Listing not found');
    const act = D.items.filter((i) => i.status === 'active' && i.id !== it.id);
    return { item: pubItem(it), seller: profile(userById(it.owner_id)), more: act.filter((i) => i.owner_id === it.owner_id).slice(0, 6).map(pubItem),
      similar: act.filter((i) => i.kind === it.kind && i.owner_id !== it.owner_id).sort((a, b) => Math.abs(a.value - it.value) - Math.abs(b.value - it.value)).slice(0, 6).map(pubItem) }; }],
  ['POST', /^\/api\/items\/(\d+)\/like$/, (m) => { const id = +m[1]; if (!D.likes.some((l) => l.user_id === D.me && l.item_id === id)) D.likes.push({ user_id: D.me, item_id: id, created_at: Date.now() }); return { liked: true, likes: D.likes.filter((l) => l.item_id === id).length }; }],
  ['DELETE', /^\/api\/items\/(\d+)\/like$/, (m) => { const id = +m[1]; D.likes = D.likes.filter((l) => !(l.user_id === D.me && l.item_id === id)); return { liked: false, likes: D.likes.filter((l) => l.item_id === id).length }; }],
  ['POST', /^\/api\/items$/, async (m, fd) => { const { it, photos } = await itemFields(fd); const id = nid(); D.items.push({ ...it, id, owner_id: D.me, photos, status: 'active', created_at: Date.now() }); return { id }; }],
  ['PUT', /^\/api\/items\/(\d+)$/, async (m, fd) => { const cur = item(m[1]); if (!cur || cur.owner_id !== D.me || cur.status === 'removed') throw err(404, 'Listing not found');
    const { it, photos } = await itemFields(fd); Object.assign(cur, it); if (photos.length) cur.photos = photos; return { ok: true }; }],
  ['DELETE', /^\/api\/items\/(\d+)$/, (m) => { const it = item(m[1]); if (!it || it.owner_id !== D.me) throw err(404, 'Listing not found'); it.status = 'removed'; closeOffersFor([it.id], 'cancelled'); return { ok: true }; }],
  ['POST', /^\/api\/items\/(\d+)\/relist$/, (m) => { const it = item(m[1]); if (!it || it.owner_id !== D.me || it.status !== 'traded') throw err(404, 'Listing not found'); it.status = 'active'; it.created_at = Date.now(); return { ok: true }; }],
  ['GET', /^\/api\/threads$/, () => {
    const by = {};
    for (const m of D.messages) { if (m.from_id !== D.me && m.to_id !== D.me) continue; const o = m.from_id === D.me ? m.to_id : m.from_id; (by[o] = by[o] || []).push(m); }
    return { threads: Object.entries(by).map(([o, ms]) => { const l = ms[ms.length - 1]; return { with: userById(+o).handle, at: l.created_at, unread: ms.filter((m) => m.to_id === D.me && !m.read_at).length, last: l.body, last_mine: l.from_id === D.me }; }).sort((a, b) => b.at - a.at) };
  }],
  ['GET', /^\/api\/threads\/([^/]+)$/, (m) => { const u = userBy(decodeURIComponent(m[1])); if (!u) throw err(404, 'No one with that username');
    const ms = D.messages.filter((x) => (x.from_id === D.me && x.to_id === u.id) || (x.from_id === u.id && x.to_id === D.me));
    for (const x of ms) if (x.to_id === D.me && !x.read_at) x.read_at = Date.now();
    const items = {}; for (const x of ms) if (x.item_id && item(x.item_id)) items[x.item_id] = pubItem(item(x.item_id));
    return { with: profile(u), messages: ms.map((x) => ({ body: x.body, created_at: x.created_at, item_id: x.item_id, mine: x.from_id === D.me })), items }; }],
  ['POST', /^\/api\/threads\/([^/]+)$/, (m, b) => { const u = userBy(decodeURIComponent(m[1])); if (!u) throw err(404, 'No one with that username'); if (u.id === D.me) throw err(400, "You can't message yourself");
    D.messages.push({ from_id: D.me, to_id: u.id, item_id: b.item && item(b.item) ? +b.item : null, body: str(b.body, 'Message', 1000, 1), created_at: Date.now(), read_at: null }); return { ok: true }; }],
  ['POST', /^\/api\/offers$/, (m, b) => {
    const give = item(b.give), get = item(b.get);
    if (!give || give.owner_id !== D.me || give.status !== 'active') throw err(400, 'Pick one of your own active listings to offer');
    if (!get || get.status !== 'active') throw err(400, 'That listing is no longer available');
    if (get.owner_id === D.me) throw err(400, "You can't trade with yourself");
    if (!me().address) throw err(400, 'Add your shipping address in Account before trading');
    if (D.offers.some((o) => o.from_id === D.me && o.give_item === give.id && o.get_item === get.id && o.status === 'pending')) throw err(409, 'You already offered that swap');
    const id = nid(); D.offers.push({ id, from_id: D.me, to_id: get.owner_id, give_item: give.id, get_item: get.id, status: 'pending', created_at: Date.now(), from_tracking: '', to_tracking: '' });
    return { id, status: 'pending' };
  }],
  ['GET', /^\/api\/offers$/, () => ({ offers: D.offers.filter((o) => o.from_id === D.me || o.to_id === D.me).sort((a, b) => b.created_at - a.created_at).map((o) => {
    const incoming = o.to_id === D.me, other = incoming ? o.from_id : o.to_id;
    const rv = (from) => { const r = D.reviews.find((x) => x.offer_id === o.id && x.from_id === from); return r ? { stars: r.stars, body: r.body, created_at: r.created_at } : null; };
    return { id: o.id, incoming, status: o.status, fee_cents: FEE, created_at: o.created_at, from: userById(o.from_id).handle, to: userById(o.to_id).handle,
      give: pubItem(item(o.give_item)), get: pubItem(item(o.get_item)), their_address: o.status === 'accepted' ? userById(other).address : null,
      my_tracking: incoming ? o.to_tracking : o.from_tracking, their_tracking: incoming ? o.from_tracking : o.to_tracking,
      my_review: o.status === 'accepted' ? rv(D.me) : null, their_review: o.status === 'accepted' ? rv(other) : null };
  }) })],
  ['POST', /^\/api\/offers\/(\d+)\/accept$/, (m) => {
    const o = D.offers.find((x) => x.id === +m[1] && x.to_id === D.me);
    if (!o || o.status !== 'pending') throw err(400, 'This offer is no longer open');
    if (!me().address) throw err(400, 'Add your shipping address in Account before accepting');
    const give = item(o.give_item), get = item(o.get_item);
    if (give.status !== 'active' || get.status !== 'active' || give.owner_id !== o.from_id || get.owner_id !== o.to_id) { o.status = 'cancelled'; throw err(400, 'One of these items has already been traded or removed'); }
    give.owner_id = o.to_id; get.owner_id = o.from_id; give.status = get.status = 'traded'; o.status = 'accepted';
    D.fees.push({ offer_id: o.id, payer_id: o.from_id, amount_cents: FEE, created_at: Date.now() });
    closeOffersFor([give.id, get.id], 'declined', o.id);
    return { ok: true };
  }],
  ['POST', /^\/api\/offers\/(\d+)\/(decline|cancel)$/, (m) => { const o = D.offers.find((x) => x.id === +m[1] && (m[2] === 'decline' ? x.to_id : x.from_id) === D.me);
    if (!o || o.status !== 'pending') throw err(400, 'This offer is no longer open'); o.status = m[2] === 'decline' ? 'declined' : 'cancelled'; return { ok: true }; }],
  ['POST', /^\/api\/offers\/(\d+)\/tracking$/, (m, b) => { const o = D.offers.find((x) => x.id === +m[1] && x.status === 'accepted' && (x.from_id === D.me || x.to_id === D.me)); if (!o) throw err(404, 'Offer not found');
    o[o.from_id === D.me ? 'from_tracking' : 'to_tracking'] = str(b.tracking, 'Tracking number', 80, 3); return { ok: true }; }],
  ['POST', /^\/api\/offers\/(\d+)\/review$/, (m, b) => { const o = D.offers.find((x) => x.id === +m[1] && x.status === 'accepted' && (x.from_id === D.me || x.to_id === D.me)); if (!o) throw err(404, 'Trade not found');
    if (!(b.stars >= 1 && b.stars <= 5)) throw err(400, 'Pick 1 to 5 stars'); if (D.reviews.some((r) => r.offer_id === o.id && r.from_id === D.me)) throw err(409, 'You already reviewed this trade');
    D.reviews.push({ offer_id: o.id, from_id: D.me, to_id: o.from_id === D.me ? o.to_id : o.from_id, stars: Math.round(b.stars), body: str(b.body || '', 'Review', 500), created_at: Date.now() }); return { ok: true }; }],
  ['GET', /^\/api\/admin\/earnings$/, () => {
    if (me().handle !== 'you') throw err(403, 'Only the site owner can see earnings');
    const rows = D.fees.slice().sort((a, b) => b.created_at - a.created_at).map((f) => { const o = D.offers.find((x) => x.id === f.offer_id); return { created_at: f.created_at, amount_cents: f.amount_cents, payer: userById(f.payer_id).handle, from_handle: userById(o.from_id).handle, to_handle: userById(o.to_id).handle }; });
    return { trades: rows.length, cents: rows.reduce((a, r) => a + r.amount_cents, 0), rows, payments: 'demo',
      stats: { users: D.users.length, listings: D.items.filter((i) => i.status === 'active').length, open_offers: D.offers.filter((o) => o.status === 'pending').length } };
  }],
];

window.SWAPSY_API = async (method, path, body) => {
  const clean = path.replace(/^\/api\/items\?$/, '/api/items?');
  for (const [m, re, fn] of routes) {
    if (m !== method) continue;
    const match = clean.match(re);
    if (!match) continue;
    const out = await fn(match, body || {});
    if (method !== 'GET' || /\/threads\/|\/me$/.test(path)) save();
    return JSON.parse(JSON.stringify(out));
  }
  throw err(404, 'Not found');
};
window.SWAPSY_RESET = () => { D = seed(); save(); };
})();
