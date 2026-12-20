// Cart + checkout: list the designs, take contact and address, then
// create the order on the server → upload the original files → pay with Cashfree → confirm on the server.
import * as cart from '/js/cart.js';
import { quote, money, promoText } from '/js/pricing.js';
import { track } from '/js/track.js';
import { PAYMENTS_ON } from '/js/config.js';
import { SHOP_OPEN, ready, onUser, isMember, ensureUser, api, cleanPhone, validPhone, db, storage } from '/js/fb.js';
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { ref, uploadBytesResumable } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-storage.js';

const PROMO_KEY = 'imprint-promo';
let promo = null; // { code, kind, value, freeShipping } once a promo code is applied

const C = window.ImprintCard;
const $ = (id) => document.getElementById(id);
const form = $('checkout');
let items = [];
let urls = []; // object URLs for previews, released on each repaint

/* ---------- list ---------- */
async function paint() {
  items = await cart.list();
  urls.forEach(URL.revokeObjectURL); urls = [];
  const cards = items.reduce((n, i) => n + i.qty, 0);
  $('empty').hidden = items.length > 0;
  $('checkout').hidden = items.length === 0;
  $('cart-sub').textContent = items.length ? `${cards} card${cards > 1 ? 's' : ''} · ${items.length} design${items.length > 1 ? 's' : ''}` : '';
  const box = $('items'); box.innerHTML = '';
  for (const it of items) {
    const imgs = {};
    for (const [k, b] of Object.entries(it.previews || {})) { const u = URL.createObjectURL(b); urls.push(u); imgs[k] = u; }
    const el = document.createElement('article');
    el.className = 'item';
    el.innerHTML = `
      <div><div class="card-slot"></div><button type="button" class="flip-hint"><svg viewBox="0 0 512 512" fill="currentColor" aria-hidden="true"><path d="M320 146s24.36-12-64-12a160 160 0 10160 160" fill="none" stroke="currentColor" stroke-linecap="round" stroke-miterlimit="10" stroke-width="32"/><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32" d="M256 58l80 80-80 80"/></svg>Flip card</button></div>
      <div class="item-info">
        <div class="item-foot">
          <div class="stepper">${it.qty > 1 ? '<button type="button" data-q="-1" aria-label="Fewer">−</button>' : '<button type="button" data-remove aria-label="Remove from cart" class="trash"><svg viewBox="0 0 512 512" fill="currentColor" width="16" height="16" aria-hidden="true"><path d="M112 112l20 320c.95 18.49 14.4 32 32 32h184c17.67 0 30.87-13.51 32-32l20-320" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/><path stroke="currentColor" stroke-linecap="round" stroke-miterlimit="10" stroke-width="32" d="M80 112h352"/><path d="M192 112V72h0a23.93 23.93 0 0124-24h80a23.93 23.93 0 0124 24h0v40M256 176v224M184 176l8 224M328 176l-8 224" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/></svg></button>'}<output>${it.qty}</output><button type="button" data-q="1" aria-label="More">+</button></div>
          <span class="price">${money(quote(it.qty).subtotal)}</span>
        </div>
        <button type="button" class="link note" data-remove>Remove</button>
      </div>`;
    const mini = C.flipCard(it.design, imgs);
    el.querySelector('.card-slot').appendChild(mini);
    el.querySelector('.flip-hint').addEventListener('click', () => mini.classList.toggle('flipped'));
    el.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => cart.setQty(it.id, it.qty + Number(b.dataset.q))));
    el.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', () => cart.remove(it.id)));
    box.appendChild(el);
  }
  const q = quote(cards, promo), base = quote(cards, null);
  // Shipping shows its normal price and the promo row shows everything the code saves (including shipping it
  // made free), so the rows add up. If the code saves nothing here (shipping was already free), it says so.
  const saved = base.total - q.total;
  $('sum-promo-row').hidden = !promo;
  if (promo) {
    $('sum-promo-label').textContent = 'Promo · ' + promo.code;
    $('sum-promo').textContent = saved > 0 || promo.freeShipping ? promoText(saved, base.shipping - q.shipping) : 'Applied';
  }
  $('sum-cards').textContent = cards === 1 ? '1 card' : cards + ' cards';
  $('sum-sub').textContent = money(q.subtotal);
  $('sum-ship').textContent = base.shipping ? money(base.shipping) : 'Free';
  $('sum-eta').textContent = 'by ' + window.ImprintDelivery.text();
  $('sum-total').textContent = money(q.total);
  $('pay').textContent = 'Pay ' + money(q.total);
}
cart.onChange(paint);

