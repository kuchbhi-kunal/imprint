// tappy.fyi/order/<restaurant>/<table>: what a customer sees after tapping the table's card or scanning its QR.
// tappy.fyi/order/<restaurant> (no table): the restaurant's page, with the menu to browse but no ordering.
// Both show the restaurant's page (blocks and design from the page editor) with the live menu in its spot.
// No sign-in (a hidden anonymous account is made when they first order). Locally: /tappy-order/table.html?r=..&t=..
//
// The table's open bill is a "session": every phone at the table joins it, so one group gets one bill.
// It ends when staff press "Paid, clear table", or after 3 hours with no activity (see firestore.rules).
import { db, ensureUser } from '/js/fb.js';
import { spin } from '/js/spin.js';
import { doc, collection, onSnapshot, runTransaction, serverTimestamp, updateDoc } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { $, esc, rupees, newId, computeBill, billHtml, menuHtml, pageBlocks, pageTheme, imageOkFor, orderThemeCss, restaurantId } from '/tappy-order/shared.js';
import { LOCAL } from '/js/config.js';
import { pageCss, pageBody, pageVars } from '/js/page-render.js';
import { initSliders } from '/js/slider.js';

const q = new URLSearchParams(location.search);
const parts = /^\/order\//.test(location.pathname) ? location.pathname.slice(7).split('/').filter(Boolean) : []; // tappy.fyi/order/<r>/<t> (locally: ?r=&t=)
const slug = (q.get('r') || parts[0] || '').toLowerCase(), code = (q.get('t') || parts[1] || '').toLowerCase();
const IDLE = 3 * 3600e3;
const browse = !code; // the restaurant's own page: no table, so nothing to order
const valid = /^[a-z0-9-]{3,30}$/.test(slug) && (browse || /^[a-z0-9]{5,12}$/.test(code));
// The link's address may be an old one (the address follows the restaurant's name): it's looked up to the restaurant's
// id, which never changes, and the address bar then shows the current address. Refs are made only for a well-formed link.
let rid = '', rRef = null, tRef = null;

let r = null, t = null, sess = null, sid = null, mine = [];
let unSess = null, unOrders = null, drawn = false;
let CART = '', cart = {}; // dish id -> qty, kept on this phone per restaurant and table
const saveCart = () => { try { localStorage.setItem(CART, JSON.stringify(cart)); } catch (_) {} };
const ms = (x) => (x && x.toMillis ? x.toMillis() : Date.now());

function gone() { $('loading').hidden = true; $('page').hidden = true; $('gone').hidden = false; $('bar').hidden = true; }
const dish = (id) => { for (const c of r.menu) for (const it of c.items) if (it.id === id) return it; return null; };
// The bill this table is on right now, if it's still open (closed or idle for 3 hours means a fresh start).
const liveSession = () => sess && sess.status === 'open' && Date.now() - ms(sess.lastAt) < IDLE ? sess : null;
const canOrder = () => !browse && r && r.open && !(liveSession() && liveSession().billAt);

