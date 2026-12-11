// Swapsy browser code. Talks to the JSON API in app.js, or, on the demo page,
// to the in-browser stand-in in demo-api.js (window.SWAPSY_API).
(() => {
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (c) => '$' + (c / 100).toFixed(2);
const S = { me: null, counts: { offers: 0, messages: 0 }, feeCents: 100, payments: 'demo', items: new Map(), cat: 'all', brand: '', following: false, view: 'shop', arg: '', pick: null, demo: null };

async function api(path, opts = {}) {
  if (window.SWAPSY_API) return window.SWAPSY_API(opts.method || 'GET', path, opts.body);
  const o = { credentials: 'same-origin', ...opts, headers: { ...(opts.headers || {}) } };
  if (o.body && !(o.body instanceof FormData)) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(o.body); }
  const r = await fetch(path, o);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(data.error || 'Something went wrong'); e.status = r.status; throw e; }
  return data;
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = 'none'), 3600); }
function ago(ts) {
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + 'm ago'; if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  if (s < 7 * 86400) return Math.floor(s / 86400) + 'd ago';
  return new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' });
}
const stars = (r) => { const n = Math.round(r || 0); return `<span class="stars" aria-label="${n} out of 5 stars">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span>`; };
const AVC = ['#2b3cff', '#e0234e', '#0b8a5a', '#c76b00', '#7a3dd6', '#0a7ea4', '#b5345f', '#3d5a1e'];
function av(handle, cls = '') {
  let h = 0; for (const c of String(handle)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `<span class="av ${cls}" style="background:${AVC[h % AVC.length]}" aria-hidden="true">${esc(String(handle || '?')[0])}</span>`;
}
const heart = '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/></svg>';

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
function tint(hex) {
  const n = parseInt(String(hex).slice(1), 16); if (Number.isNaN(n)) return '#eee';
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v * 0.16 + 255 * 0.84));
  return `rgb(${c.join(',')})`;
}
const safeUrl = (u) => (/^(\/|https:\/\/|data:image\/(jpeg|png|webp|gif);)/.test(String(u)) ? u : '');
function drawing(it) {
  const col = /^#[0-9a-f]{6}$/i.test(it.color) ? it.color : '#888888';
  const extra = it.kind === 'bag' ? `<path d="M74 84 Q74 40 100 40 Q126 40 126 84" fill="none" stroke="${col}" stroke-width="8"/>`
    : it.kind === 'sneaker' ? '<path d="M84 100 L96 112 M92 96 L104 108 M100 93 L112 105" stroke="#fff" stroke-width="4"/>'
    : it.kind === 'cap' ? `<circle cx="100" cy="58" r="5" fill="${col}"/>` : '';
  const shapes = (SHAPES[it.kind] || SHAPES.tee).map((d) => `<path d="${d}" fill="${col}" stroke="rgba(0,0,0,.22)" stroke-width="1.5"/><path d="${d}" fill="url(#sh)"/>`).join('');
  return `<svg viewBox="0 0 200 200" role="img" aria-label="${esc(it.title)}"><rect width="200" height="200" fill="${tint(col)}"/><ellipse cx="100" cy="180" rx="62" ry="7" fill="rgba(0,0,0,.12)"/>${extra}${shapes}</svg>`;
}
const art = (it, i = 0) => { const p = it.photos?.[i] ?? (i === 0 ? it.photo : null); const u = p && safeUrl(p); return u ? `<img src="${esc(u)}" alt="${esc(it.title)}" loading="lazy">` : drawing(it); };
const DEMO_PILE = [{ kind: 'hoodie', color: '#2f6b4f', title: '' }, { kind: 'dress', color: '#7a1f3d', title: '' }, { kind: 'sneaker', color: '#f7f7f7', title: '' }];

function tile(it, actions = '') {
  S.items.set(it.id, it);
  const badge = it.status === 'traded' ? '<span class="tag">Received in a trade</span>' : it.mine ? '<span class="tag">Yours</span>' : '';
  return `<div class="tile" data-open="${it.id}" tabindex="0" role="link" aria-label="${esc(it.title)}">
    <div class="img">${art(it)}${badge}<button class="likes ${it.liked ? 'on' : ''}" data-like="${it.id}" aria-label="${it.liked ? 'Unsave' : 'Save'}">${heart}${it.likes || ''}</button></div>
    <div class="meta"><div class="ttl">${esc(it.title)}</div><div><span class="price">≈ $${esc(it.value)}</span> <span class="small">· ${esc(it.size)}</span></div>
    <div class="small">${esc(it.brand || 'No brand')}</div><div class="wants">⇄ ${esc(it.wants || 'Open to offers')}</div>${actions}</div></div>`;
}
const grid = (items, empty) => items.map((i) => tile(i)).join('') || `<div class="empty">${empty}</div>`;