/* ---------- promo code ---------- */
// The server checks the code (check-promo) and checks it again when the order is created.
function promoMsg(text, ok) {
  const m = $('promo-msg');
  m.className = ok ? 'note ok' : 'err';
  m.innerHTML = text; m.hidden = !text;
  const rm = m.querySelector('[data-remove-promo]');
  if (rm) rm.onclick = () => { promo = null; sessionStorage.removeItem(PROMO_KEY); promoMsg(''); $('promo-open').hidden = false; paint(); };
}
function setPromo(p, label) {
  promo = p;
  sessionStorage.setItem(PROMO_KEY, JSON.stringify({ promo: p, label }));
  $('promo-form').hidden = true; $('promo-open').hidden = true;
  promoMsg(`<b>${p.code}</b> applied: ${label}. <button class="link note" type="button" data-remove-promo>Remove</button>`, true);
  paint();
}
let warmed = false;
const warm = () => { if (!warmed) { warmed = true; fetch('/.netlify/functions/check-promo', { method: 'POST', body: '{"warm":true}' }).catch(() => {}); } };
function showPromoForm() { $('promo-open').hidden = true; $('promo-form').hidden = false; $('promo-code').focus(); warm(); }

// Codes the admin has chosen to show (Settings → Promo codes → Show in cart). Fetched once, soon after the page loads.
// If there are none, "Have a promo code?" opens the box to type one, as before.
let promoList = null;
const loadPromoList = () => (promoList ||= fetch('/.netlify/functions/promo-list').then((r) => (r.ok ? r.json() : { promos: [] })).then((d) => d.promos || []).catch(() => []));
(window.requestIdleCallback || ((f) => setTimeout(f, 800)))(() => loadPromoList());
const escHtml = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