if (!valid) gone();
else start().catch(() => { $('loading').textContent = 'Couldn’t load the menu. Check your connection and refresh.'; });
async function start() {
  rid = await restaurantId(slug);
  rRef = doc(db, 'restaurants', rid); tRef = browse ? null : doc(db, 'restaurants', rid, 'tables', code);
  CART = 'tappy-cart-' + rid + '-' + code;
  try { cart = JSON.parse(localStorage.getItem(CART) || '{}') || {}; } catch (_) {}
  onSnapshot(rRef, (s) => {
    if (!s.exists()) return gone();
    r = s.data();
    const now = r.slug || rid; // show the current address, so it's the one people copy and share
    if (now !== slug) history.replaceState(null, '', LOCAL ? '?r=' + encodeURIComponent(now) + (code ? '&t=' + encodeURIComponent(code) : '') : '/order/' + now + (code ? '/' + code : ''));
    draw();
  }, () => { $('loading').textContent = 'Couldn’t load the menu. Check your connection and refresh.'; });
  if (browse) t = { name: '' };
  else onSnapshot(tRef, (s) => {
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
  unSess = onSnapshot(doc(db, 'restaurants', rid, 'sessions', id), (s) => { sess = s.exists() ? s.data() : null; draw(); });
  unOrders = onSnapshot(collection(db, 'restaurants', rid, 'sessions', id, 'tableOrders'), (os) => {
    mine = os.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => ms(a.createdAt) - ms(b.createdAt));
    draw();
  });
}

/* ---------- drawing ---------- */
const STATUS = { new: 'Waiting for staff', accepted: 'Being prepared', served: 'Served', cancelled: 'Cancelled' };
// The page itself (blocks and design) is only rebuilt when the owner changes it, so videos and maps
// don't reload on every order update. The top area and the menu are redrawn on every change.
let pageKey = '';
function drawPage() {
  const blocks = pageBlocks(r), theme = pageTheme(r), key = JSON.stringify([blocks, theme, r.uid]);
  if (key === pageKey) return;
  pageKey = key;
  const v = pageVars(theme);
  $('theme').textContent = pageCss(theme) + orderThemeCss(theme);
  document.querySelector('meta[name="theme-color"]').content = v.t.bg;
  document.documentElement.toggleAttribute('data-dark', !v.light);
  $('page').innerHTML = pageBody({ slug: r.slug || rid, blocks, theme }, { imageOk: imageOkFor(r.uid), menu: '<div id="om-slot"></div>' });
  initSliders(document);
  $('page').querySelector('main').insertAdjacentHTML('afterbegin', '<div id="top"></div>');
}
function draw() {
  if (!r || !t) return;
  document.title = r.name + (browse ? '' : ' · Menu');
  const y = scrollY;
  drawPage();
  const live = liveSession();
  for (const id of Object.keys(cart)) { const d = dish(id); if (!d || d.available === false) delete cart[id]; } // dropped or sold out since
  const orderable = canOrder();
  const named = pageBlocks(r).some((b) => b.type === 'profile' && b.name);
  let h = named ? '' : `<div class="tp-head"><h1>${esc(r.name)}</h1></div>`; // their own profile block replaces the plain name
  if (!browse) h += `<span class="tbl-tag">${esc(t.name)}</span>`;
  if (!browse && !r.open) h += '<p class="notice">Ordering is paused right now. Please ask a member of staff.</p>';
  else if (live && live.billAt) h += '<p class="notice">You’ve asked for the bill. Need something else? Please ask a member of staff.</p>';
  if (live && mine.length) {
    h += '<section class="mine"><h2>Orders at this table</h2><div class="group">' + mine.map((o) => {
      const ls = o.lines || (o.items || []).map((i) => ({ name: dish(i.id)?.name || 'Item', qty: Math.max(0, Math.min(99, parseInt(i.qty, 10) || 0)), price: dish(i.id)?.price || 0 }));
      return `<div class="mo"><div class="mo-h"><span class="st ${o.status}">${STATUS[o.status] || ''}</span><span class="muted">${new Date(ms(o.createdAt)).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span></div>`
        + '<ul>' + ls.map((l) => `<li><span>${esc(l.qty)} × ${esc(l.name)}</span></li>`).join('') + '</ul></div>';
    }).join('') + '</div>';
    if (mine.some((o) => o.status === 'accepted' || o.status === 'served'))
      h += `<button class="${live.billAt ? 'primary' : 'ghost'} wide" type="button" id="bill-btn">${live.billAt ? 'View your bill' : 'Ask for bill'}</button>`;
    h += '</section>';
  }
  $('top').innerHTML = h;
  $('om-slot').innerHTML = (browse ? '<p class="browse-note">To order, tap the card or scan the code on your table.</p>' : '') + menuHtml(r, { cart, orderable, tab });
  centerChip(false);
  document.body.classList.toggle('ordering', orderable);
  if (drawn) scrollTo(0, y);
  $('loading').hidden = true; $('page').hidden = false; drawn = true;
  drawBar();
  saveCart();
  if ($('bill').classList.contains('open')) drawBill();
}
function drawBar() {
  const ids = Object.keys(cart).filter((id) => cart[id] > 0);
  const n = ids.reduce((s, id) => s + cart[id], 0), total = ids.reduce((s, id) => s + cart[id] * (dish(id)?.price || 0), 0);
  $('bar').hidden = !n || !canOrder();
  $('bar-go').innerHTML = `<span>${n} item${n > 1 ? 's' : ''}</span><b>Review order</b><span>${rupees(total)}</span>`;
}
// Section tabs: tapping a chip shows only that section. Kept across redraws (the cart redraws the menu).
let tab = 0;
// Scroll the chip row (only sideways) so the selected chip is in the middle.
function centerChip(smooth) {
  const row = $('chips'), on = row && row.querySelector('.on'); if (!on) return;
  row.scrollTo({ left: on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2, behavior: smooth ? 'smooth' : 'instant' });
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('#chips [data-tab]'); if (!b) return;
  tab = +b.dataset.tab;
  document.querySelectorAll('#chips [data-tab]').forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-selected', String(on)); });
  document.querySelectorAll('.om .sec').forEach((sec, i) => { sec.hidden = i !== tab; });
  centerChip(true);
  // If the chips are stuck at the top (scrolled into a long section), start the new section from its top.
  const om = document.querySelector('.om'), top = om && om.getBoundingClientRect().top;
  if (top < 0) window.scrollTo({ top: window.scrollY + top, behavior: 'instant' });
});

