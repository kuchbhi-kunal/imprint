// tappy.fyi/order/<restaurant>/<table>: what a customer sees after tapping the table's card or scanning its QR.
// No sign-in (a hidden anonymous account is made when they first order). Locally: /tappy-order/table.html?r=..&t=..
//
// The table's open bill is a "session": every phone at the table joins it, so one group gets one bill.
// It ends when staff press "Paid, clear table", or after 3 hours with no activity (see firestore.rules).
import { db, ensureUser } from '/js/fb.js';
import { spin } from '/js/spin.js';
import { doc, collection, onSnapshot, runTransaction, serverTimestamp, updateDoc } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { $, esc, rupees, foodMark, newId, computeBill, billHtml } from '/tappy-order/shared.js';

const q = new URLSearchParams(location.search);
const parts = location.pathname.replace(/^\/order\/?/, '').split('/').filter(Boolean); // tappy.fyi/order/<r>/<t>
const slug = (q.get('r') || parts[0] || '').toLowerCase(), code = (q.get('t') || parts[1] || '').toLowerCase();
const IDLE = 3 * 3600e3;
const rRef = doc(db, 'restaurants', slug), tRef = doc(db, 'restaurants', slug, 'tables', code);

let r = null, t = null, sess = null, sid = null, mine = [];
let unSess = null, unOrders = null, drawn = false;
const CART = 'tappy-cart-' + slug + '-' + code;
let cart = {}; // dish id -> qty
try { cart = JSON.parse(localStorage.getItem(CART) || '{}') || {}; } catch (_) {}
const saveCart = () => { try { localStorage.setItem(CART, JSON.stringify(cart)); } catch (_) {} };
const ms = (x) => (x && x.toMillis ? x.toMillis() : Date.now());

function gone() { $('loading').hidden = true; $('menu').hidden = true; $('gone').hidden = false; $('bar').hidden = true; }
const dish = (id) => { for (const c of r.menu) for (const it of c.items) if (it.id === id) return it; return null; };
// The bill this table is on right now, if it's still open (closed or idle for 3 hours means a fresh start).
const liveSession = () => sess && sess.status === 'open' && Date.now() - ms(sess.lastAt) < IDLE ? sess : null;
const canOrder = () => r && r.open && !(liveSession() && liveSession().billAt);

if (!/^[a-z0-9-]{3,30}$/.test(slug) || !/^[a-z0-9]{5,12}$/.test(code)) gone();
else {
  onSnapshot(rRef, (s) => { if (!s.exists()) return gone(); r = s.data(); draw(); }, () => { $('loading').textContent = 'Couldn’t load the menu. Check your connection and refresh.'; });
  onSnapshot(tRef, (s) => {
    if (!s.exists()) return gone();
    t = s.data();
    if (t.session !== sid) follow(t.session);
    draw();
  });
}
// Follows the table's current bill and its orders.
function follow(id) {
  sid = id; sess = null; mine = [];
  unSess?.(); unOrders?.(); unSess = unOrders = null;
  if (!id) return;
  unSess = onSnapshot(doc(db, 'restaurants', slug, 'sessions', id), (s) => { sess = s.exists() ? s.data() : null; draw(); });
  unOrders = onSnapshot(collection(db, 'restaurants', slug, 'sessions', id, 'tableOrders'), (os) => {
    mine = os.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => ms(a.createdAt) - ms(b.createdAt));
    draw();
  });
}