// ---------- shop ----------
let shopReq = 0;
function shopQuery() {
  const p = new URLSearchParams({ cat: S.cat, q: $('#q').value.trim(), sort: $('#fSort').value });
  if (S.brand) p.set('brand', S.brand);
  if ($('#fSize').value) p.set('size', $('#fSize').value);
  if ($('#fCond').value) p.set('cond', $('#fCond').value);
  const [mn, mx] = ($('#fVal').value || '-').split('-');
  if (+mn) p.set('min', mn); if (+mx) p.set('max', mx);
  if (S.following) p.set('following', '1');
  return p;
}
async function renderShop() {
  const id = ++shopReq, p = shopQuery(), q = p.get('q');
  const filtered = !!(S.brand || S.following || $('#fSize').value || $('#fCond').value || $('#fVal').value);
  $('#cats').innerHTML = CATS.map((c) => `<button data-cat="${c[0]}" class="${c[0] === S.cat ? 'on' : ''}">${c[1]}</button>`).join('');
  $('#fFollow').hidden = !S.me; $('#fFollow').classList.toggle('on', S.following);
  $('#fClear').hidden = !filtered;
  $('#hero').hidden = !!(q || filtered || S.cat !== 'all');
  const [items, brands] = await Promise.all([api('/api/items?' + p).then((d) => d.items), api('/api/brands').then((d) => d.brands).catch(() => [])]);
  if (id !== shopReq) return;
  $('#brandRow').innerHTML = brands.length ? `<div class="brands"><b>Shop by brand</b>${brands.map((b) => `<button class="chip ${b.brand.toLowerCase() === S.brand.toLowerCase() ? 'on' : ''}" data-brand="${esc(b.brand)}">${esc(b.brand)}</button>`).join('')}</div>` : '';
  $('#gridTitle').textContent = q ? `Results for “${q}”` : S.following ? 'From people you follow' : S.brand ? S.brand : S.cat === 'all' ? 'Fresh to trade' : CATS.find((c) => c[0] === S.cat)[1];
  $('#gridSub').textContent = `${items.length} item${items.length === 1 ? '' : 's'} open to swaps`;
  $('#grid').innerHTML = grid(items, q || filtered || S.cat !== 'all' ? 'Nothing matches yet. Try another search or clear filters.' : 'No listings yet. <a href="#closet">Be the first to list something.</a>');
  const pile = items.filter((i) => !i.mine).slice(0, 3);
  $('#pile').innerHTML = (pile.length === 3 ? pile : DEMO_PILE).map((i) => art(i)).join('');
}

// ---------- item page ----------
async function renderItem() {
  const d = await api('/api/items/' + encodeURIComponent(S.arg));
  const it = d.item, sel = d.seller; S.items.set(it.id, it);
  const n = Math.max(1, it.photos?.length || 0);
  const actions = it.mine
    ? `<div class="acts2"><button class="btn ghost" data-edit="${it.id}">Edit listing</button>${it.status === 'active' ? `<button class="btn ghost" data-remove="${it.id}">Remove</button>` : '<span></span>'}<span></span></div>`
    : `<div class="acts2"><button class="btn acc" data-propose="${it.id}" ${it.status !== 'active' ? 'disabled' : ''}>${it.status === 'active' ? 'Propose a trade' : 'Already traded'}</button><a class="btn ghost msgBtn" href="#chat-${esc(it.owner)}" data-msgitem="${it.id}" style="display:inline-flex;align-items:center;justify-content:center;text-decoration:none">Message @${esc(it.owner)}</a><button class="likeBig ${it.liked ? 'on' : ''}" data-like="${it.id}" aria-label="Save">${heart}</button></div>`;
  $('#itemPage').innerHTML = `<a class="back" href="#shop">← Back to shop</a>
    <div class="ip"><div class="gal"><div class="main" id="galMain">${art(it, 0)}</div>
      ${n > 1 ? `<div class="thumbs">${Array.from({ length: n }, (_, i) => `<button data-photo="${i}" class="${i ? '' : 'on'}" aria-label="Photo ${i + 1}">${art(it, i)}</button>`).join('')}</div>` : ''}</div>
    <div><h1>${esc(it.title)}</h1><div class="price" style="font-size:22px">Worth about $${esc(it.value)}</div>
      <div class="pills"><span>Size ${esc(it.size)}</span><span>${esc(it.brand || 'No brand')}</span><span>${esc(it.cond)}</span><span>${esc(it.kind[0].toUpperCase() + it.kind.slice(1))}</span></div>
      ${actions}
      <div class="small">Would swap for</div><div style="font-weight:600;margin-bottom:12px">${esc(it.wants || 'Open to offers')}</div>
      ${it.description ? `<div class="small">Description</div><div class="desc">${esc(it.description)}</div>` : ''}
      <div class="small" style="margin-bottom:14px">Listed ${ago(it.created_at)} · ${it.likes || 0} like${it.likes === 1 ? '' : 's'} · trade fee ${money(S.feeCents)}, only charged if accepted</div>
      <a class="seller" href="#u-${esc(sel.handle)}">${av(sel.handle)}<div><b>@${esc(sel.handle)}</b><div class="small">${sel.rating ? stars(sel.rating) + ` ${sel.rating} (${sel.reviews_count})` : 'No reviews yet'} · ${sel.trades} trade${sel.trades === 1 ? '' : 's'}</div>${sel.location ? `<div class="small">${esc(sel.location)}</div>` : ''}</div></a>
    </div></div>
    ${d.more.length ? `<div class="sec"><h3>More from @${esc(sel.handle)}</h3><div class="grid">${grid(d.more)}</div></div>` : ''}
    ${d.similar.length ? `<div class="sec"><h3>Similar items</h3><div class="grid">${grid(d.similar)}</div></div>` : ''}`;
}