/* ---------- cart ---------- */
function bump(id, by) {
  const n = Math.max(0, Math.min(20, (cart[id] || 0) + by));
  if (n) cart[id] = n; else delete cart[id];
  saveCart();
}
$('page').addEventListener('click', (e) => {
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
$('page').addEventListener('click', (e) => { if (e.target.closest('#bill-btn')) openBill(); });
$('bill').addEventListener('click', (e) => { if (e.target === $('bill')) closeBill(); });
$('bill-close').addEventListener('click', closeBill);
$('bill-go').addEventListener('click', () => spin($('bill-go'), async () => {
  try { await ensureUser(); await updateDoc(doc(db, 'restaurants', rid, 'sessions', sid), { billAt: serverTimestamp() }); }
  catch (e) { console.error(e); toast('Couldn’t ask for the bill. Please ask a member of staff.'); }
}));
function openReview() {
  const ids = Object.keys(cart).filter((id) => cart[id] > 0 && dish(id));
  if (!ids.length) return closeReview();
  const total = ids.reduce((s, id) => s + cart[id] * dish(id).price, 0);
  $('rv-list').innerHTML = ids.map((id) => `<div class="rv" data-id="${esc(id)}"><div><b>${esc(dish(id).name)}</b><span class="muted">${rupees(dish(id).price * cart[id])}</span></div>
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
          const ss = await tx.get(doc(db, 'restaurants', rid, 'sessions', cur));
          const sd = ss.exists() ? ss.data() : null;
          if (sd && sd.status === 'open' && Date.now() - ms(sd.lastAt) < IDLE - 60e3) {
            if (sd.billAt) throw new Error('You’ve asked for the bill, so ordering is paused. Please ask a member of staff.');
            use = cur;
          }
        }
        if (use) tx.update(doc(db, 'restaurants', rid, 'sessions', use), { lastAt: serverTimestamp() });
        else {
          use = newId() + newId();
          tx.set(doc(db, 'restaurants', rid, 'sessions', use), { table: code, tableName: ts.data().name, status: 'open', openedAt: serverTimestamp(), lastAt: serverTimestamp(), billAt: null });
          tx.update(tRef, { session: use });
        }
        tx.set(doc(db, 'restaurants', rid, 'sessions', use, 'tableOrders', newId()), { table: code, items, note: $('rv-note').value.trim().slice(0, 200), status: 'new', by: u.uid, createdAt: serverTimestamp() });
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