$('promo-open').addEventListener('click', async () => {
  const b = $('promo-open');
  if (b.dataset.busy) return;
  b.dataset.busy = '1';
  const list = await Promise.race([loadPromoList(), new Promise((ok) => setTimeout(() => ok([]), 2500))]); // don't keep them waiting
  delete b.dataset.busy;
  if (!list.length) return showPromoForm();
  warm();
  $('promos-list').innerHTML = list.map((p) => `<button class="promo-item" type="button" data-code="${escHtml(p.code)}">
      <span><span class="pc">${escHtml(p.code)}</span><span class="pl">${escHtml(p.label)}</span>${p.description ? `<span class="pd">${escHtml(p.description)}</span>` : ''}</span>
      <span class="pa">Apply</span></button>`).join('');
  $('promos-msg').hidden = true;
  $('promos').classList.add('open');
});
const closePromos = () => $('promos').classList.remove('open');
$('promos-close').addEventListener('click', closePromos);
$('promos').addEventListener('click', (e) => { if (e.target === $('promos')) closePromos(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('promos').classList.contains('open')) closePromos(); });
$('promos-other').addEventListener('click', () => { closePromos(); showPromoForm(); });
$('promos-list').addEventListener('click', async (e) => {
  const item = e.target.closest('[data-code]'); if (!item || item.disabled) return;
  const pa = item.querySelector('.pa');
  item.disabled = true; pa.classList.add('loading'); $('promos-msg').hidden = true;
  try { await ready; const r = await api('check-promo', { code: item.dataset.code }); setPromo(r.promo, r.label); closePromos(); }
  catch (err) { $('promos-msg').textContent = err.message; $('promos-msg').hidden = false; }
  finally { item.disabled = false; pa.classList.remove('loading'); }
});
// Not a <form>: it sits inside the checkout form, so Enter here applies the code instead of paying.
async function applyPromo() {
  const code = $('promo-code').value.trim();
  if (!code) return;
  const b = $('promo-apply');
  if (b.disabled) return;
  b.disabled = true; b.classList.add('loading'); b.setAttribute('aria-busy', 'true'); promoMsg('');
  try { await ready; const r = await api('check-promo', { code }); setPromo(r.promo, r.label); $('promo-code').value = ''; }
  catch (err) { promoMsg(err.message, false); }
  finally { b.disabled = false; b.classList.remove('loading'); b.removeAttribute('aria-busy'); }
}
$('promo-apply').addEventListener('click', applyPromo);
$('promo-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); applyPromo(); } });
try { const saved = JSON.parse(sessionStorage.getItem(PROMO_KEY) || 'null'); if (saved?.promo) setPromo(saved.promo, saved.label); } catch (_) {}

/* ---------- who's checking out ---------- */
const SAVED = 'imprint-checkout';
function fill(data) {
  if (!data) return;
  const a = data.address || {};
  const set = (n, v) => { if (v && !form.elements[n].value) form.elements[n].value = v; };
  set('name', data.name); set('phone', cleanPhone(data.phone)); set('email', data.email);
  set('line1', a.line1); set('line2', a.line2); set('city', a.city); set('pincode', a.pincode); set('state', a.state);
}
try { fill(JSON.parse(localStorage.getItem(SAVED) || 'null')); } catch (_) {}

onUser(async (u) => {
  const who = $('who');
  if (isMember(u)) {
    who.innerHTML = `<span>Signed in as <b>${C.esc(u.displayName || u.email)}</b></span><a class="link note" href="/account/">Account</a>`;
    if (!form.elements.name.value && u.displayName) form.elements.name.value = u.displayName;
    if (!form.elements.email.value && u.email) form.elements.email.value = u.email;
    if (SHOP_OPEN) getDoc(doc(db, 'users', u.uid)).then((s) => s.exists() && fill(s.data())).catch(() => {});
  } else {
    who.innerHTML = `<span class="muted">Checking out as a guest</span><a class="link note" href="/account/?next=/cart/">Sign in</a>`;
  }
});

/* ---------- checkout ---------- */
// Each field's problem, shown right under it.
const CHECKS = {
  name: (v) => v.length > 1 || 'Enter your full name',
  phone: (v) => validPhone(v) || 'Enter a 10-digit mobile number',
  email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || 'Enter a valid email address, like name@example.com',
  line1: (v) => v.length > 3 || 'Enter your house or flat number and street',
  pincode: (v) => /^[1-9]\d{5}$/.test(v) || 'Enter a 6-digit pincode',
  city: (v) => v.length > 1 || 'Enter your city',
  state: (v) => !!v || 'Choose your state',
};
function fieldError(n, text) {
  const el = form.elements[n], e = $('e-' + n);
  el.classList.toggle('bad', !!text);
  el.setAttribute('aria-invalid', text ? 'true' : 'false');
  if (e) { e.textContent = text || ''; e.hidden = !text; }
}
function checkField(n) {
  const r = CHECKS[n](String(form.elements[n].value || '').trim());
  fieldError(n, r === true ? '' : r);
  return r === true;
}
function readForm() {
  const f = Object.fromEntries(new FormData(form).entries());
  const bad = Object.keys(CHECKS).filter((n) => !checkField(n));
  if (bad.length) { form.elements[bad[0]].focus(); return null; }
  return {
    contact: { name: f.name.trim(), phone: cleanPhone(f.phone), email: f.email.trim() },
    address: { line1: f.line1.trim(), line2: f.line2.trim(), city: f.city.trim(), state: f.state, pincode: f.pincode.trim() },
  };
}
// Errors clear as soon as the field is fixed; a field is checked when you leave it, once you've typed in it.
const FIX_MSG = 'Please check the details marked in red.';
// Once nothing is marked red any more, the note under Pay goes too.
const clearFixMsg = () => { if (!form.querySelector('.bad') && $('pay-msg').textContent === FIX_MSG) { $('pay-msg').textContent = ''; $('pay-msg').hidden = true; } };
form.addEventListener('input', (e) => { const n = e.target.name; if (CHECKS[n] && e.target.classList.contains('bad')) { checkField(n); clearFixMsg(); } });
form.addEventListener('focusout', (e) => { const n = e.target.name; if (CHECKS[n] && String(e.target.value || '').trim()) checkField(n); });

/* ---------- pincode → city and state ---------- */
// India Post's public lookup. Fills city/state only when they're empty or were filled by us,
// so it never overwrites what the customer typed. Any failure is silent: they can type it.
const STATES = [...form.elements.state.options].map((o) => o.value).filter(Boolean);
const pinCache = new Map();
let pinSeq = 0;
async function lookupPin(pin) {
  if (pinCache.has(pin)) return pinCache.get(pin);
  const r = await fetch('https://api.postalpincode.in/pincode/' + pin, { signal: AbortSignal.timeout(6000) });
  const j = await r.json();
  const po = (j && j[0] && j[0].Status === 'Success' && j[0].PostOffice) || [];
  const res = po.length ? { city: po[0].District, state: po[0].State } : null;
  pinCache.set(pin, res);
  return res;
}
form.elements.pincode.addEventListener('input', async (e) => {
  const pin = e.target.value.replace(/\D/g, '');
  if (pin !== e.target.value) e.target.value = pin;
  if (!/^[1-9]\d{5}$/.test(pin)) return;
  const seq = ++pinSeq;
  let res = null;
  try { res = await lookupPin(pin); } catch (_) { return; }
  if (seq !== pinSeq || !res) return;
  const city = form.elements.city, st = form.elements.state;
  if (!city.value.trim() || city.dataset.auto === '1') { city.value = res.city; city.dataset.auto = '1'; fieldError('city', ''); }
  const match = STATES.find((x) => x.toLowerCase() === String(res.state || '').toLowerCase());
  if (match && (!st.value || st.dataset.auto === '1')) { st.value = match; st.dataset.auto = '1'; fieldError('state', ''); }
  clearFixMsg();
});
form.elements.city.addEventListener('input', (e) => { delete e.target.dataset.auto; });
form.elements.state.addEventListener('change', (e) => { if (e.isTrusted) delete e.target.dataset.auto; if (e.target.classList.contains('bad')) { checkField('state'); clearFixMsg(); } });

const msg = (t) => { $('pay-msg').textContent = t || ''; $('pay-msg').hidden = !t; };
const RING = 175.93; // circumference of the progress ring (r = 28)
const busy = {
  pct(p) { $('busy-arc').style.strokeDashoffset = String(RING * (1 - Math.max(0, Math.min(100, p || 0)) / 100)); },
  show(title, text, pct) {
    $('busy-ring').classList.remove('done');
    $('busy-title').textContent = title; $('busy-text').textContent = text; this.pct(pct); $('busy').classList.add('open');
  },
  hide() { this.stop(); $('busy').classList.remove('open'); $('busy-ring').classList.remove('done'); $('mock').hidden = true; },
  // Slowly move the ring from `from` towards `to` while we wait, so it never looks stuck.
  creep(title, text, from, to) {
    this.stop(); let p = from;
    this.show(title, text, p);
    this.timer = setInterval(() => { p += (to - p) * 0.08; this.pct(p); }, 250);
  },
  stop() { clearInterval(this.timer); this.timer = null; },
  // A step finished: close the ring, draw the tick, then carry on.
  done(title, text, ms = 1100) {
    this.stop(); this.show(title, text, 100);
    $('busy-ring').classList.add('done');
    return new Promise((ok) => setTimeout(ok, ms));
  },
  // Start an empty ring for the next step, without animating backwards.
  reset() {
    const arc = $('busy-arc'); arc.style.transition = 'none';
    $('busy-ring').classList.remove('done'); this.pct(0);
    void arc.getBoundingClientRect(); arc.style.transition = '';
  },
};

// Uploads every file. The ring keeps moving even when the connection stalls:
// it creeps a little ahead of the real progress (never past 85%) and never goes backwards.
// After 12 s it says the connection is slow; after 45 s with no bytes moving it gives up
// with a clear message (pressing Pay again reuses the same order).
const SLOW_AFTER = 12000, STALL_AFTER = 45000;
function uploadError(err) {
  const code = err?.code || '';
  if (code === 'storage/unauthorized') return new Error('The upload was refused. Refresh the page and press Pay again.');
  if (code === 'storage/quota-exceeded') return new Error('We couldn’t take your files right now. Please try again in a few minutes.');
  return new Error('Upload didn’t finish. Your connection looks slow or offline. Check it and press Pay again.');
}
function uploadAll(plan, list) {
  const blobs = plan.map((p) => {
    const it = list[Number(p.itemId.slice(1)) - 1];
    return p.kind === 'original' ? it.files[p.key].blob : it.previews[p.key];
  });
  const total = blobs.reduce((n, b) => n + b.size, 0) || 1;
  const done = new Array(plan.length).fill(0);
  const tasks = [];
  const started = Date.now();
  let last = Date.now(), real = 0, shown = 10, slow = false, stalled = false;
  const text = () => (slow ? 'Slow connection, still uploading. Please keep this page open.' : 'Original files, full quality');
  busy.stop();
  busy.show('Uploading your designs', text(), shown);
  const tick = setInterval(() => {
    const floor = 10 + real * 75;
    const cap = Math.min(85, floor + 15);
    shown = Math.max(floor, shown + (cap - shown) * 0.04);
    busy.pct(shown);
    if (!slow && Date.now() - started > SLOW_AFTER) { slow = true; $('busy-text').textContent = text(); }
    if (Date.now() - last > STALL_AFTER) { stalled = true; tasks.forEach((t) => t.cancel()); }
  }, 200);
  return Promise.all(plan.map((p, i) => new Promise((ok, no) => {
    const meta = { contentType: p.contentType };
    if (p.kind === 'original') { // downloads from the dashboard get a clear name, e.g. IMP-7KQ2-9XHD_i1_front_logo.pdf
      const nice = (p.path.split('/')[1] + '_' + p.itemId + '_' + p.key + '_' + list[Number(p.itemId.slice(1)) - 1].files[p.key].name).replace(/[^\w.-]+/g, '_').slice(0, 150);
      meta.contentDisposition = 'attachment; filename="' + nice + '"';
    }
    const task = uploadBytesResumable(ref(storage, p.path), blobs[i], meta);
    tasks.push(task);
    task.on('state_changed', (s) => {
      if (s.bytesTransferred > done[i]) last = Date.now();
      done[i] = s.bytesTransferred;
      real = done.reduce((a, b) => a + b, 0) / total;
    }, (err) => no(stalled ? uploadError({}) : uploadError(err)), ok);
  }))).catch((err) => { tasks.forEach((t) => { try { t.cancel(); } catch (_) {} }); throw err; })
    .finally(() => clearInterval(tick));
}

function loadCashfree() {
  if (window.Cashfree) return Promise.resolve();
  return new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
    s.onload = ok; s.onerror = () => no(new Error('Couldn’t load the payment window. Check your connection and try again.'));
    document.head.appendChild(s);
  });
}

