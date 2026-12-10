// imprint admin: orders (with original print files), customers and analytics.
// Access: the signed-in user must have a document in Firestore "admins" (rules enforce this server-side too).
import { SHOP_OPEN, ready, onUser, isMember, signIn, signOut, db, api } from '/js/fb.js';
import { spin } from '/js/spin.js';
import { GA_ID } from '/js/config.js';
import { money } from '/js/pricing.js';
import {
  collection, doc, getDoc, getDocs, onSnapshot, orderBy, query, limit, updateDoc, arrayUnion, serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { renderOrder, pdfBlob, pngBlob, PX } from '/admin/print.js';
import { STATUS, FILE_LABEL, fmtSize, fmtDate, fmtPhone, toDate, itemImages, originalUrl } from '/js/orders-ui.js';

const C = window.ImprintCard;
const $ = (id) => document.getElementById(id);
const esc = C.esc;
let orders = []; // newest first
let stats = {}; // { 'YYYY-MM-DD': { visits, cart_adds, checkouts, purchases, revenue } }
let range = 30, filter = 'todo', tab = 'overview', openId = null, unsub = null;

/* ---------- access ---------- */
function screen(name) {
  ['loading', 'signin', 'noaccess'].forEach((s) => ($(s).hidden = s !== name));
  ['overview', 'orders', 'customers'].forEach((t) => ($('tab-' + t).hidden = name !== 'app' || t !== tab));
  $('tabs').hidden = name !== 'app';
}
const siMsg = (t) => { $('si-msg').textContent = t || ''; $('si-msg').hidden = !t; };
$('si-form').addEventListener('submit', async (e) => {
  e.preventDefault(); siMsg('');
  await spin(e.target.querySelector('[type=submit]'), async () => {
    try { await signIn(e.target.elements.login.value, e.target.elements.password.value); }
    catch (err) { siMsg(err.code === 'auth/too-many-requests' ? err.message : 'Wrong credentials.'); } // never hint at what kind of login is used
  });
});
$('signout').addEventListener('click', () => spin($('signout'), async () => { if (unsub) unsub(); await signOut(); location.reload(); }));

onUser(async (u) => {
  if (!SHOP_OPEN) { screen('noaccess'); $('noaccess').querySelector('p').textContent = 'Firebase isn’t set up yet (landing/js/config.js).'; return; }
  $('who').textContent = isMember(u) ? (u.displayName || u.email) : '';
  $('signout').hidden = !isMember(u);
  if (!isMember(u)) { screen('signin'); return; }
  const admin = await getDoc(doc(db, 'admins', u.uid)).then((s) => s.exists()).catch(() => false);
  if (!admin) { screen('noaccess'); return; }
  screen('app');
  start();
});

/* ---------- data ---------- */
async function start() {
  if (unsub) return;
  // Live: new orders and status changes appear without a refresh.
  unsub = onSnapshot(query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(2000)), (snap) => {
    orders = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    paintAll();
    if (openId) openOrder(openId, true);
  }, (err) => console.error(err));
  const s = await getDocs(collection(db, 'stats'));
  s.forEach((d) => (stats[d.id] = d.data()));
  paintAll();
  const m = /#order=([A-Z0-9-]+)/.exec(location.hash);
  if (m) openOrder(m[1]);
}
const paid = (o) => !['pending_payment', 'cancelled', 'expired'].includes(o.status);
const cardsIn = (o) => o.items.reduce((n, i) => n + i.qty, 0);
const dayKey = (d) => new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10); // India date
function days(n) { // the last n days as keys, oldest first (n = 0 → since first order/stat)
  const today = new Date();
  let count = n;
  if (!n) {
    const first = [...orders.map((o) => toDate(o.createdAt)).filter(Boolean).map(dayKey), ...Object.keys(stats)].sort()[0];
    count = first ? Math.max(1, Math.round((Date.parse(dayKey(today)) - Date.parse(first)) / 864e5) + 1) : 30;
  }
  return Array.from({ length: count }, (_, i) => dayKey(new Date(today.getTime() - (count - 1 - i) * 864e5)));
}
function paintAll() {
  const todo = orders.filter((o) => o.status === 'paid' || o.status === 'printing').length;
  $('todo-count').textContent = todo || '';
  paintOverview(); paintOrders(); paintCustomers();
}