/* ---------- drawing ---------- */
const STATUS = { new: 'Waiting for staff', accepted: 'Being prepared', served: 'Served', cancelled: 'Cancelled' };
function draw() {
  if (!r || !t) return;
  document.title = r.name + ' · Menu';
  const live = liveSession();
  const secs = r.menu.filter((c) => c.items.length);
  for (const id of Object.keys(cart)) { const d = dish(id); if (!d || d.available === false) delete cart[id]; } // dropped or sold out since
  const orderable = canOrder();
  let h = `<div class="head"><h1>${esc(r.name)}</h1><p class="muted">${esc(t.name)}</p></div>`;
  if (!r.open) h += '<p class="banner">Ordering is paused right now. Please ask a member of staff.</p>';
  else if (live && live.billAt) h += '<p class="banner">You’ve asked for the bill. Need something else? Please ask a member of staff.</p>';
  if (live && mine.length) {
    h += '<section class="mine"><h2>Orders at this table</h2><div class="group">' + mine.map((o) => {
      const ls = o.lines || (o.items || []).map((i) => ({ name: dish(i.id)?.name || 'Item', qty: i.qty, price: dish(i.id)?.price || 0 }));
      return `<div class="mo"><div class="mo-h"><span class="st ${o.status}">${STATUS[o.status] || ''}</span><span class="muted">${new Date(ms(o.createdAt)).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span></div>`
        + '<ul>' + ls.map((l) => `<li><span>${l.qty} × ${esc(l.name)}</span></li>`).join('') + '</ul></div>';
    }).join('') + '</div>';
    if (mine.some((o) => o.status === 'accepted' || o.status === 'served'))
      h += `<button class="${live.billAt ? 'primary' : 'ghost'} wide" type="button" id="bill-btn">${live.billAt ? 'View your bill' : 'Ask for bill'}</button>`;
    h += '</section>';
  }
  if (secs.length > 1) h += '<nav class="chips" id="chips">' + secs.map((c, i) => `<a href="#s-${i}"${i ? '' : ' class="on"'}>${esc(c.name)}</a>`).join('') + '</nav>';
  h += secs.length ? secs.map((c, i) => `<section class="sec" id="s-${i}"><h2>${esc(c.name)}</h2><div class="group">`
    + c.items.map((it) => {
      const n = cart[it.id] || 0, off = it.available === false;
      const ctl = !orderable || off ? '' : n
        ? `<div class="qty" data-id="${it.id}"><button type="button" data-a="dec" aria-label="One less">−</button><output>${n}</output><button type="button" data-a="inc" aria-label="One more">+</button></div>`
        : `<button class="add" type="button" data-id="${it.id}" data-a="inc">Add</button>`;
      return `<div class="dish${off ? ' off' : ''}">${foodMark(it.type) || '<i class="fm" style="visibility:hidden"></i>'}<div class="info"><b>${esc(it.name)}</b>`
        + (it.desc ? '<small>' + esc(it.desc) + '</small>' : '')
        + `<span class="pr">${rupees(it.price)}${off ? ' <span class="sold">· Sold out</span>' : ''}</span></div>${ctl}</div>`;
    }).join('') + '</div></section>').join('') : '<p class="muted" style="text-align:center">The menu isn’t ready yet. Please ask a member of staff.</p>';
  const y = scrollY;
  $('menu').innerHTML = h;
  if (drawn) scrollTo(0, y);
  $('loading').hidden = true; $('menu').hidden = false; drawn = true;
  drawBar(); watchChips();
  saveCart();
  if ($('bill').classList.contains('open')) drawBill();
}
function drawBar() {
  const ids = Object.keys(cart).filter((id) => cart[id] > 0);
  const n = ids.reduce((s, id) => s + cart[id], 0), total = ids.reduce((s, id) => s + cart[id] * (dish(id)?.price || 0), 0);
  $('bar').hidden = !n || !canOrder();
  $('bar-go').innerHTML = `<span>${n} item${n > 1 ? 's' : ''}</span><b>Review order</b><span>${rupees(total)}</span>`;
}
let io;
function watchChips() {
  io?.disconnect();
  const chips = $('chips'); if (!chips) return;
  io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    chips.querySelectorAll('a').forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id));
    chips.querySelector('a.on')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }), { rootMargin: '-40% 0px -55% 0px' });
  document.querySelectorAll('.sec').forEach((s) => io.observe(s));
}

/* ---------- cart ---------- */
function bump(id, by) {
  const n = Math.max(0, Math.min(20, (cart[id] || 0) + by));
  if (n) cart[id] = n; else delete cart[id];
  saveCart();
}
$('menu').addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const id = b.dataset.id || b.closest('[data-id]')?.dataset.id;
  bump(id, b.dataset.a === 'inc' ? 1 : -1); draw();
});
$('bar-go').addEventListener('click', openReview);

