// Swapsy browser code: talks to the JSON API in app.js.
(() => {
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (c) => '$' + (c / 100).toFixed(2);

const S = { me: null, feeCents: 100, payments: 'demo', items: new Map(), cat: 'all', view: 'shop', pick: null };

async function api(path, opts = {}) {
  const o = { credentials: 'same-origin', ...opts, headers: { ...(opts.headers || {}) } };
  if (o.body && !(o.body instanceof FormData)) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(o.body); }
  const r = await fetch(path, o);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(data.error || 'Something went wrong'); e.status = r.status; throw e; }
  return data;
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = 'none'), 3600); }

// ---------- garment art (used when a listing has no photo) ----------
const SHAPES = {
  tee: ['M70 48 L52 55 L28 82 L45 100 L60 90 L60 162 Q100 168 140 162 L140 90 L155 100 L172 82 L148 55 L130 48 Q100 66 70 48Z'],
  hoodie: ['M70 52 L52 58 Q38 92 36 152 L53 154 L60 104 L60 166 Q100 172 140 166 L140 104 L147 154 L164 152 Q162 92 148 58 L130 52Z', 'M72 56 Q100 14 128 56 Q100 72 72 56Z', 'M78 128 H122 L118 150 H82Z'],
  jacket: ['M70 46 L52 54 Q38 92 36 154 L53 156 L60 104 L60 168 H140 L140 104 L147 156 L164 154 Q162 92 148 54 L130 46 L100 80Z', 'M70 46 L86 96 L100 80Z', 'M130 46 L114 96 L100 80Z'],
  jeans: ['M64 38 H136 L144 170 H110 L100 84 L90 170 H56Z', 'M64 38 H136 V50 H64Z'],
  dress: ['M84 34 L77 72 L48 168 Q100 180 152 168 L123 72 L116 34 Q100 48 84 34Z'],
  skirt: ['M70 62 H130 L158 156 Q100 168 42 156Z', 'M70 62 H130 V74 H70Z'],
  sneaker: ['M30 140 Q30 108 62 102 L94 90 Q110 112 142 114 Q172 118 172 140Z', 'M27 139 H175 V151 Q100 160 27 151Z'],
  cap: ['M48 124 Q48 58 100 58 Q152 58 152 124Z', 'M118 116 Q170 110 184 128 Q150 136 116 128Z'],
  bag: ['M48 82 H152 L144 168 H56Z'],
};
const KINDS = Object.keys(SHAPES);
const CATS = [['all', 'All'], ['men', 'Menswear'], ['women', 'Womenswear'], ['shoes', 'Shoes'], ['outer', 'Outerwear'], ['acc', 'Accessories']];
function tint(hex) { // pale background from the garment colour
  const n = parseInt(String(hex).slice(1), 16); if (Number.isNaN(n)) return '#eee';
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v * 0.16 + 255 * 0.84));
  return `rgb(${c.join(',')})`;
}
function art(it) {
  if (it.photo) return `<img src="${esc(it.photo)}" alt="${esc(it.title)}" loading="lazy">`;
  const col = /^#[0-9a-f]{6}$/i.test(it.color) ? it.color : '#888888';
  const extra = it.kind === 'bag' ? `<path d="M74 84 Q74 40 100 40 Q126 40 126 84" fill="none" stroke="${col}" stroke-width="8"/>`
    : it.kind === 'sneaker' ? '<path d="M84 100 L96 112 M92 96 L104 108 M100 93 L112 105" stroke="#fff" stroke-width="4"/>'
    : it.kind === 'cap' ? `<circle cx="100" cy="58" r="5" fill="${col}"/>` : '';
  const shapes = (SHAPES[it.kind] || SHAPES.tee).map((d) => `<path d="${d}" fill="${col}" stroke="rgba(0,0,0,.22)" stroke-width="1.5"/><path d="${d}" fill="url(#sh)"/>`).join('');
  return `<svg viewBox="0 0 200 200" role="img" aria-label="${esc(it.title)}"><rect width="200" height="200" fill="${tint(col)}"/><ellipse cx="100" cy="180" rx="62" ry="7" fill="rgba(0,0,0,.12)"/>${extra}${shapes}</svg>`;
}
const DEMO_PILE = [{ kind: 'hoodie', color: '#2f6b4f', title: '' }, { kind: 'dress', color: '#7a1f3d', title: '' }, { kind: 'sneaker', color: '#f7f7f7', title: '' }];