/* ---------- overview ---------- */
$('range').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  range = Number(b.dataset.days);
  $('range').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b));
  paintOverview();
});

function tally(list, fn) {
  const m = new Map();
  list.forEach((x) => [].concat(fn(x)).forEach((k) => k != null && m.set(k, (m.get(k) || 0) + 1)));
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}
function hbars(el, rows, fmt) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  el.innerHTML = rows.length ? rows.map(([k, v, sub]) => `<div class="hbar"><span>${esc(k)}</span><span class="val">${fmt ? fmt(v) : v}${sub ? ' · ' + sub : ''}</span>
    <div class="track"><i style="width:${Math.max(2, (v / max) * 100)}%"></i></div></div>`).join('') : '<p class="note">Nothing yet.</p>';
}

function paintOverview() {
  const keys = days(range), from = keys[0];
  const inRange = orders.filter((o) => paid(o) && (o.day || dayKey(toDate(o.createdAt) || new Date())) >= from);
  const revenue = inRange.reduce((n, o) => n + o.amounts.total, 0);
  const cards = inRange.reduce((n, o) => n + cardsIn(o), 0);
  const sum = (k) => keys.reduce((n, d) => n + ((stats[d] && stats[d][k]) || 0), 0);
  const visits = sum('visits'), adds = sum('cart_adds'), checkouts = sum('checkouts');
  const customers = new Set(inRange.map((o) => o.contact.phone)).size;
  const tile = (k, v, s) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s || '&nbsp;'}</div></div>`;
  $('tiles').innerHTML = [
    tile('Revenue', money(revenue), 'incl. shipping'),
    tile('Paid orders', inRange.length, customers + ' customer' + (customers === 1 ? '' : 's')),
    tile('Cards sold', cards, ''),
    tile('Avg order', inRange.length ? money(Math.round(revenue / inRange.length)) : '—', ''),
    tile('Visits', visits.toLocaleString('en-IN'), 'browser sessions'),
    tile('Conversion', visits ? ((inRange.length / visits) * 100).toFixed(1) + '%' : '—', 'visits → paid'),
  ].join('');

  const todo = [['paid', 'to print'], ['printing', 'printing'], ['shipped', 'in transit']]
    .map(([s, label]) => [s, label, orders.filter((o) => o.status === s).length]).filter((x) => x[2]);
  $('todo').innerHTML = todo.map(([s, label, n]) => `<a href="#" data-goto="${s}"><span class="pill ${s}"></span><b>${n}</b> ${label}</a>`).join('');

  const byDay = Object.fromEntries(keys.map((k) => [k, { rev: 0, n: 0 }]));
  inRange.forEach((o) => { const k = o.day || dayKey(toDate(o.createdAt)); if (byDay[k]) { byDay[k].rev += o.amounts.total; byDay[k].n += 1; } });
  barChart($('chart-rev'), keys.map((k) => [k, byDay[k].rev]), money);
  barChart($('chart-orders'), keys.map((k) => [k, byDay[k].n]), (v) => v + (v === 1 ? ' order' : ' orders'));
  $('rev-note').textContent = money(revenue) + ' in this period';
  $('ord-note').textContent = inRange.length + ' paid order' + (inRange.length === 1 ? '' : 's');

  const pct = (v) => (visits ? ` (${((v / visits) * 100).toFixed(1)}%)` : '');
  hbars($('funnel'), [['Visits', visits], ['Added to cart', adds, pct(adds).trim()], ['Started checkout', checkouts, pct(checkouts).trim()], ['Paid', inRange.length, pct(inRange.length).trim()]]);
  const items = inRange.flatMap((o) => o.items);
  hbars($('mix'), tally(items, (i) => (i.design.mode === 'custom' ? 'Custom design' : 'Template')));
  hbars($('states'), tally(inRange, (o) => o.address.state).slice(0, 6));
  const tpl = items.filter((i) => i.design.mode === 'template');
  hbars($('tpls'), tally(tpl, (i) => (C.TEMPLATES.find((t) => t.id === i.design.template) || {}).name));
  hbars($('fonts'), tally(tpl, (i) => C.FONTS[i.design.font]));
  hbars($('backs'), tally(items, (i) => (i.design.mode === 'custom' ? (i.files.back ? 'Custom artwork' : 'Blank') : C.BACKS[i.design.back])));
  $('ga-note').innerHTML = GA_ID ? 'Traffic sources, devices and pages: <a class="link" href="https://analytics.google.com/" target="_blank" rel="noopener">Google Analytics</a>.' : 'Visits are counted here without cookies. Add a Google Analytics id in landing/js/config.js for traffic sources and devices.';
}
$('todo').addEventListener('click', (e) => {
  const a = e.target.closest('[data-goto]'); if (!a) return;
  e.preventDefault(); setTab('orders'); setFilter(a.dataset.goto === 'shipped' ? 'shipped' : 'todo');
});

// One series, one hue: thin rounded bars on a quiet grid, a tooltip per bar.
function barChart(el, rows, fmt) {
  const W = el.clientWidth || 500, H = el.clientHeight || 200, padL = 44, padB = 22, padT = 6;
  const max = Math.max(...rows.map((r) => r[1]));
  if (!max) { el.innerHTML = '<div class="empty">No paid orders in this period</div>'; return; }
  const nice = (() => { const p = Math.pow(10, Math.floor(Math.log10(max))); return [1, 2, 2.5, 5, 10].map((m) => m * p).find((v) => v >= max); })();
  const top = fmt === money ? nice : Math.max(2, Math.ceil(max / 2) * 2); // counts get whole-number ticks
  const ticks = [0, top / 2, top];
  const iw = W - padL, ih = H - padB - padT, step = iw / rows.length, bw = Math.max(2, Math.min(28, step - 2));
  const y = (v) => padT + ih - (v / top) * ih;
  const short = (v) => (fmt === money ? (v >= 1000 ? '₹' + (v / 1000).toFixed(v % 1000 ? 1 : 0) + 'k' : '₹' + v) : String(v));
  const every = Math.ceil(rows.length / 7);
  const label = (k) => new Date(k + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Bar chart">
    <g class="grid">${ticks.map((t) => `<line x1="${padL}" x2="${W}" y1="${y(t)}" y2="${y(t)}"/>`).join('')}</g>
    <g class="axis">${ticks.map((t) => `<text x="${padL - 8}" y="${y(t) + 4}" text-anchor="end">${short(t)}</text>`).join('')}
      ${rows.map((r, i) => (i % every === 0 ? `<text x="${padL + i * step + step / 2}" y="${H - 4}" text-anchor="middle">${label(r[0])}</text>` : '')).join('')}</g>
    ${rows.map((r, i) => {
      const x = padL + i * step + (step - bw) / 2, h = Math.max(0, (r[1] / top) * ih), rad = Math.min(4, bw / 2, h);
      const yb = padT + ih - h; // top edge of this bar
      const path = h ? `M${x},${padT + ih}V${yb + rad}Q${x},${yb} ${x + rad},${yb}H${x + bw - rad}Q${x + bw},${yb} ${x + bw},${yb + rad}V${padT + ih}Z` : '';
      return `<g class="col" data-i="${i}"><rect class="hit" x="${padL + i * step}" y="${padT}" width="${step}" height="${ih}"/>${path ? `<path class="bar" d="${path}"/>` : ''}</g>`;
    }).join('')}
  </svg>`;
  const tip = $('tip');
  el.querySelectorAll('.col').forEach((g) => {
    const r = rows[Number(g.dataset.i)];
    g.addEventListener('mousemove', (e) => {
      tip.innerHTML = `<b>${fmt(r[1])}</b><br>${new Date(r[0] + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}`;
      tip.hidden = false; tip.style.left = e.clientX + 12 + 'px'; tip.style.top = e.clientY - 40 + 'px';
    });
    g.addEventListener('mouseleave', () => (tip.hidden = true));
  });
}
addEventListener('resize', () => { if (tab === 'overview') paintOverview(); });