// Opens the payment window. Resolves when it closes (paid or not); the server then asks Cashfree what happened.
function pay(order) {
  const p = order.payment;
  if (p.mock) {
    return new Promise((ok) => {
      busy.show('Test payment', `${money(order.amounts.total)} for order ${order.orderId}`, 90);
      $('mock').hidden = false;
      $('mock-pay').onclick = () => ok({ mockPaid: true });
      $('mock-cancel').onclick = () => ok({ cancelled: true });
    });
  }
  return loadCashfree().then(async () => {
    busy.hide();
    const cashfree = window.Cashfree({ mode: p.mode === 'production' ? 'production' : 'sandbox' });
    // UPI by QR code: the customer pays on their phone and Cashfree's window may not notice.
    // So while it's open, check with the server every few seconds and continue as soon as the payment lands.
    let open = true;
    const paidWhileOpen = new Promise((ok) => {
      const tick = async () => {
        if (!open) return;
        const v = await api('verify-payment', { orderId: order.orderId }).catch(() => null);
        if (v && v.status === 'paid') { open = false; ok({ paid: true }); return; }
        setTimeout(tick, 3000);
      };
      setTimeout(tick, 4000);
    });
    const closed = cashfree.checkout({ paymentSessionId: p.sessionId, redirectTarget: '_modal' })
      .then((r) => ({ message: r && r.error && r.error.message }));
    const res = await Promise.race([paidWhileOpen, closed]);
    open = false;
    return res;
  });
}