function tile(it, actions = '') {
  S.items.set(it.id, it);
  const badge = it.status === 'traded' ? '<span class="tag">Received in a trade</span>' : it.mine ? '<span class="tag">Yours</span>' : '';
  return `<div class="tile" data-open="${it.id}" tabindex="0" role="button" aria-label="${esc(it.title)}">
    ${art(it)}${badge}
    <div class="meta"><div class="ttl">${esc(it.title)}</div><div><span class="price">≈ $${esc(it.value)}</span> <span class="small">· ${esc(it.size)}</span></div>
    <div class="small">${esc(it.brand || 'No brand')} · @${esc(it.owner)}</div><div class="wants">⇄ ${esc(it.wants || 'Open to offers')}</div>${actions}</div></div>`;
}

// ---------- views ----------
let shopReq = 0;
async function renderShop() {
  const q = $('#q').value.trim(), id = ++shopReq;
  $('#cats').innerHTML = CATS.map((c) => `<button data-cat="${c[0]}" class="${c[0] === S.cat ? 'on' : ''}">${c[1]}</button>`).join('');
  let items = [];
  try { items = (await api(`/api/items?cat=${encodeURIComponent(S.cat)}&q=${encodeURIComponent(q)}`)).items; }
  catch (e) { $('#grid').innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  if (id !== shopReq) return;
  $('#gridTitle').textContent = q ? `Results for “${q}”` : S.cat === 'all' ? 'Fresh to trade' : CATS.find((c) => c[0] === S.cat)[1];
  $('#gridSub').textContent = `${items.length} item${items.length === 1 ? '' : 's'} open to swaps`;
  $('#grid').innerHTML = items.map((i) => tile(i)).join('') || `<div class="empty">${q || S.cat !== 'all' ? 'Nothing matches yet. Try another search.' : 'No listings yet. <a href="#closet">Be the first to list something.</a>'}</div>`;
  const pile = items.slice(0, 3);
  $('#pile').innerHTML = (pile.length === 3 ? pile : DEMO_PILE).map(art).join('');
}

async function renderCloset() {
  if (!S.me) { $('#closetGrid').innerHTML = '<div class="empty"><a href="#account">Log in</a> to see your closet.</div>'; return; }
  const { items } = await api('/api/items/mine');
  $('#closetGrid').innerHTML = items.map((i) => tile(i, i.status === 'traded'
    ? `<div class="acts"><button class="btn ghost" data-relist="${i.id}">Relist for trade</button></div>` : '')).join('')
    || '<div class="empty">Your closet is empty. List your first piece.</div>';
}

function offerRow(o) {
  const st = o.status === 'awaiting_payment' ? 'pending' : o.status;
  let who = o.incoming ? `@${o.from} offers their ${o.give.title}` : `You offered @${o.to} your ${o.give.title}`;
  let body = '';
  if (o.incoming && o.status === 'pending') body = `<div class="track"><button class="btn acc" data-acc="${o.id}">Accept</button><button class="btn ghost" data-dec="${o.id}">Decline</button></div>`;
  if (!o.incoming && o.status === 'pending') body = `<div class="track"><button class="btn ghost" data-cancel="${o.id}">Withdraw offer</button></div>`;
  if (o.status === 'accepted') {
    body = `<div class="small">Post your item to @${esc(o.incoming ? o.from : o.to)}:</div><div class="addr">${esc(o.their_address || 'No address on file')}</div>
      <form class="track" data-track="${o.id}"><input name="tracking" maxlength="80" placeholder="Your tracking number" value="${esc(o.my_tracking)}" aria-label="Your tracking number"><button class="btn ghost">Save</button></form>
      <div class="small">Their tracking: ${esc(o.their_tracking || 'not added yet')}</div>`;
  }
  return `<div class="row"><div class="thumb">${art(o.give)}</div><span class="swap">⇄</span><div class="thumb">${art(o.get)}</div>
    <div style="flex:1;min-width:180px"><b>${esc(who)}</b><div class="small">for ${o.incoming ? 'your' : 'their'} ${esc(o.get.title)} · fee ${money(o.fee_cents)} paid by ${o.incoming ? '@' + esc(o.from) : 'you'}</div>
    <span class="status ${esc(st)}">${esc(o.status.replace('_', ' '))}</span>${body}</div></div>`;
}
async function renderOffers() {
  if (!S.me) { $('#inList').innerHTML = $('#outList').innerHTML = '<p class="small"><a href="#account">Log in</a> to see offers.</p>'; return; }
  const { offers } = await api('/api/offers');
  const inc = offers.filter((o) => o.incoming), out = offers.filter((o) => !o.incoming);
  const pend = inc.filter((o) => o.status === 'pending').length;
  $('#ob').hidden = !pend; $('#ob').textContent = pend;
  $('#inList').innerHTML = inc.map(offerRow).join('') || '<p class="small">No offers yet.</p>';
  $('#outList').innerHTML = out.map(offerRow).join('') || '<p class="small">You haven\'t offered any trades yet. Find something in the shop.</p>';
}

function renderAccount() {
  $('#authBox').hidden = !!S.me; $('#profileBox').hidden = !S.me;
  $('#acctTitle').textContent = S.me ? 'Your account' : 'Log in';
  $('#acctSub').textContent = S.me ? (S.me.address ? 'Your details for trading.' : 'Add your shipping address so you can trade.') : 'Log in or create an account to list items and trade.';
  if (S.me) { $('#whoami').textContent = '@' + S.me.handle; $('#whoEmail').textContent = S.me.email; $('#addrForm').address.value = S.me.address || ''; }
}

async function renderEarnings() {
  if (!S.me?.admin) { $('#ledger').innerHTML = '<p class="small">Only the site owner can see this page.</p>'; return; }
  const d = await api('/api/admin/earnings');
  $('#total').textContent = money(d.cents);
  $('#totSub').textContent = `from ${d.trades} completed trade${d.trades === 1 ? '' : 's'}${d.payments === 'demo' ? ' (demo mode, nothing actually charged)' : ''}`;
  $('#siteStats').textContent = `${d.stats.users} members · ${d.stats.listings} live listings · ${d.stats.open_offers} open offers`;
  $('#ledger').innerHTML = d.rows.map((l) => `<div class="row" style="justify-content:space-between"><div><b>@${esc(l.from_handle)} ⇄ @${esc(l.to_handle)}</b><div class="small">${new Date(l.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} · paid by @${esc(l.payer)}</div></div><span class="price" style="white-space:nowrap">+${money(l.amount_cents)}</span></div>`).join('') || '<p class="small">No fees yet.</p>';
}

const VIEWS = { shop: renderShop, closet: renderCloset, offers: renderOffers, account: renderAccount, earnings: renderEarnings };
async function render() {
  for (const s of document.querySelectorAll('.view')) s.classList.toggle('on', s.id === 'v-' + S.view);
  for (const a of document.querySelectorAll('.nav a')) a.classList.toggle('on', a.dataset.v === S.view);
  $('#cats').style.display = S.view === 'shop' ? '' : 'none';
  $('#earnLink').hidden = !S.me?.admin;
  $('#acctLbl').textContent = S.me ? ' @' + S.me.handle : ' Log in';
  for (const el of document.querySelectorAll('.feeTxt')) el.textContent = money(S.feeCents).replace('.00', '');
  try { await VIEWS[S.view](); } catch (e) { if (e.status === 401) { S.me = null; location.hash = 'account'; } else toast(e.message); }
}
function route() { const h = location.hash.slice(1); S.view = VIEWS[h] ? h : 'shop'; render(); window.scrollTo(0, 0); }

// ---------- item dialog and trading ----------
const dlg = $('#dlg');
function openItem(id) {
  const it = S.items.get(id); if (!it) return;
  dlg.innerHTML = `<div class="dlg"><button class="x" data-close aria-label="Close">×</button><div class="big">${art(it)}</div><div>
    <div class="small">@${esc(it.owner)}</div><h3>${esc(it.title)}</h3>
    <div class="price" style="font-size:20px">Worth about $${esc(it.value)}</div>
    <dl class="facts"><dt>Brand</dt><dd>${esc(it.brand || 'No brand')}</dd><dt>Size</dt><dd>${esc(it.size)}</dd><dt>Condition</dt><dd>${esc(it.cond)}</dd><dt>Swap for</dt><dd>${esc(it.wants || 'Open to offers')}</dd></dl>
    ${it.mine ? (it.status === 'active' ? `<button class="btn ghost" data-remove="${it.id}">Remove listing</button>` : '')
      : `<button class="btn acc" style="width:100%" data-propose="${it.id}">Propose a trade</button><p class="note">Trade fee ${money(S.feeCents)}, only charged if they accept.</p>`}
  </div></div>`;
  if (!dlg.open) dlg.showModal();
}
async function openPropose(id) {
  if (!S.me) { dlg.close(); location.hash = 'account'; toast('Log in to propose a trade.'); return; }
  const it = S.items.get(id);
  const mine = (await api('/api/items/mine')).items.filter((i) => i.status === 'active');
  const g = mine.find((m) => m.id === S.pick);
  const needAddr = !S.me.address;
  dlg.innerHTML = `<div class="dlg" style="grid-template-columns:1fr"><button class="x" data-close aria-label="Close">×</button><div>
    <h3>Offer a swap for ${esc(it.title)}</h3><div class="small">Choose one of your pieces to send @${esc(it.owner)}.</div>
    <div class="pick">${mine.map((m) => `<button data-pick="${m.id}" data-for="${it.id}" class="${m.id === S.pick ? 'on' : ''}">${art(m)}<div style="margin-top:4px"><b>${esc(m.title)}</b><br>≈ $${esc(m.value)}</div></button>`).join('') || '<p class="small">You have no active listings. <a href="#closet" data-close>List something first.</a></p>'}</div>
    <div class="bill"><div><span>You send</span><b>${g ? esc(g.title) : 'Pick an item'}</b></div><div><span>You get</span><b>${esc(it.title)}</b></div>
      <div><span>Shipping</span><span>Each person posts their own item</span></div><div class="tot"><span>Trade fee (held, charged if accepted)</span><span>${money(S.feeCents)}</span></div></div>
    ${needAddr ? '<p class="err">Add your shipping address in <a href="#account" data-close>Account</a> before trading.</p>' : ''}
    <p class="err" id="payErr"></p>
    <button class="btn acc" style="width:100%" ${g && !needAddr ? '' : 'disabled'} data-pay="${it.id}">${S.payments === 'stripe' ? 'Continue to secure payment' : 'Send offer (demo payment)'}</button>
  </div></div>`;
  if (!dlg.open) dlg.showModal();
}
async function sendOffer(getId, btn) {
  btn.disabled = true;
  try {
    const r = await api('/api/offers', { method: 'POST', body: { give: S.pick, get: getId } });
    if (r.checkoutUrl) { location.href = r.checkoutUrl; return; }
    dlg.close(); S.pick = null; toast('Offer sent!'); location.hash = 'offers'; render();
  } catch (e) { $('#payErr').textContent = e.message; btn.disabled = false; }
}

async function act(fn, msg) { try { await fn(); if (msg) toast(msg); } catch (e) { toast(e.message); } render(); }

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-open],[data-cat],[data-close],[data-propose],[data-pick],[data-pay],[data-remove],[data-acc],[data-dec],[data-cancel],[data-relist],[data-tab]');
  if (!t) return;
  const d = t.dataset;
  if (d.cat) { S.cat = d.cat; renderShop(); }
  else if ('close' in d) dlg.close();
  else if (d.propose) openPropose(+d.propose).catch((er) => toast(er.message));
  else if (d.pick) { S.pick = +d.pick; openPropose(+d.for).catch((er) => toast(er.message)); }
  else if (d.pay) sendOffer(+d.pay, t);
  else if (d.remove) { dlg.close(); act(() => api(`/api/items/${d.remove}`, { method: 'DELETE' }), 'Listing removed.'); }
  else if (d.acc) { t.disabled = true; act(() => api(`/api/offers/${d.acc}/accept`, { method: 'POST' }), 'Trade done! Swap addresses are now shown.'); }
  else if (d.dec) act(() => api(`/api/offers/${d.dec}/decline`, { method: 'POST' }), 'Declined. Their card hold is released.');
  else if (d.cancel) act(() => api(`/api/offers/${d.cancel}/cancel`, { method: 'POST' }), 'Offer withdrawn. Your card hold is released.');
  else if (d.relist) act(() => api(`/api/items/${d.relist}/relist`, { method: 'POST' }), 'Back up for trade.');
  else if (d.tab) setTab(d.tab);
  else if (d.open) openItem(+d.open);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset?.open) openItem(+e.target.dataset.open); });
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-track]'); if (!f) return;
  e.preventDefault();
  act(() => api(`/api/offers/${f.dataset.track}/tracking`, { method: 'POST', body: { tracking: f.tracking.value } }), 'Tracking saved.');
});
let qTimer;
$('#q').addEventListener('input', () => { if (S.view !== 'shop') location.hash = 'shop'; clearTimeout(qTimer); qTimer = setTimeout(renderShop, 200); });
$('#sellBtn').addEventListener('click', () => { location.hash = S.me ? 'closet' : 'account'; setTimeout(() => $('#fTitle').focus(), 50); });
$('#fKind').innerHTML = KINDS.map((k) => `<option value="${k}">${k[0].toUpperCase() + k.slice(1)}</option>`).join('');
$('#yr').textContent = new Date().getFullYear();