/* ---------- orders ---------- */
function setTab(t) {
  tab = t;
  $('tabs').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tab === t));
  ['overview', 'orders', 'customers'].forEach((x) => ($('tab-' + x).hidden = x !== t));
  if (t === 'overview') paintOverview();
}
$('tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setTab(b.dataset.tab); });
function setFilter(f) {
  filter = f;
  $('filter').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.f === f));
  paintOrders();
}
$('filter').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setFilter(b.dataset.f); });
$('search').addEventListener('input', paintOrders);
// Phone numbers are stored as 10 digits: "+91 93260 07088" or "09326007088" should still match.
function searchText(v) {
  const q = String(v || '').trim().toLowerCase();
  const digits = q.replace(/[\s()+-]/g, '');
  return /^\d{10,13}$/.test(digits) ? digits.slice(-10) : q;
}

function paintOrders() {
  const q = searchText($('search').value);
  const list = orders.filter((o) => {
    const okF = filter === 'all' ? !['pending_payment', 'expired'].includes(o.status) : filter === 'todo' ? ['paid', 'printing'].includes(o.status)
      : filter === 'pending_payment' ? ['pending_payment', 'expired'].includes(o.status) : o.status === filter;
    if (!okF) return false;
    if (!q) return true;
    return [o.id, o.contact.name, o.contact.phone, o.contact.email, o.address.city, o.address.pincode].join(' ').toLowerCase().includes(q);
  });
  // To do: oldest first, so the queue reads top-down.
  if (filter === 'todo') list.reverse();
  $('orders-table').querySelector('tbody').innerHTML = list.map((o) => `<tr data-id="${esc(o.id)}">
      <td class="mono">${esc(o.id)}</td><td>${fmtDate(o.paidAt || o.createdAt, true)}</td><td>${esc(o.contact.name)}</td><td>${esc(o.address.city)}</td>
      <td class="r">${cardsIn(o)}</td><td class="r">${money(o.amounts.total)}</td><td><span class="pill ${o.status}">${STATUS[o.status]}</span>${o.filesMissing ? ' <span class="pill cancelled">files missing</span>' : ''}${o.payment?.late ? ' <span class="pill cancelled">paid late: refund</span>' : ''}</td></tr>`).join('');
  $('orders-empty').hidden = list.length > 0;
}
$('orders-table').addEventListener('click', (e) => { const tr = e.target.closest('tr[data-id]'); if (tr) openOrder(tr.dataset.id); });