/* ---------- one order per cart, even if the first payment is still settling ---------- */
// The order we last opened a payment for, so pressing Pay again continues it instead of charging twice.
const PENDING = 'imprint-pending';
const getPending = () => { try { return JSON.parse(localStorage.getItem(PENDING) || 'null'); } catch { return null; } };
const setPending = (p) => (p ? localStorage.setItem(PENDING, JSON.stringify(p)) : localStorage.removeItem(PENDING));
const signature = (who, list) => JSON.stringify({
  who, promo: promo ? promo.code : null,
  items: list.map((it) => [it.id, it.qty, it.design, Object.entries(it.files).map(([k, f]) => [k, f.name, f.size, f.type])]),
});
const verify = (orderId, extra) => api('verify-payment', { orderId, ...(extra || {}) });

async function finish(orderId, itemIds) {
  await busy.done('Payment confirmed', 'Taking you to your order…');
  await cart.removeMany(itemIds || []);
  sessionStorage.removeItem(PROMO_KEY);
  setPending(null);
  location.href = '/order/?id=' + encodeURIComponent(orderId) + '&new=1';
}

// A UPI payment waiting for approval on the customer's phone: keep checking for a few minutes.
let watching = null;
function watch(p) {
  clearInterval(watching);
  const until = Date.now() + 5 * 60e3;
  watching = setInterval(async () => {
    if (Date.now() > until) { clearInterval(watching); return; }
    const v = await verify(p.orderId).catch(() => null);
    if (v && v.status === 'paid') { clearInterval(watching); busy.creep('Confirming payment', 'One moment…', 60, 95); await finish(p.orderId, p.itemIds); }
  }, 5000);
}