// ---------- profile ----------
let ptab = 'shop';
async function renderUser() {
  const d = await api('/api/users/' + encodeURIComponent(S.arg));
  const u = d.user;
  const joined = new Date(u.created_at).toLocaleDateString([], { month: 'long', year: 'numeric' });
  const btns = u.is_me ? '<a class="btn ghost" href="#account" style="display:inline-flex;align-items:center;text-decoration:none">Edit profile</a>'
    : `<button class="btn ${u.is_following ? 'ghost' : 'acc'}" data-follow="${esc(u.handle)}" data-on="${u.is_following ? 1 : 0}">${u.is_following ? 'Following' : 'Follow'}</button> <a class="btn ghost" href="#chat-${esc(u.handle)}" style="display:inline-flex;align-items:center;text-decoration:none">Message</a>`;
  $('#userPage').innerHTML = `<div class="prof">${av(u.handle)}<div style="flex:1;min-width:220px"><h1>@${esc(u.handle)}</h1>
      <div class="small">${u.location ? esc(u.location) + ' · ' : ''}Joined ${esc(joined)}</div>
      <div style="margin-top:4px">${u.rating ? `${stars(u.rating)} <b>${u.rating}</b> <span class="small">(${u.reviews_count} review${u.reviews_count === 1 ? '' : 's'})</span>` : '<span class="small">No reviews yet</span>'}</div></div>
      <div>${btns}</div></div>
    ${u.bio ? `<p class="desc" style="max-width:60ch">${esc(u.bio)}</p>` : ''}
    <div class="nums"><div><b>${d.items.length}</b>listings</div><div><b>${u.trades}</b>trades</div><div><b>${u.followers}</b>followers</div><div><b>${u.following}</b>following</div></div>
    <div class="ptabs"><button data-ptab="shop" class="${ptab === 'shop' ? 'on' : ''}">Shop</button><button data-ptab="reviews" class="${ptab === 'reviews' ? 'on' : ''}">Reviews (${d.reviews.length})</button></div>
    ${ptab === 'shop' ? `<div class="grid">${grid(d.items, 'Nothing listed right now.')}</div>`
      : d.reviews.map((r) => `<div class="rev"><div>${stars(r.stars)} <a href="#u-${esc(r.from_handle)}"><b>@${esc(r.from_handle)}</b></a> <span class="small">· ${ago(r.created_at)}</span></div>${r.body ? `<div>${esc(r.body)}</div>` : ''}</div>`).join('') || '<p class="small">No reviews yet. Reviews appear after completed trades.</p>'}`;
}

// ---------- saved ----------
async function renderSaved() {
  if (!S.me) { $('#savedGrid').innerHTML = '<div class="empty"><a href="#account">Log in</a> to save items.</div>'; return; }
  const { items } = await api('/api/likes');
  $('#savedGrid').innerHTML = grid(items, 'Nothing saved yet. Tap the heart on anything you like.');
}