/* ---------- order detail ---------- */
function closeOrder() {
  openId = null; $('drawer').hidden = true; $('drawer-bg').classList.remove('open');
  if (location.hash) history.replaceState(null, '', location.pathname);
}
$('d-close').addEventListener('click', closeOrder);
$('drawer-bg').addEventListener('click', closeOrder);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && openId) closeOrder(); });

let flash = null; // last save result, kept briefly so a redraw doesn't hide it
function showFlash() {
  const m = $('st-msg');
  if (!m || !flash || flash.id !== openId || Date.now() > flash.until) return;
  m.className = flash.cls; m.textContent = flash.text; m.hidden = false;
}
// Which emails the customer has been sent (the server records each one after Resend accepts it).
// Exact copies of every email are in the Resend dashboard → Emails.
function emailsPanel(o) {
  if (['pending_payment', 'expired'].includes(o.status)) return '';
  const e = o.emails || {};
  const due = { confirmed: true, shipped: ['shipped', 'delivered'].includes(o.status), delivered: o.status === 'delivered' };
  const rows = [['confirmed', 'Order confirmed'], ['shipped', 'Shipped'], ['tracking', 'Tracking update'], ['delivered', 'Delivered'], ['link', 'Order link (Find your order)']]
    .filter(([k]) => e[k] || due[k])
    .map(([k, label]) => `<dt>${label}</dt><dd>${e[k] ? `<span class="ok">✓</span> ${fmtDate(e[k], true)}` : '<span class="err">Not sent</span>'}</dd>`);
  return `<div class="panel d-sec"><h3>Emails to customer</h3>
    <dl class="kv">${rows.join('')}</dl>
    <p class="note" style="margin-top:10px">Sent to ${esc(o.contact?.email || '—')}. See the exact emails in Resend → Emails.</p></div>`;
}