// ---------- forms ----------
let tab = 'login';
function setTab(t) {
  tab = t;
  for (const b of document.querySelectorAll('[data-tab]')) b.classList.toggle('on', b.dataset.tab === t);
  $('#handleRow').hidden = t !== 'signup';
  $('#authForm').handle.required = t === 'signup';
  $('#authForm').password.autocomplete = t === 'signup' ? 'new-password' : 'current-password';
  $('#authBtn').textContent = t === 'signup' ? 'Create account' : 'Log in';
  $('#authErr').textContent = '';
}
$('#authForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, body = { email: f.email.value, password: f.password.value };
  if (tab === 'signup') body.handle = f.handle.value;
  try {
    S.me = (await api(tab === 'signup' ? '/api/signup' : '/api/login', { method: 'POST', body })).user;
    f.reset(); toast(tab === 'signup' ? 'Welcome to swapsy!' : 'Logged in.');
    location.hash = tab === 'signup' ? 'account' : 'shop'; render();
  } catch (er) { $('#authErr').textContent = er.message; }
});
$('#addrForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try { S.me = (await api('/api/me', { method: 'PUT', body: { address: e.target.address.value } })).user; $('#addrErr').textContent = ''; toast('Address saved.'); render(); }
  catch (er) { $('#addrErr').textContent = er.message; }
});
$('#logoutBtn').addEventListener('click', async () => { await api('/api/logout', { method: 'POST' }).catch(() => {}); S.me = null; location.hash = 'shop'; render(); });
$('#listForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!S.me) { location.hash = 'account'; return; }
  const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
  try { await api('/api/items', { method: 'POST', body: new FormData(e.target) }); e.target.reset(); $('#listErr').textContent = ''; toast('Listed! It now shows in the shop.'); render(); }
  catch (er) { $('#listErr').textContent = er.message; }
  btn.disabled = false;
});

// ---------- start ----------
async function start() {
  try { const d = await api('/api/me'); S.me = d.user; S.feeCents = d.feeCents; S.payments = d.payments; } catch (e) { /* offline: show the shop anyway */ }
  $('#demoBanner').hidden = S.payments !== 'demo';
  const p = new URLSearchParams(location.search);
  if (p.get('paid')) {
    try { const r = await api(`/api/offers/${encodeURIComponent(p.get('paid'))}/confirm`, { method: 'POST' }); toast(r.status === 'pending' ? 'Payment held. Your offer has been sent!' : 'Payment is still processing. Check back in a minute.'); }
    catch (e) { toast(e.message); }
  } else if (p.get('unpaid')) toast('Payment cancelled, so the offer was not sent.');
  if (p.has('paid') || p.has('unpaid')) history.replaceState(null, '', '/' + location.hash);
  window.addEventListener('hashchange', route);
  route();
}
start();
})();