// ---------- messages ----------
let chatItem = null;
async function renderMessages() {
  if (!S.me) { $('#threads').innerHTML = '<p class="small" style="padding:16px"><a href="#account">Log in</a> to see messages.</p>'; $('#chat').innerHTML = ''; return; }
  const who = S.view === 'chat' ? S.arg : '';
  $('#inbox').classList.toggle('open', !!who);
  const { threads } = await api('/api/threads');
  const list = who && !threads.some((t) => t.with === who) ? [{ with: who, last: 'New conversation', at: Date.now(), unread: 0 }, ...threads] : threads;
  $('#threads').innerHTML = list.map((t) => `<a class="th ${t.with === who ? 'on' : ''}" href="#chat-${esc(t.with)}">${av(t.with)}<div style="flex:1;min-width:0"><b>@${esc(t.with)}</b><div class="sn">${t.last_mine ? 'You: ' : ''}${esc(t.last)}</div></div><div style="text-align:right"><div class="small">${ago(t.at)}</div>${t.unread ? '<span class="dot" style="display:inline-block"></span>' : ''}</div></a>`).join('')
    || '<p class="small" style="padding:16px">No messages yet. Message someone from any listing.</p>';
  if (!who) { $('#chat').innerHTML = '<div class="empty" style="margin:16px">Pick a conversation.</div>'; return; }
  await renderChat(who);
}
async function renderChat(who, keepDraft) {
  const d = await api('/api/threads/' + encodeURIComponent(who));
  const draft = keepDraft ? $('#msgIn')?.value : '';
  const msgs = d.messages.map((m) => {
    const it = m.item_id && d.items[m.item_id];
    return (it ? `<a class="bitem ${m.mine ? 'me' : ''}" href="#item-${it.id}">${art(it)}<div><b>${esc(it.title)}</b><div class="small">≈ $${esc(it.value)} · ${esc(it.size)}</div></div></a>` : '')
      + `<div class="bub ${m.mine ? 'me' : ''}">${esc(m.body)}<span class="t">${ago(m.created_at)}</span></div>`;
  }).join('');
  const pending = chatItem && S.items.get(chatItem);
  $('#chat').innerHTML = `<div class="chathead"><a href="#messages" class="back" style="margin:0" aria-label="Back to conversations">←</a>${av(d.with.handle)}<a href="#u-${esc(d.with.handle)}"><b>@${esc(d.with.handle)}</b></a><span class="small">${d.with.rating ? stars(d.with.rating) : ''}</span></div>
    <div class="msgs" id="msgs">${msgs || '<p class="small">Say hi and ask about sizing, condition or a swap.</p>'}</div>
    ${pending ? `<div class="small" style="padding:0 16px">About: <b>${esc(pending.title)}</b> <button class="chip" data-unitem style="min-height:28px">×</button></div>` : ''}
    <form class="composer" id="composer"><textarea id="msgIn" rows="1" maxlength="1000" placeholder="Write a message" aria-label="Message"></textarea><button class="btn acc">Send</button></form>`;
  $('#msgIn').value = draft || '';
  const box = $('#msgs'); box.scrollTop = box.scrollHeight;
  refreshCounts();
}