async function openOrder(id, refresh) {
  const o = orders.find((x) => x.id === id);
  if (!o) return;
  if (refresh && document.activeElement && $('d-body').contains(document.activeElement)) return; // don't wipe a half-filled form
  openId = id;
  history.replaceState(null, '', '#order=' + id);
  $('drawer').hidden = false; $('drawer-bg').classList.add('open');
  $('d-id').textContent = id;
  $('d-date').textContent = (o.paidAt ? 'Paid ' + fmtDate(o.paidAt, true) : 'Created ' + fmtDate(o.createdAt, true)) + (o.guest ? ' · guest checkout' : '');
  const a = o.address, c = o.contact;
  const addrText = [c.name, a.line1, a.line2, `${a.city}, ${a.state} ${a.pincode}`, fmtPhone(c.phone)].filter(Boolean).join('\n');
  const wa = 'https://wa.me/' + c.phone.replace(/\D/g, '');
  $('d-body').innerHTML = `
    ${o.filesMissing ? `<div class="warn-box">Some files didn’t finish uploading: ${esc(o.filesMissing.join(', '))}. Contact the customer for them.</div>` : ''}
    ${o.payment?.late ? `<div class="warn-box">Payment received after this order was ${esc(o.status)} (Cashfree payment ${esc(o.payment.late.paymentId || '—')}, ${fmtDate(o.payment.late.at, true)}). Refund it in Cashfree${o.status === 'cancelled' ? ', or set the status back to Order placed to fulfil it' : ''}.</div>` : ''}
    ${o.status === 'pending_payment' ? '<div class="warn-box">Not paid yet. If the customer doesn’t pay, it expires by itself after a day; nothing to do.</div>' : ''}
    ${o.status === 'expired' ? '<div class="warn-box">Expired: never paid, files deleted. Nothing to do.</div>' : ''}
    <div class="panel d-sec">
      <h3>Status</h3>
      <form id="st-form" class="stack">
        ${['pending_payment', 'expired'].includes(o.status)
          ? `<input type="hidden" name="status" value="${o.status}"><p class="note">Status: <b style="color:var(--text)">${STATUS[o.status]}</b>. It changes by itself when payment arrives.</p>`
          : `<select class="input" name="status">${Object.entries(STATUS).filter(([k]) => !['pending_payment', 'expired'].includes(k)).map(([k, v]) => `<option value="${k}" ${k === o.status ? 'selected' : ''}>${v}</option>`).join('')}</select>`}
        <div class="grid2">
          <input class="input" name="carrier" placeholder="Courier (e.g. Delhivery)" value="${esc(o.tracking?.carrier || '')}" maxlength="40" />
          <input class="input" name="number" placeholder="Tracking number" value="${esc(o.tracking?.number || '')}" maxlength="60" />
        </div>
        <input class="input" name="url" placeholder="Tracking link (optional, https://…)" value="${esc(o.tracking?.url || '')}" maxlength="300" />
        <textarea class="input" name="note" placeholder="Private note (only admins see this)" maxlength="1000">${esc(o.adminNote || '')}</textarea>
        <p class="note" id="st-msg" hidden></p>
        <button class="primary" type="submit" style="height:46px">Save</button>
      </form>
    </div>
    <div class="panel d-sec"><h3>Designs</h3><div id="d-items"></div></div>
    <div class="panel d-sec"><h3>Print file</h3>
      <p class="note">Finished cards as the customer ordered them: ${PX.w} × ${PX.h} px (2× print size, 600 dpi), 85.6 × 54 mm, square corners. One page per side.</p>
      <div id="pf"></div></div>
    <div class="panel d-sec">
      <h3>Customer</h3>
      <dl class="kv"><dt>Name</dt><dd>${esc(c.name)}</dd><dt>Phone</dt><dd><a class="link" href="tel:${esc(c.phone)}">${esc(fmtPhone(c.phone))}</a></dd>
      ${c.email ? `<dt>Email</dt><dd><a class="link" href="mailto:${esc(c.email)}?subject=${encodeURIComponent('Your imprint order ' + id)}">${esc(c.email)}</a></dd>` : ''}
      <dt>Address</dt><dd>${esc(addrText).replace(/\n/g, '<br>')}</dd></dl>
      <div class="actions"><button class="ghost sm" type="button" id="copy-addr">Copy address</button><a class="ghost sm" href="${wa}" target="_blank" rel="noopener">WhatsApp</a></div>
    </div>
    <div class="panel d-sec">
      <h3>Payment</h3>
      <dl class="kv"><dt>Cards</dt><dd>${o.amounts.cards} × ${money(o.amounts.each)} = ${money(o.amounts.subtotal)}</dd>
      <dt>Shipping</dt><dd>${o.amounts.shipping ? money(o.amounts.shipping) : 'Free'}</dd>
      ${o.amounts.promo ? `<dt>Promo</dt><dd>${esc(o.amounts.promo)} · −${money(o.amounts.subtotal + o.amounts.shipping - o.amounts.total)}</dd>` : ''}<dt>Total</dt><dd><b>${money(o.amounts.total)}</b></dd>
      <dt>${o.payment.provider === 'razorpay' ? 'Razorpay' : 'Cashfree'}</dt><dd class="note">${esc(o.payment.paymentId || o.payment.razorpayPaymentId || '—')}${o.payment.method ? ' · ' + esc(o.payment.method) : ''}${o.payment.mock ? ' · test' : o.payment.mode === 'sandbox' ? ' · sandbox' : ''}</dd></dl>
    </div>
    ${emailsPanel(o)}
    <div class="panel d-sec"><h3>History</h3><ul class="timeline">${(o.statusHistory || []).slice().reverse().map((h) => `<li><b>${STATUS[h.status] || h.status}</b> · ${fmtDate(h.at, true)}</li>`).join('')}</ul></div>`;

  showFlash();
  $('copy-addr').onclick = async (e) => { await navigator.clipboard.writeText(addrText); e.target.textContent = 'Copied'; };
  $('st-form').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const say = (cls, text) => { flash = { id, cls, text, until: Date.now() + 4000 }; showFlash(); }; // survives the live redraws that follow a save
    const url = f.url.value.trim();
    if (url && !/^https:\/\//.test(url)) { say('err', 'Tracking link must start with https://'); return; }
    if (f.status.value === 'shipped' && !f.number.value.trim()) { say('err', 'Add the tracking number before marking it Shipped.'); return; }
    const patch = {
      tracking: { carrier: f.carrier.value.trim(), number: f.number.value.trim(), url },
      adminNote: f.note.value.trim(), updatedAt: serverTimestamp(),
    };
    if (f.status.value !== o.status) { patch.status = f.status.value; patch.statusHistory = arrayUnion({ status: f.status.value, at: new Date().toISOString() }); }
    const saveBtn = e.target.querySelector('[type=submit]');
    await spin(saveBtn, async () => { try {
      document.activeElement.blur(); await updateDoc(doc(db, 'orders', id), patch);
      // Shipped / Delivered: the server emails the customer (once per status).
      const r = ['shipped', 'delivered'].includes(f.status.value) ? await api('notify-status', { orderId: id }).catch(() => null) : null;
      say('ok note', r && r.sent ? (r.kind === 'tracking' ? 'Saved. New tracking emailed to the customer.' : 'Saved. Customer emailed.') : 'Saved.');
    }
    catch (err) { console.error(err); say('err', 'Couldn’t save: ' + err.message); } });
  };

  showPrint(o);
  const box = $('d-items');
  for (const it of o.items) {
    const d = C.describe(it.design);
    const row = document.createElement('div'); row.className = 'd-item';
    const t = it.design;
    const text = t.mode === 'template' ? [t.name, t.line2, t.line3].filter(Boolean).map((s) => `“${esc(s)}”`).join('<br>') : '';
    row.innerHTML = `<div class="slot"></div><div>
      <h3 style="margin:0">${esc(d.title)} × ${it.qty}</h3>
      ${text ? `<p class="note" style="color:var(--text);margin-top:6px">${text}</p>` : ''}
      ${d.lines.map((l) => `<p class="note">${esc(l)}</p>`).join('')}${t.mode === 'template' ? `<p class="note">Ink ${esc(t.ink)}</p>` : ''}
      <div class="files">${Object.entries(it.files).map(([k, f]) => `<div class="file"><span title="${esc(f.name)}">${FILE_LABEL[k]} · ${esc(f.info || '')} · ${fmtSize(f.size)}</span><a class="ghost sm" data-path="${esc(k)}" target="_blank" rel="noopener">Download</a></div>`).join('')}
      ${t.mode === 'custom' && !it.files.back ? '<p class="note">Back: blank</p>' : ''}</div></div>`;
    box.appendChild(row);
    itemImages(it).then((imgs) => row.querySelector('.slot').appendChild(C.flipCard(it.design, imgs)));
    row.querySelectorAll('[data-path]').forEach(async (aEl) => {
      const u = await originalUrl(it.files[aEl.dataset.path]);
      if (u) aEl.href = u; else { aEl.textContent = 'Missing'; aEl.removeAttribute('target'); }
    });
  }
}