/* ---------- the bill ---------- */
// Shows the bill (items, subtotal, the restaurant's charges, total). Asking for it tells staff and pauses ordering.
function drawBill() {
  const live = liveSession(); if (!live) return closeBill();
  const b = computeBill(mine, r.charges);
  const when = new Date().toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  $('bill-body').innerHTML = `<div class="bill-h"><h3>${esc(r.name)}</h3><p class="muted">${esc(t.name)} · ${when}${r.gstin ? '<br>GSTIN ' + esc(r.gstin) : ''}</p></div>`
    + billHtml(b)
    + (b.waiting ? `<p class="note" style="margin-top:10px">${b.waiting} order${b.waiting > 1 ? 's are' : ' is'} still waiting for staff and ${b.waiting > 1 ? 'aren’t' : 'isn’t'} on the bill yet.</p>` : '')
    + (b.lines.some((l) => l.optional) ? '<p class="note" style="margin-top:6px">Charges marked optional can be removed. Just ask.</p>' : '');
  $('bill-go').hidden = !!live.billAt;
  $('bill-ask-note').textContent = live.billAt ? '' : 'Staff are told straight away. Ordering pauses for this table.';
  $('bill-ask-note').hidden = !!live.billAt;
  $('bill-done').hidden = !live.billAt;
}
function openBill() { drawBill(); $('bill').classList.add('open'); }
const closeBill = () => $('bill').classList.remove('open');
$('menu').addEventListener('click', (e) => { if (e.target.closest('#bill-btn')) openBill(); });
$('bill').addEventListener('click', (e) => { if (e.target === $('bill')) closeBill(); });
$('bill-close').addEventListener('click', closeBill);
$('bill-go').addEventListener('click', () => spin($('bill-go'), async () => {
  try { await ensureUser(); await updateDoc(doc(db, 'restaurants', slug, 'sessions', sid), { billAt: serverTimestamp() }); }
  catch (e) { console.error(e); toast('Couldn’t ask for the bill. Please ask a member of staff.'); }
}));
function openReview() {
  const ids = Object.keys(cart).filter((id) => cart[id] > 0 && dish(id));
  if (!ids.length) return closeReview();
  const total = ids.reduce((s, id) => s + cart[id] * dish(id).price, 0);
  $('rv-list').innerHTML = ids.map((id) => `<div class="rv" data-id="${id}"><div><b>${esc(dish(id).name)}</b><span class="muted">${rupees(dish(id).price * cart[id])}</span></div>
      <div class="qty"><button type="button" data-a="dec" aria-label="One less">−</button><output>${cart[id]}</output><button type="button" data-a="inc" aria-label="One more">+</button></div></div>`).join('')
    + `<div class="rv-total"><span>Total</span><span>${rupees(total)}</span></div>`;
  $('rv-msg').hidden = true;
  $('review').classList.add('open');
}
const closeReview = () => $('review').classList.remove('open');
$('review').addEventListener('click', (e) => {
  if (e.target === $('review')) return closeReview();
  const b = e.target.closest('[data-a]'); if (!b) return;
  bump(b.closest('[data-id]').dataset.id, b.dataset.a === 'inc' ? 1 : -1); draw(); openReview();
});
$('rv-close').addEventListener('click', closeReview);
addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeReview(); closeBill(); } });

/* ---------- placing the order ---------- */
// One transaction: join the table's open bill, or start one if there's none (or the last one is closed or idle),
// then add the order. The rules check the same things, so two phones ordering at once can't open two bills.
$('rv-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = (t) => { $('rv-msg').textContent = t; $('rv-msg').hidden = false; };
  const items = Object.keys(cart).filter((id) => cart[id] > 0 && dish(id)).map((id) => ({ id, qty: cart[id] }));
  if (!items.length) return closeReview();
  await spin($('rv-go'), async () => {
    try {
      const u = await ensureUser();
      await runTransaction(db, async (tx) => {
        const ts = await tx.get(tRef);
        if (!ts.exists()) throw new Error('This table link no longer works. Please ask a member of staff.');
        const cur = ts.data().session;
        let use = null;
        if (cur) {
          const ss = await tx.get(doc(db, 'restaurants', slug, 'sessions', cur));
          const sd = ss.exists() ? ss.data() : null;
          if (sd && sd.status === 'open' && Date.now() - ms(sd.lastAt) < IDLE - 60e3) {
            if (sd.billAt) throw new Error('You’ve asked for the bill, so ordering is paused. Please ask a member of staff.');
            use = cur;
          }
        }
        if (use) tx.update(doc(db, 'restaurants', slug, 'sessions', use), { lastAt: serverTimestamp() });
        else {
          use = newId() + newId();
          tx.set(doc(db, 'restaurants', slug, 'sessions', use), { table: code, tableName: ts.data().name, status: 'open', openedAt: serverTimestamp(), lastAt: serverTimestamp(), billAt: null });
          tx.update(tRef, { session: use });
        }
        tx.set(doc(db, 'restaurants', slug, 'sessions', use, 'tableOrders', newId()), { table: code, items, note: $('rv-note').value.trim().slice(0, 200), status: 'new', by: u.uid, createdAt: serverTimestamp() });
      });
      cart = {}; saveCart(); $('rv-note').value = '';
      closeReview(); draw(); toast('Order sent. Staff will confirm it shortly.');
      scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      console.error(err);
      msg(err.code === 'permission-denied' ? (r.open ? 'Couldn’t place the order. Please try again, or ask a member of staff.' : 'Ordering is paused right now. Please ask a member of staff.') : (err.message || 'Couldn’t place the order. Please try again.'));
    }
  });
});
let toastT;
function toast(text) { const el = $('toast'); el.textContent = text; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 3200); }