// ---------- closet ----------
function listingFields(it = {}) {
  return `<label>Title<input name="title" required maxlength="60" value="${esc(it.title || '')}" placeholder="e.g. Faded denim jacket"></label>
    <div class="pair"><label>Brand<input name="brand" maxlength="30" value="${esc(it.brand || '')}" placeholder="Brand"></label><label>Size<input name="size" required maxlength="12" value="${esc(it.size || '')}" placeholder="M"></label></div>
    <div class="pair"><label>Type<select name="kind">${KINDS.map((k) => `<option value="${k}" ${it.kind === k ? 'selected' : ''}>${k[0].toUpperCase() + k.slice(1)}</option>`).join('')}</select></label>
      <label>Condition<select name="cond">${['Like new', 'Good', 'Worn in'].map((c) => `<option ${(it.cond || 'Good') === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label></div>
    <div class="pair"><label>Est. value ($)<input name="value" type="number" min="1" max="5000" value="${esc(it.value || 30)}" required></label><label>Colour<input name="color" type="color" value="${esc(it.color || '#2b3cff')}" style="padding:4px"></label></div>
    <label>Would swap for<input name="wants" maxlength="60" value="${esc(it.wants || '')}" placeholder="e.g. Size 9 sneakers, outerwear"></label>
    <label>Description<textarea name="description" rows="3" maxlength="1000" placeholder="Fit, flaws, measurements">${esc(it.description || '')}</textarea></label>
    <label>Photos (up to 4)${it.id ? ' — leave empty to keep current ones' : ''}<input name="photos" type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif"></label>
    <div class="previews"></div><p class="err"></p>`;
}
function bindListingForm(form, submit) {
  form.photos.addEventListener('change', () => {
    const files = [...form.photos.files].slice(0, 4);
    form.querySelector('.previews').innerHTML = '';
    for (const f of files) { const img = new Image(); img.src = URL.createObjectURL(f); form.querySelector('.previews').append(img); }
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
    const fd = new FormData(form);
    fd.delete('photos'); for (const f of [...form.photos.files].slice(0, 4)) fd.append('photos', f);
    try { await submit(fd); } catch (er) { form.querySelector('.err').textContent = er.message; }
    btn.disabled = false;
  });
}
async function renderCloset() {
  $('#myShop').href = S.me ? '#u-' + S.me.handle : '#account';
  if (!S.me) { $('#closetGrid').innerHTML = '<div class="empty"><a href="#account">Log in</a> to see your closet.</div>'; return; }
  const { items } = await api('/api/items/mine');
  $('#closetGrid').innerHTML = items.map((i) => tile(i, `<div class="acts">${i.status === 'traded' ? `<button class="btn ghost" data-relist="${i.id}">Relist</button>` : `<button class="btn ghost" data-edit="${i.id}">Edit</button>`}</div>`)).join('')
    || '<div class="empty">Your closet is empty. List your first piece.</div>';
}
function openEdit(id) {
  const it = S.items.get(id); if (!it) return;
  dlg.innerHTML = `<form class="dlg" id="editForm" style="grid-template-columns:1fr;gap:12px;display:grid"><button type="button" class="x" data-close aria-label="Close">×</button><h3>Edit listing</h3>${listingFields(it)}<button class="btn acc" type="submit">Save changes</button></form>`;
  bindListingForm($('#editForm'), async (fd) => { await api('/api/items/' + id, { method: 'PUT', body: fd }); dlg.close(); toast('Listing updated.'); render(); });
  dlg.showModal();
}

// ---------- offers ----------
function offerRow(o) {
  const st = o.status === 'awaiting_payment' ? 'pending' : o.status;
  const who = o.incoming ? `@${o.from} offers their ${o.give.title}` : `You offered @${o.to} your ${o.give.title}`;
  const other = o.incoming ? o.from : o.to;
  let body = '';
  if (o.incoming && o.status === 'pending') body = `<div class="track"><button class="btn acc" data-acc="${o.id}">Accept</button><button class="btn ghost" data-dec="${o.id}">Decline</button><a class="btn ghost" href="#chat-${esc(other)}" style="display:inline-flex;align-items:center;text-decoration:none">Message</a></div>`;
  if (!o.incoming && o.status === 'pending') body = `<div class="track"><button class="btn ghost" data-cancel="${o.id}">Withdraw offer</button></div>`;
  if (o.status === 'accepted') {
    body = `<div class="small">Post your item to @${esc(other)}:</div><div class="addr">${esc(o.their_address || 'No address on file')}</div>
      <form class="track" data-track="${o.id}"><input name="tracking" maxlength="80" placeholder="Your tracking number" value="${esc(o.my_tracking)}" aria-label="Your tracking number"><button class="btn ghost">Save</button></form>
      <div class="small">Their tracking: ${esc(o.their_tracking || 'not added yet')}</div>
      ${o.my_review ? `<div class="small" style="margin-top:8px">You rated @${esc(other)} ${stars(o.my_review.stars)}</div>`
        : `<form class="revform" data-review="${o.id}"><b>Rate your trade with @${esc(other)}</b><div class="starpick" role="radiogroup" aria-label="Stars">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-star="${n}" aria-label="${n} star${n > 1 ? 's' : ''}">★</button>`).join('')}</div><input name="body" maxlength="500" placeholder="How did it go? (optional)"><input type="hidden" name="stars" value="0"><button class="btn acc">Post review</button></form>`}
      ${o.their_review ? `<div class="small" style="margin-top:6px">@${esc(other)} rated you ${stars(o.their_review.stars)} ${esc(o.their_review.body)}</div>` : ''}`;
  }
  return `<div class="row"><a class="thumb" href="#item-${o.give.id}">${art(o.give)}</a><span class="swap">⇄</span><a class="thumb" href="#item-${o.get.id}">${art(o.get)}</a>
    <div style="flex:1;min-width:180px"><b>${esc(who)}</b><div class="small">for ${o.incoming ? 'your' : 'their'} ${esc(o.get.title)} · ${ago(o.created_at)} · fee ${money(o.fee_cents)} paid by ${o.incoming ? '@' + esc(o.from) : 'you'}</div>
    <span class="status ${esc(st)}">${esc(o.status.replace('_', ' '))}</span>${body}</div></div>`;
}
async function renderOffers() {
  if (!S.me) { $('#inList').innerHTML = $('#outList').innerHTML = '<p class="small"><a href="#account">Log in</a> to see offers.</p>'; return; }
  const { offers } = await api('/api/offers');
  $('#inList').innerHTML = offers.filter((o) => o.incoming).map(offerRow).join('') || '<p class="small">No offers yet.</p>';
  $('#outList').innerHTML = offers.filter((o) => !o.incoming).map(offerRow).join('') || '<p class="small">You haven\'t offered any trades yet. Find something in the shop.</p>';
  refreshCounts();
}

// ---------- account and earnings ----------
function renderAccount() {
  $('#authBox').hidden = !!S.me; $('#profileBox').hidden = !S.me;
  $('#acctTitle').textContent = S.me ? 'Your account' : 'Log in';
  $('#acctSub').textContent = S.me ? (S.me.address ? 'Your profile and shipping details.' : 'Add your shipping address so you can trade.') : 'Log in or create an account to list items and trade.';
  if (S.me) {
    $('#whoAv').innerHTML = av(S.me.handle); $('#whoAv .av').style.cssText += ';width:64px;height:64px;font-size:28px';
    $('#whoami').textContent = '@' + S.me.handle; $('#whoEmail').textContent = S.me.email; $('#viewShop').href = '#u-' + S.me.handle;
    const f = $('#profForm'); f.address.value = S.me.address || ''; f.bio.value = S.me.bio || ''; f.location.value = S.me.location || '';
  }
}
async function renderEarnings() {
  if (!S.me?.admin) { $('#ledger').innerHTML = '<p class="small">Only the site owner can see this page.</p>'; return; }
  const d = await api('/api/admin/earnings');
  $('#total').textContent = money(d.cents);
  $('#totSub').textContent = `from ${d.trades} completed trade${d.trades === 1 ? '' : 's'}${d.payments === 'demo' ? ' (demo mode, nothing actually charged)' : ''}`;
  $('#siteStats').textContent = `${d.stats.users} members · ${d.stats.listings} live listings · ${d.stats.open_offers} open offers`;
  $('#ledger').innerHTML = d.rows.map((l) => `<div class="row" style="justify-content:space-between"><div><b>@${esc(l.from_handle)} ⇄ @${esc(l.to_handle)}</b><div class="small">${new Date(l.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} · paid by @${esc(l.payer)}</div></div><span class="price" style="white-space:nowrap">+${money(l.amount_cents)}</span></div>`).join('') || '<p class="small">No fees yet.</p>';
}