/* ---------- print file (drawn once per order, kept while the page is open) ---------- */
const prints = new Map(); // order id → Promise<{ pdf, sides: [{ label, png }] }>
function makePrint(o) {
  if (!prints.has(o.id)) {
    const p = (async () => {
      const sides = await renderOrder(o, (done, total) => { const el = $('pf-status'); if (el && openId === o.id) el.textContent = `Drawing side ${done} of ${total}…`; });
      const pdf = URL.createObjectURL(await pdfBlob(sides, o.id + ' print file'));
      const multi = o.items.length > 1;
      const out = [];
      for (const s of sides) out.push({ label: (multi ? `Design ${s.item + 1} · ` : '') + s.side + ' · ×' + s.qty, file: `${o.id}${multi ? ' design ' + (s.item + 1) : ''} ${s.side}.png`, png: URL.createObjectURL(await pngBlob(s.canvas)) });
      return { pdf, sides: out };
    })();
    p.catch(() => prints.delete(o.id));
    prints.set(o.id, p);
  }
  return prints.get(o.id);
}
async function showPrint(o) {
  const box = $('pf'); if (!box) return;
  box.innerHTML = '<p class="note" id="pf-status">Drawing the print file…</p>';
  try {
    const r = await makePrint(o);
    if (openId !== o.id || !document.body.contains(box)) return;
    box.innerHTML = `<div class="pf-grid">${r.sides.map((s) => `<figure><img src="${s.png}" alt=""><figcaption><span>${esc(s.label)}</span><a class="link note" href="${s.png}" download="${esc(s.file)}">PNG</a></figcaption></figure>`).join('')}</div>
      <a class="primary pf-dl" href="${r.pdf}" download="${esc(o.id)} print.pdf">Download PDF</a>`;
  } catch (err) {
    console.error(err);
    if (document.body.contains(box)) box.innerHTML = `<p class="err">Couldn’t draw the print file: ${esc(err.message)}</p><button class="ghost sm" type="button" id="pf-retry">Try again</button>`;
    const b = $('pf-retry'); if (b) b.onclick = () => showPrint(o);
  }
}