// Coming back to the cart after paying in another tab, or after the page closed mid-payment.
async function checkPending() {
  const p = getPending(); if (!p) return;
  const u = await ready;
  if (!u || u.uid !== p.uid) return;
  const v = await verify(p.orderId).catch(() => null);
  if (!v) return;
  if (v.status === 'paid') {
    await cart.removeMany(p.itemIds || []); setPending(null); sessionStorage.removeItem(PROMO_KEY);
    msg(`Your order ${p.orderId} has been paid. `, true);
    const a = document.createElement('a'); a.className = 'link'; a.href = '/order/?id=' + encodeURIComponent(p.orderId); a.textContent = 'View order';
    $('pay-msg').appendChild(a);
  } else if (v.status !== 'unpaid') setPending(null); // expired / cancelled: start fresh next time
  else if (v.attempting) { msg('Your last payment is still being confirmed by your bank. Please don’t pay again; this page updates by itself.'); watch(p); }
}

form.addEventListener('submit', async (e) => {
  e.preventDefault(); msg('');
  if (!items.length) return;
  const who = readForm();
  if (!who) { msg(FIX_MSG); return; }
  localStorage.setItem(SAVED, JSON.stringify({ name: who.contact.name, phone: who.contact.phone, email: who.contact.email, address: who.address }));
  if (!SHOP_OPEN || !PAYMENTS_ON) { msg('Ordering opens soon. Your cart is saved on this device.'); return; }

  const list = items.slice(); // the exact designs being paid for
  const btn = $('pay'); btn.disabled = true;
  clearInterval(watching);
  track('checkout', { value: quote(list.reduce((n, i) => n + i.qty, 0), promo).total, currency: 'INR' });
  try {
    busy.creep('Uploading your designs', 'Original files, full quality', 3, 10);
    const user = await ensureUser();
    const sig = signature(who, list);

    // Already opened a payment for this cart? Continue that order (same payment) rather than starting a second one.
    let order = null;
    const prev = getPending();
    if (prev && prev.uid === user.uid) {
      const v = await verify(prev.orderId).catch(() => null);
      if (v && v.status === 'paid') { await finish(prev.orderId, prev.itemIds); return; }
      if (v && v.attempting) { busy.hide(); msg('Your last payment is still being confirmed by your bank. Please don’t pay again; this page updates by itself.'); watch(prev); return; }
      if (v && v.status === 'unpaid' && prev.sig === sig && Date.now() - prev.at < 50 * 60e3) order = prev.order;
      else setPending(null);
    }

    if (!order) order = await api('create-order', {
      ...who,
      promoCode: promo ? promo.code : undefined,
      items: list.map((it) => ({
        qty: it.qty, design: it.design,
        files: Object.fromEntries(Object.entries(it.files).map(([k, f]) => [k, {
          name: f.name, type: f.type, size: f.size, info: f.info, previewType: it.previews[k] ? it.previews[k].type : null,
        }])),
      })),
    });
    if (!getPending() || getPending().orderId !== order.orderId) {
      await uploadAll(order.uploads, list);
      setPending({ orderId: order.orderId, uid: user.uid, sig, at: Date.now(), itemIds: list.map((i) => i.id),
        order: { orderId: order.orderId, amounts: order.amounts, payment: order.payment } });
    }
    await busy.done('Designs uploaded', 'Opening secure payment…', 800);
    busy.reset(); busy.creep('Opening payment', 'One moment…', 0, 30);
    const res = await pay(order);
    $('mock').hidden = true;
    if (res.cancelled) { busy.hide(); msg('Payment cancelled. Your cart is still here.'); return; }
    busy.reset(); busy.creep('Confirming payment', 'One moment…', 10, 95);
    const v = res.paid ? { status: 'paid' } : await verify(order.orderId, { mockPaid: !!res.mockPaid });
    if (v.status === 'paid') { await finish(order.orderId, list.map((i) => i.id)); return; }
    busy.hide();
    if (v.late) { setPending(null); msg('This order had already expired, but your payment came through. We’ve been told and will sort it out; please don’t pay again.'); return; }
    if (v.attempting) { msg('Your payment is still being confirmed by your bank. Please don’t pay again; this page updates by itself.'); watch(getPending()); return; }
    msg('Payment wasn’t completed. Your cart is still here; pressing Pay again continues the same order.');
  } catch (err) {
    console.error(err);
    busy.hide();
    msg(err.message || 'Something went wrong. Please try again.');
  } finally { btn.disabled = false; }
});

ready.then(paint);
paint();
checkPending();