// ---------- routing ----------
const VIEWS = { shop: renderShop, item: renderItem, user: renderUser, saved: renderSaved, messages: renderMessages, chat: renderMessages, closet: renderCloset, offers: renderOffers, account: renderAccount, earnings: renderEarnings };
const SECTION = { chat: 'messages' };
function header() {
  $('#earnLink').hidden = !S.me?.admin;
  $('#acctLbl').textContent = S.me ? ' @' + S.me.handle : ' Log in';
  $('#acctAv').innerHTML = S.me ? av(S.me.handle) : '<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/></svg>';
  $('#ob').hidden = !S.counts.offers; $('#ob').textContent = S.counts.offers;
  $('#mb').hidden = !S.counts.messages; $('#mb').textContent = S.counts.messages;
  for (const el of document.querySelectorAll('.feeTxt')) el.textContent = money(S.feeCents).replace('.00', '');
}
async function render() {
  const sec = SECTION[S.view] || S.view;
  for (const s of document.querySelectorAll('.view')) s.classList.toggle('on', s.id === 'v-' + sec);
  for (const a of document.querySelectorAll('.nav a')) a.classList.toggle('on', a.dataset.v === sec);
  $('#cats').style.display = S.view === 'shop' ? '' : 'none';
  header();
  try { await VIEWS[S.view](); }
  catch (e) {
    if (e.status === 401) { S.me = null; location.hash = 'account'; }
    else if (e.status === 404 && (S.view === 'item' || S.view === 'user')) $(S.view === 'item' ? '#itemPage' : '#userPage').innerHTML = `<div class="empty" style="margin-top:32px">${esc(e.message)}. <a href="#shop">Back to shop</a></div>`;
    else toast(e.message);
  }
}
function route() {
  const h = decodeURIComponent(location.hash.slice(1));
  let m;
  if ((m = h.match(/^item-(\d+)$/))) { S.view = 'item'; S.arg = m[1]; }
  else if ((m = h.match(/^u-([a-z0-9._]{1,20})$/i))) { if (S.arg !== m[1]) ptab = 'shop'; S.view = 'user'; S.arg = m[1]; }
  else if ((m = h.match(/^chat-([a-z0-9._]{1,20})$/i))) { S.view = 'chat'; S.arg = m[1]; }
  else { S.view = VIEWS[h] ? h : 'shop'; S.arg = ''; if (S.view !== 'chat') chatItem = null; }
  render(); window.scrollTo(0, 0);
}
async function refreshCounts() {
  try { const d = await api('/api/me'); S.me = d.user; S.counts = d.counts || S.counts; S.demo = d.demo || null; header(); banner(); } catch (e) { /* offline */ }
}