/* ---------- customers ---------- */
$('csearch').addEventListener('input', paintCustomers);
function paintCustomers() {
  const m = new Map();
  orders.filter(paid).forEach((o) => {
    const k = o.contact.phone;
    const c = m.get(k) || { name: o.contact.name, phone: k, city: o.address.city, orders: 0, cards: 0, spent: 0, last: null, names: new Set() };
    c.names.add(o.contact.name); c.orders += 1; c.cards += cardsIn(o); c.spent += o.amounts.total;
    const d = toDate(o.createdAt); if (!c.last || d > c.last) { c.last = d; c.name = o.contact.name; c.city = o.address.city; }
    m.set(k, c);
  });
  const q = searchText($('csearch').value);
  const list = [...m.values()].filter((c) => !q || [...c.names, c.phone, c.city].join(' ').toLowerCase().includes(q)).sort((a, b) => b.spent - a.spent);
  $('cust-table').querySelector('tbody').innerHTML = list.map((c) => `<tr data-phone="${esc(c.phone)}" data-name="${esc(c.name)}" title="Show this customer’s orders"><td>${esc(c.name)}${c.names.size > 1 ? `<span class="cust-names">also ordered as ${esc([...c.names].filter((n) => n !== c.name).join(', '))}</span>` : ''}</td><td>${esc(fmtPhone(c.phone))}</td><td>${esc(c.city)}</td>
    <td class="r">${c.orders}${c.orders > 1 ? ' ↺' : ''}</td><td class="r">${c.cards}</td><td class="r">${money(c.spent)}</td><td>${fmtDate(c.last)}</td></tr>`).join('');
  $('cust-empty').hidden = list.length > 0;
}
$('cust-table').addEventListener('click', (e) => {
  const tr = e.target.closest('tr[data-phone]'); if (!tr) return;
  // Customers are grouped by phone number, so this shows every order placed with that number.
  setTab('orders'); setFilter('all'); $('search').value = tr.dataset.phone;
  $('cust-chip-text').innerHTML = `Orders from <b>${esc(tr.dataset.name)}</b> · ${esc(fmtPhone(tr.dataset.phone))}`;
  $('cust-chip').hidden = false; paintOrders();
});
$('cust-chip-x').addEventListener('click', () => { $('search').value = ''; $('cust-chip').hidden = true; paintOrders(); });
$('search').addEventListener('input', () => { $('cust-chip').hidden = true; });

ready.then((u) => { if (!u) screen('signin'); });