// ---------- trading dialog ----------
const dlg = $('#dlg');
async function openPropose(id) {
  if (!S.me) { dlg.close(); location.hash = 'account'; toast('Log in to propose a trade.'); return; }
  const it = S.items.get(id);
  const mine = (await api('/api/items/mine')).items.filter((i) => i.status === 'active');
  const g = mine.find((m) => m.id === S.pick);
  const needAddr = !S.me.address;
  dlg.innerHTML = `<div class="dlg" style="grid-template-columns:1fr"><button class="x" data-close aria-label="Close">×</button><div>
    <h3>Offer a swap for ${esc(it.title)}</h3><div class="small">Choose one of your pieces to send @${esc(it.owner)}. They want: ${esc(it.wants || 'anything')}.</div>
    <div class="pick">${mine.map((m) => `<button data-pick="${m.id}" data-for="${it.id}" class="${m.id === S.pick ? 'on' : ''}">${art(m)}<div style="margin-top:4px"><b>${esc(m.title)}</b><br>≈ $${esc(m.value)}</div></button>`).join('') || '<p class="small">You have no active listings. <a href="#closet" data-close>List something first.</a></p>'}</div>
    <div class="bill"><div><span>You send</span><b>${g ? esc(g.title) : 'Pick an item'}</b></div><div><span>You get</span><b>${esc(it.title)}</b></div>
      ${g ? `<div><span>Value difference</span><span>${g.value === it.value ? 'Even swap' : `$${Math.abs(g.value - it.value)} ${g.value > it.value ? 'in their favour' : 'in your favour'}`}</span></div>` : ''}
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
    dlg.close(); S.pick = null; toast('Offer sent!'); location.hash = 'offers';
  } catch (e) { $('#payErr').textContent = e.message; btn.disabled = false; }
}
async function act(fn, msg) { try { await fn(); if (msg) toast(msg); } catch (e) { toast(e.message); } await refreshCounts(); render(); }

async function toggleLike(id, btn) {
  if (!S.me) { location.hash = 'account'; toast('Log in to save items.'); return; }
  const it = S.items.get(id); const on = !(it?.liked ?? btn.classList.contains('on'));
  try {
    const r = await api(`/api/items/${id}/like`, { method: on ? 'POST' : 'DELETE' });
    if (it) { it.liked = r.liked; it.likes = r.likes; }
    for (const b of document.querySelectorAll(`[data-like="${id}"]`)) { b.classList.toggle('on', r.liked); if (b.classList.contains('likes')) b.innerHTML = heart + (r.likes || ''); }
    if (S.view === 'saved' && !r.liked) renderSaved();
  } catch (e) { toast(e.message); }
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-like],[data-open],[data-cat],[data-close],[data-propose],[data-pick],[data-pay],[data-remove],[data-acc],[data-dec],[data-cancel],[data-relist],[data-tab],[data-edit],[data-brand],[data-photo],[data-follow],[data-ptab],[data-star],[data-msgitem],[data-unitem],[data-demo]');
  if (!t) return;
  const d = t.dataset;
  if (d.like) { e.preventDefault(); toggleLike(+d.like, t); }
  else if (d.cat) { S.cat = d.cat; renderShop(); }
  else if ('close' in d) dlg.close();
  else if (d.propose) openPropose(+d.propose).catch((er) => toast(er.message));
  else if (d.pick) { S.pick = +d.pick; openPropose(+d.for).catch((er) => toast(er.message)); }
  else if (d.pay) sendOffer(+d.pay, t);
  else if (d.remove) act(() => api(`/api/items/${d.remove}`, { method: 'DELETE' }), 'Listing removed.').then(() => { if (S.view === 'item') location.hash = 'closet'; });
  else if (d.acc) { t.disabled = true; act(() => api(`/api/offers/${d.acc}/accept`, { method: 'POST' }), 'Trade done! Swap addresses are now shown.'); }
  else if (d.dec) act(() => api(`/api/offers/${d.dec}/decline`, { method: 'POST' }), 'Declined. Their card hold is released.');
  else if (d.cancel) act(() => api(`/api/offers/${d.cancel}/cancel`, { method: 'POST' }), 'Offer withdrawn. Your card hold is released.');
  else if (d.relist) act(() => api(`/api/items/${d.relist}/relist`, { method: 'POST' }), 'Back up for trade.');
  else if (d.tab) setTab(d.tab);
  else if (d.edit) openEdit(+d.edit);
  else if (d.brand) { S.brand = S.brand.toLowerCase() === d.brand.toLowerCase() ? '' : d.brand; renderShop(); }
  else if (d.photo) { const it = S.items.get(+S.arg); $('#galMain').innerHTML = art(it, +d.photo); for (const b of document.querySelectorAll('[data-photo]')) b.classList.toggle('on', b === t); }
  else if (d.follow) { if (!S.me) { location.hash = 'account'; return; } act(() => api(`/api/users/${encodeURIComponent(d.follow)}/follow`, { method: d.on === '1' ? 'DELETE' : 'POST' })); }
  else if (d.ptab) { ptab = d.ptab; renderUser(); }
  else if (d.star) { const f = t.closest('form'); f.stars.value = d.star; for (const b of f.querySelectorAll('[data-star]')) b.classList.toggle('on', +b.dataset.star <= +d.star); }
  else if (d.msgitem) { if (!S.me) { e.preventDefault(); location.hash = 'account'; toast('Log in to send messages.'); return; } chatItem = +d.msgitem; }
  else if ('unitem' in d) { chatItem = null; renderChat(S.arg, true); }
  else if (d.demo) act(() => api('/api/demo/switch', { method: 'POST', body: { handle: d.demo } }), 'Now viewing as @' + d.demo);
  else if (d.open) location.hash = 'item-' + d.open;
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.dataset?.open) location.hash = 'item-' + e.target.dataset.open;
  if (e.key === 'Enter' && !e.shiftKey && e.target.id === 'msgIn') { e.preventDefault(); $('#composer').requestSubmit(); }
});
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
document.addEventListener('submit', async (e) => {
  const f = e.target;
  if (f.dataset.track) { e.preventDefault(); act(() => api(`/api/offers/${f.dataset.track}/tracking`, { method: 'POST', body: { tracking: f.tracking.value } }), 'Tracking saved.'); }
  else if (f.dataset.review) {
    e.preventDefault();
    if (!+f.stars.value) { toast('Tap the stars to rate first.'); return; }
    act(() => api(`/api/offers/${f.dataset.review}/review`, { method: 'POST', body: { stars: +f.stars.value, body: f.body.value } }), 'Thanks for the review!');
  } else if (f.id === 'composer') {
    e.preventDefault();
    const body = $('#msgIn').value.trim(); if (!body) return;
    try { await api('/api/threads/' + encodeURIComponent(S.arg), { method: 'POST', body: { body, item: chatItem || undefined } }); chatItem = null; $('#msgIn').value = ''; await renderMessages(); }
    catch (er) { toast(er.message); }
  }
});
let qTimer;
$('#q').addEventListener('input', () => { if (S.view !== 'shop') location.hash = 'shop'; clearTimeout(qTimer); qTimer = setTimeout(renderShop, 200); });
for (const id of ['#fSize', '#fCond', '#fVal', '#fSort']) $(id).addEventListener('change', renderShop);
$('#fFollow').addEventListener('click', () => { S.following = !S.following; renderShop(); });
$('#fClear').addEventListener('click', () => { S.brand = ''; S.following = false; for (const id of ['#fSize', '#fCond', '#fVal']) $(id).value = ''; renderShop(); });
$('#sellBtn').addEventListener('click', () => { location.hash = S.me ? 'closet' : 'account'; setTimeout(() => $('#listForm [name=title]')?.focus(), 80); });
$('#yr').textContent = new Date().getFullYear();

// ---------- forms ----------
$('#listForm').innerHTML = `<b style="font-size:20px">List an item</b>${listingFields()}<button class="btn acc" type="submit">List for trade</button>`;
bindListingForm($('#listForm'), async (fd) => {
  if (!S.me) { location.hash = 'account'; return; }
  const r = await api('/api/items', { method: 'POST', body: fd });
  $('#listForm').reset(); $('#listForm .previews').innerHTML = ''; $('#listForm .err').textContent = '';
  toast('Listed! It now shows in the shop.'); location.hash = 'item-' + r.id;
});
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
    f.reset(); toast(tab === 'signup' ? 'Welcome to swapsy! Add your details to start trading.' : 'Logged in.');
    await refreshCounts(); location.hash = tab === 'signup' ? 'account' : 'shop'; render();
  } catch (er) { $('#authErr').textContent = er.message; }
});
$('#profForm').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target;
  try { S.me = (await api('/api/me', { method: 'PUT', body: { address: f.address.value, bio: f.bio.value, location: f.location.value } })).user; $('#profErr').textContent = ''; toast('Profile saved.'); render(); }
  catch (er) { $('#profErr').textContent = er.message; }
});
$('#logoutBtn').addEventListener('click', async () => { await api('/api/logout', { method: 'POST' }).catch(() => {}); S.me = null; S.counts = { offers: 0, messages: 0 }; location.hash = 'shop'; render(); });

// ---------- start ----------
function banner() {
  const parts = [];
  if (S.demo) parts.push(`Demo site with sample people. Viewing as: ${S.demo.users.map((h) => `<button class="chip ${h === S.me?.handle ? 'on' : ''}" data-demo="${esc(h)}" style="min-height:30px;padding:0 10px">@${esc(h)}</button>`).join(' ')}`);
  else if (S.payments === 'demo') parts.push('Demo payment mode: offers are marked paid without charging a card.');
  $('#demoBanner').hidden = !parts.length; $('#demoText').innerHTML = parts.join(' ');
}
async function start() {
  try { const d = await api('/api/me'); S.me = d.user; S.counts = d.counts || S.counts; S.feeCents = d.feeCents; S.payments = d.payments; S.demo = d.demo || null; } catch (e) { /* offline: show the shop anyway */ }
  banner();
  const p = new URLSearchParams(location.search);
  if (p.get('paid')) {
    try { const r = await api(`/api/offers/${encodeURIComponent(p.get('paid'))}/confirm`, { method: 'POST' }); toast(r.status === 'pending' ? 'Payment held. Your offer has been sent!' : 'Payment is still processing. Check back in a minute.'); }
    catch (e) { toast(e.message); }
  } else if (p.get('unpaid')) toast('Payment cancelled, so the offer was not sent.');
  if (p.has('paid') || p.has('unpaid')) history.replaceState(null, '', '/' + location.hash);
  window.addEventListener('hashchange', route);
  route();
  setInterval(async () => { if (document.hidden || !S.me) return; await refreshCounts(); if (S.view === 'chat' && document.activeElement?.id !== 'msgIn') renderChat(S.arg, true).catch(() => {}); }, 15000);
}
window.SWAPSY_REFRESH = async () => { await refreshCounts(); banner(); render(); };
start();
})();
