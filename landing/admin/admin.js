// imprint admin: orders (with original print files), customers, analytics and settings (promo codes, members).
// Access: admins have a document in Firestore "admins". Members (added in Settings) have one in "members" and only
// see orders the admin has shared with them. The Firestore and Storage rules enforce the same thing server-side.
import { SHOP_OPEN, ready, onUser, isMember, signIn, signOut, db, api, auth } from '/js/fb.js';
import { spin } from '/js/spin.js';
import { ask, tell } from '/js/ask.js';
import { GA_ID } from '/js/config.js';
import { money, promoSummary } from '/js/pricing.js';
import {
  collection, doc, getDoc, getDocs, addDoc, onSnapshot, orderBy, query, limit, where, updateDoc, setDoc, deleteDoc, writeBatch, arrayUnion, serverTimestamp, Timestamp,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { renderOrder, pdfBlob, pngBlob, PX } from '/admin/print.js';
import { STATUS, FILE_LABEL, fmtSize, fmtDate, fmtPhone, toDate, itemImages, originalUrl } from '/js/orders-ui.js';

const C = window.ImprintCard;
const $ = (id) => document.getElementById(id);
const esc = C.esc;
let orders = []; // newest first
let stats = {}; // { 'YYYY-MM-DD': { visits, cart_adds, checkouts, purchases, revenue } }
let range = 30, filter = 'todo', tab = 'overview', openId = null, unsub = null;
let role = null; // 'admin' | 'member'
const isAdminRole = () => role === 'admin';
let team = { allOrders: false }, teamUnsub = null, logUnsub = null, memUnsub = null, firstLoad = true;
const MEMBER_DOMAIN = 'members.3ambuilds.com'; // member usernames are stored as <username>@members.3ambuilds.com

/* ---------- activity log ---------- */
// Every change made here is logged as the signed-in person, timestamped by the server. For members the rules
// refuse an order change that doesn't come with its log entry (see loggedNow in firestore.rules).
const me = () => auth.currentUser;
const myName = () => (me()?.displayName || (me()?.email || '').replace('@' + MEMBER_DOMAIN, '')).slice(0, 60);
const logData = (action, text, orderId) => ({ uid: me().uid, who: myName(), role, action, orderId: orderId || null, text: String(text).slice(0, 300), at: serverTimestamp() });
const logAct = (action, text, orderId) => addDoc(collection(db, 'logs'), logData(action, text, orderId)).catch((e) => console.error('log', e));

/* ---------- access ---------- */
function screen(name) {
  ['loading', 'signin', 'noaccess'].forEach((s) => ($(s).hidden = s !== name));
  ['overview', 'orders', 'customers', 'pages', 'activity'].forEach((t) => ($('tab-' + t).hidden = name !== 'app' || t !== tab));
  $('tabs').hidden = name !== 'app';
  // Members only get the Orders tab.
  $('tabs').querySelectorAll('button').forEach((b) => (b.hidden = role === 'member' && b.dataset.tab !== 'orders'));
}
const siMsg = (t) => { $('si-msg').textContent = t || ''; $('si-msg').hidden = !t; };
$('si-form').addEventListener('submit', async (e) => {
  e.preventDefault(); siMsg('');
  await spin(e.target.querySelector('[type=submit]'), async () => {
    // Members sign in with a username: it's stored as <username>@members.3ambuilds.com.
    const login = e.target.elements.login.value.trim();
    try { await signIn(login.includes('@') ? login : login.toLowerCase() + '@' + MEMBER_DOMAIN, e.target.elements.password.value); }
    catch (err) { siMsg(err.code === 'auth/too-many-requests' ? err.message : 'Wrong credentials.'); } // never hint at what kind of login is used
  });
});
$('signout').addEventListener('click', () => spin($('signout'), async () => { [unsub, teamUnsub, logUnsub, memUnsub, ...(setUnsubs || [])].forEach((f) => f && f()); await signOut(); location.reload(); }));

onUser(async (u) => {
  if (!SHOP_OPEN) { screen('noaccess'); $('noaccess').querySelector('p').textContent = 'Firebase isn’t set up yet (landing/js/config.js).'; return; }
  $('who').textContent = isMember(u) ? (u.displayName || (u.email || '').replace('@' + MEMBER_DOMAIN, '')) : '';
  $('signout').hidden = !isMember(u);
  $('settings-open').hidden = true;
  if (!isMember(u)) { screen('signin'); return; }
  const has = (col) => getDoc(doc(db, col, u.uid)).then((s) => s.exists()).catch(() => false);
  role = (await has('admins')) ? 'admin' : (await has('members')) ? 'member' : null;
  if (!role) { screen('noaccess'); return; }
  document.body.classList.toggle('is-member', role === 'member');
  $('settings-open').hidden = role !== 'admin';
  if (role === 'member') tab = 'orders';
  screen('app');
  if (role === 'member') setTab('orders');
  start();
});

/* ---------- data ---------- */
async function start() {
  if (teamUnsub) return;
  // "Members see all orders" (settings/team). Members re-subscribe when it changes.
  teamUnsub = onSnapshot(doc(db, 'settings', 'team'), (snap) => {
    const all = snap.exists() && snap.data().allOrders === true;
    const changed = all !== team.allOrders;
    team = { allOrders: all };
    paintTeam();
    if (!unsub || (changed && !isAdminRole())) subscribeOrders();
    else paintOrders();
  }, (err) => { console.error(err); if (!unsub) subscribeOrders(); });
  if (isAdminRole()) {
    logUnsub = onSnapshot(query(collection(db, 'logs'), orderBy('at', 'desc'), limit(500)), (snap) => {
      logs = snap.docs.map((d) => ({ id: d.id, ...d.data() })); paintActivity();
    }, (err) => console.error(err));
    memUnsub = onSnapshot(collection(db, 'members'), (snap) => {
      members = snap.docs.map((d) => ({ uid: d.id, ...d.data() })); paintMembers(); paintActivity();
    }, (err) => console.error(err));
    onSnapshot(collection(db, 'admins'), (snap) => {
      admins = snap.docs.map((d) => ({ uid: d.id, ...d.data() })); paintMembers(); paintActivity();
    }, (err) => console.error(err));
    const s = await getDocs(collection(db, 'stats'));
    s.forEach((d) => (stats[d.id] = d.data()));
    paintAll();
  }
}
// Live: new orders and status changes appear without a refresh. Members get the shared ones, or all of them.
function subscribeOrders() {
  if (unsub) unsub();
  const q = isAdminRole() || team.allOrders ? query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(2000))
    : query(collection(db, 'orders'), where('shared', '==', true));
  unsub = onSnapshot(q, (snap) => {
    orders = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    orders.sort((a, b) => (toDate(b.createdAt) || 0) - (toDate(a.createdAt) || 0));
    paintAll();
    if (openId) { if (orders.some((o) => o.id === openId)) openOrder(openId, true); else closeOrder(); } // unshared while open
    if (firstLoad) { firstLoad = false; const m = /#order=([A-Z0-9-]+)/.exec(location.hash); if (m) openOrder(m[1]); }
  }, (err) => console.error(err));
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
  if (isAdminRole()) { paintOverview(); paintCustomers(); }
  paintOrders();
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
addEventListener('resize', () => { if (tab === 'overview' && isAdminRole()) paintOverview(); });

/* ---------- orders ---------- */
function setTab(t) {
  tab = t;
  $('tabs').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tab === t));
  ['overview', 'orders', 'customers', 'pages', 'activity'].forEach((x) => ($('tab-' + x).hidden = x !== t));
  if (t === 'overview') paintOverview();
  if (t === 'pages') loadPages(true);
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
      <td class="r">${cardsIn(o)}</td><td class="r">${money(o.amounts.total)}</td><td><span class="pill ${o.status}">${STATUS[o.status]}</span>${o.filesMissing ? ' <span class="pill cancelled">files missing</span>' : ''}${o.payment?.late ? ' <span class="pill cancelled">paid late: refund</span>' : ''}</td>
      ${isAdminRole() ? `<td class="admin-only">${shareSwitch(o)}</td>` : ''}</tr>`).join('');
  $('orders-empty').hidden = list.length > 0;
}
$('orders-table').addEventListener('click', (e) => {
  const sw = e.target.closest('[data-share]');
  if (sw) { toggleShare(sw); return; } // the switch, not the row
  const tr = e.target.closest('tr[data-id]'); if (tr) openOrder(tr.dataset.id);
});

/* ---------- share with members (admin) ---------- */
// Off by default: an order only reaches members' dashboards once this is switched on.
const shareSwitch = (o) => team.allOrders
  ? `<button class="switch" type="button" role="switch" aria-checked="true" disabled aria-label="Shared with members" title="Members see all orders (Settings)"></button>`
  : `<button class="switch" type="button" role="switch" aria-checked="${o.shared === true}" data-share="${esc(o.id)}" aria-label="Share ${esc(o.id)} with members" title="Share with members"></button>`;
async function toggleShare(sw) {
  if (!isAdminRole() || sw.disabled) return;
  sw.blur(); // so the open order redraws with the new state
  const on = sw.getAttribute('aria-checked') !== 'true';
  document.querySelectorAll(`[data-share="${sw.dataset.share}"]`).forEach((x) => x.setAttribute('aria-checked', on));
  sw.disabled = true;
  try {
    await updateDoc(doc(db, 'orders', sw.dataset.share), { shared: on, updatedAt: serverTimestamp() });
    logAct(on ? 'shared' : 'unshared', on ? 'Shared the order with members' : 'Stopped sharing the order with members', sw.dataset.share);
  }
  catch (err) {
    console.error(err);
    document.querySelectorAll(`[data-share="${sw.dataset.share}"]`).forEach((x) => x.setAttribute('aria-checked', !on));
    tell('Couldn’t change sharing', err.message);
  } finally { sw.disabled = false; }
}
document.addEventListener('click', (e) => { const sw = e.target.closest('#d-body [data-share]'); if (sw) toggleShare(sw); });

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
  if (!refresh && !isAdminRole() && !viewed.has(id)) { viewed.add(id); logAct('viewed', 'Opened the order', id); }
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
    ${isAdminRole() ? `<div class="panel d-sec share-row"><div><h3 style="margin:0">Share with members</h3><p class="note">${team.allOrders ? 'Members see all orders (switch it off in Settings to choose per order).' : o.shared ? 'Members can see and update this order.' : 'Only you can see this order.'}</p></div>${shareSwitch(o)}</div>` : ''}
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
        ${isAdminRole() ? `<textarea class="input" name="note" placeholder="Private note (only admins see this)" maxlength="1000">${esc(o.adminNote || '')}</textarea>` : ''}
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
      <dt>Shipping</dt><dd>${promoSummary(o.amounts).shipping ? money(promoSummary(o.amounts).shipping) : 'Free'}</dd>
      ${o.amounts.promo ? `<dt>Promo</dt><dd>${esc(o.amounts.promo)} · ${promoSummary(o.amounts).promo}</dd>` : ''}<dt>Total</dt><dd><b>${money(o.amounts.total)}</b></dd>
      <dt>${o.payment.provider === 'razorpay' ? 'Razorpay' : 'Cashfree'}</dt><dd class="note">${esc(o.payment.paymentId || o.payment.razorpayPaymentId || '—')}${o.payment.method ? ' · ' + esc(o.payment.method) : ''}${o.payment.mock ? ' · test' : o.payment.mode === 'sandbox' ? ' · sandbox' : ''}</dd></dl>
    </div>
    ${emailsPanel(o)}
    <div class="panel d-sec"><h3>History</h3><ul class="timeline">${(o.statusHistory || []).slice().reverse().map((h) => `<li><b>${STATUS[h.status] || h.status}</b> · ${fmtDate(h.at, true)}</li>`).join('')}</ul></div>`;

  showFlash();
  $('copy-addr').onclick = async (e) => { await navigator.clipboard.writeText(addrText); e.target.textContent = 'Copied'; };
  // A "Saved" note goes away as soon as the form is changed again.
  $('st-form').oninput = () => { if (flash && flash.cls !== 'err') { flash = null; $('st-msg').hidden = true; } };
  $('st-form').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const say = (cls, text) => { flash = { id, cls, text, until: Date.now() + 4000 }; showFlash(); }; // survives the live redraws that follow a save
    const url = f.url.value.trim();
    if (url && !/^https:\/\//.test(url)) { say('err', 'Tracking link must start with https://'); return; }
    if (f.status.value === 'shipped' && !f.number.value.trim()) { say('err', 'Add the tracking number before marking it Shipped.'); return; }
    const patch = {
      tracking: { carrier: f.carrier.value.trim(), number: f.number.value.trim(), url },
      updatedAt: serverTimestamp(),
    };
    if (f.note) patch.adminNote = f.note.value.trim(); // members don't have the private note
    if (f.status.value !== o.status) { patch.status = f.status.value; patch.statusHistory = arrayUnion({ status: f.status.value, at: new Date().toISOString() }); }
    const t0 = o.tracking || {}, t1 = patch.tracking, changes = [];
    if (patch.status) changes.push(`Status: ${STATUS[o.status]} → ${STATUS[patch.status]}`);
    if ((t0.carrier || '') !== t1.carrier || (t0.number || '') !== t1.number || (t0.url || '') !== t1.url) changes.push('Tracking: ' + ([t1.carrier, t1.number].filter(Boolean).join(' ') || 'removed') + (t1.url && t1.url !== (t0.url || '') ? ' (link updated)' : ''));
    if (f.note && patch.adminNote !== (o.adminNote || '')) changes.push('Edited the private note');
    const saveBtn = e.target.querySelector('[type=submit]');
    await spin(saveBtn, async () => { try {
      document.activeElement.blur();
      // The order change and its log entry go in one batch (members can't change an order without it).
      const batch = writeBatch(db), logRef = doc(collection(db, 'logs'));
      batch.set(logRef, logData('order_update', changes.join(' · ') || 'Saved with no changes', id));
      batch.update(doc(db, 'orders', id), { ...patch, lastLog: logRef.id });
      await batch.commit();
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

// Members: log which files they download.
const viewed = new Set();
$('d-body').addEventListener('click', (e) => {
  if (isAdminRole() || !openId) return;
  const a = e.target.closest('a[data-path], .pf-dl, .pf-grid a'); if (!a || !a.getAttribute('href')) return;
  const what = a.dataset.path ? FILE_LABEL[a.dataset.path] + ' (original)' : a.classList.contains('pf-dl') ? 'print PDF' : 'print PNG ' + (a.getAttribute('download') || '');
  logAct('download', 'Downloaded ' + what, openId);
});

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

/* ---------- imprint pages (admin, read only) ---------- */
// Fetched from admin-pages (it adds each owner's sign-in email) each time the tab opens.
let pages = null, pagesBusy = false;
const PAGE_HOST = /^(localhost|127\.)/.test(location.hostname) ? 'http://tappy.localhost:' + (location.port || 80) + '/' : 'https://tappy.fyi/';
async function loadPages(force) {
  if ((pages && !force) || pagesBusy) return;
  pagesBusy = true;
  if (!pages) { $('pages-empty').innerHTML = '<span class="loader" role="status" aria-label="Loading"></span>'; $('pages-empty').hidden = false; }
  try { pages = (await api('admin-pages', {})).pages || []; paintPages(); }
  catch (e) { console.error(e); if (!pages) $('pages-empty').textContent = 'Couldn’t load pages. ' + (e.message || ''); }
  pagesBusy = false;
}
function paintPages() {
  if (!pages) return;
  const q = $('psearch').value.trim().toLowerCase();
  const list = pages.filter((p) => !q || (p.slug + ' ' + p.owner).toLowerCase().includes(q))
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  const live = pages.filter((p) => p.published).length;
  $('pages-count').textContent = pages.length ? `${pages.length} · ${live} live` : '';
  $('pages-table').querySelector('tbody').innerHTML = list.map((p) => `<tr>
      <td><a class="link" href="${PAGE_HOST + encodeURIComponent(p.slug)}" target="_blank" rel="noopener">${esc(p.slug)}</a></td>
      <td><span class="pill ${p.published ? 'delivered' : 'pending_payment'}">${p.published ? 'Live' : 'Draft'}</span></td>
      <td>${esc(p.owner || '—')}</td><td class="r">${p.blocks}</td>
      <td>${p.createdAt ? fmtDate(new Date(p.createdAt)) : ''}</td><td>${p.updatedAt ? fmtDate(new Date(p.updatedAt), true) : ''}</td></tr>`).join('');
  $('pages-empty').textContent = pages.length ? 'No pages match.' : 'No pages yet.';
  $('pages-empty').hidden = list.length > 0;
}
$('psearch').addEventListener('input', paintPages);

/* ---------- settings (admin): promo codes and members ---------- */
let setUnsubs = null;
function openSettings() {
  if (!isAdminRole()) return;
  $('settings').hidden = false; $('settings-bg').classList.add('open');
  if (setUnsubs) return;
  setUnsubs = [
    onSnapshot(collection(db, 'promos'), (snap) => { promos = snap.docs.filter((d) => !d.id.startsWith('_')).map((d) => ({ code: d.id, ...d.data() })); paintPromos(); }, (err) => { console.error(err); $('promo-list').innerHTML = `<p class="err">Couldn’t load promo codes: ${esc(err.message)}</p>`; }),
  ];
}
function closeSettings() { $('settings').hidden = true; $('settings-bg').classList.remove('open'); }
$('settings-open').addEventListener('click', openSettings);
$('settings-close').addEventListener('click', closeSettings);
$('settings-bg').addEventListener('click', closeSettings);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('settings').hidden) closeSettings(); });
const formMsg = (id, cls, html) => { const m = $(id); m.className = cls; m.innerHTML = html || ''; m.hidden = !html; };

/* promo codes */
let promos = [], members = [], admins = [], editing = null; // editing: code being edited, or null for a new one
const KIND_LABEL = { percent: 'Percent off', flat: 'Rupees off the order', each: 'Price per card (₹)' };
const promoText = (p) => {
  const off = p.kind === 'each' ? `${money(p.value)} per card` : !p.value ? '' : p.kind === 'percent' ? `${p.value}% off` : `${money(p.value)} off`;
  return off && p.freeShipping ? off + ' + free shipping' : off || (p.freeShipping ? 'Free shipping' : 'No discount');
};
const dateIn = (ts) => { const d = toDate(ts); return d ? new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10) : ''; };
function promoState(p) {
  const exp = toDate(p.expiresAt);
  if (p.active === false) return ['off', 'Off'];
  if (exp && exp < new Date()) return ['off', 'Ended'];
  if (p.maxUses && (p.uses || 0) >= p.maxUses) return ['off', 'Used up'];
  return ['on', 'Live'];
}
function paintPromos() {
  const list = promos.slice().sort((a, b) => (toDate(b.createdAt) || 0) - (toDate(a.createdAt) || 0) || a.code.localeCompare(b.code));
  $('promo-list').innerHTML = list.length ? list.map((p) => {
    const [cls, state] = promoState(p), exp = toDate(p.expiresAt);
    const meta = [promoText(p), `Used ${p.uses || 0}${p.maxUses ? ' of ' + p.maxUses : ''}`, p.perCustomer ? `${p.perCustomer} per customer` : '', exp ? 'Ends ' + fmtDate(exp) : '', p.adminOnly ? 'Admins only' : ''].filter(Boolean).join(' · ');
    return `<div class="set-row">
      <div class="set-main"><div class="set-title"><b class="mono">${esc(p.code)}</b><span class="tag ${cls}">${state}</span></div>
        <p class="note">${esc(meta)}</p>${p.description ? `<p class="note desc">${esc(p.description)}</p>` : ''}</div>
      <div class="set-ctl">
        <label class="sw-label">Show in cart <button class="switch" type="button" role="switch" aria-checked="${p.visible === true}" data-pv="${esc(p.code)}" ${p.adminOnly ? 'disabled title="Admin-only codes never show in the cart"' : ''}></button></label>
        <label class="sw-label">On <button class="switch" type="button" role="switch" aria-checked="${p.active !== false}" data-pa="${esc(p.code)}"></button></label>
        <button class="ghost sm" type="button" data-pe="${esc(p.code)}">Edit</button>
        <button class="ghost sm danger" type="button" data-pd="${esc(p.code)}">Delete</button>
      </div></div>`;
  }).join('') : '<p class="note empty-set">No promo codes yet.</p>';
}
$('promo-list').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  const code = b.dataset.pv || b.dataset.pa || b.dataset.pe || b.dataset.pd;
  if (!code) return;
  if (b.dataset.pe) return showPromoForm(promos.find((p) => p.code === code));
  if (b.dataset.pd) {
    if (!(await ask('Delete ' + code + '?', 'Customers won’t be able to use it any more. Orders that used it keep their discount.', 'Delete', true))) return;
    try { await deleteDoc(doc(db, 'promos', code)); logAct('promo', `Deleted promo code ${code}`); } catch (err) { tell('Couldn’t delete', err.message); }
    return;
  }
  const on = b.getAttribute('aria-checked') !== 'true';
  b.setAttribute('aria-checked', on); b.disabled = true;
  try {
    await updateDoc(doc(db, 'promos', code), { [b.dataset.pv ? 'visible' : 'active']: on, updatedAt: serverTimestamp() });
    logAct('promo', b.dataset.pv ? `${on ? 'Showed' : 'Hid'} ${code} in the cart` : `Turned ${code} ${on ? 'on' : 'off'}`);
  }
  catch (err) { b.setAttribute('aria-checked', !on); tell('Couldn’t save', err.message); }
  finally { b.disabled = false; }
});
function showPromoForm(p) {
  const f = $('promo-form'), el = f.elements;
  editing = p ? p.code : null;
  f.reset(); formMsg('promo-form-msg', '', '');
  el.code.value = p ? p.code : ''; el.code.disabled = !!p;
  el.kind.value = p ? p.kind : 'percent';
  el.value.value = p ? p.value : '';
  el.expires.value = p ? dateIn(p.expiresAt) : '';
  el.maxUses.value = p?.maxUses || ''; el.perCustomer.value = p?.perCustomer || '';
  el.description.value = p?.description || '';
  el.freeShipping.checked = !!p?.freeShipping; el.visible.checked = p ? p.visible === true : false; el.active.checked = p ? p.active !== false : true;
  kindLabel();
  f.querySelector('[type=submit]').textContent = p ? 'Save changes' : 'Save code';
  f.hidden = false; $('promo-new').hidden = true;
  (p ? el.value : el.code).focus();
}
function hidePromoForm() { $('promo-form').hidden = true; $('promo-new').hidden = false; editing = null; }
const kindLabel = () => ($('pf-value-label').textContent = KIND_LABEL[$('promo-form').elements.kind.value]);
$('promo-form').elements.kind.addEventListener('change', kindLabel);
$('promo-new').addEventListener('click', () => showPromoForm(null));
$('promo-cancel').addEventListener('click', hidePromoForm);
$('promo-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const el = e.target.elements, err = (t) => formMsg('promo-form-msg', 'err', esc(t));
  const code = (editing || el.code.value).trim().toUpperCase().replace(/\s+/g, '');
  const kind = el.kind.value, value = Number(el.value.value);
  const whole = (v) => (v === '' ? null : Number(v));
  const maxUses = whole(el.maxUses.value), perCustomer = whole(el.perCustomer.value);
  if (!/^[A-Z0-9_-]{3,40}$/.test(code)) return err('Code: 3 to 40 letters or numbers (dashes and underscores are fine).');
  if (el.value.value === '' || !Number.isFinite(value)) return err('Add the discount amount.');
  const free = el.freeShipping.checked; // a code can be free shipping only (0 off)
  if (kind === 'percent' && !((value > 0 || (free && value === 0)) && value <= 100)) return err('Percent off must be between 1 and 100 (or 0 with free shipping).');
  if (kind === 'flat' && !(value > 0 || (free && value === 0))) return err('Rupees off must be more than 0 (or 0 with free shipping).');
  if (kind === 'each' && !(value >= 0)) return err('Price per card can’t be negative.');
  if ([maxUses, perCustomer].some((v) => v !== null && !(Number.isInteger(v) && v >= 1))) return err('Use limits must be whole numbers of 1 or more.');
  const data = {
    kind, value: Math.round(value * 100) / 100, freeShipping: el.freeShipping.checked, visible: el.visible.checked, active: el.active.checked,
    description: el.description.value.trim().slice(0, 200), maxUses, perCustomer,
    expiresAt: el.expires.value ? Timestamp.fromDate(new Date(el.expires.value + 'T23:59:59+05:30')) : null, // end of that day, India time
    updatedAt: serverTimestamp(),
  };
  await spin(e.target.querySelector('[type=submit]'), async () => {
    try {
      if (!editing) {
        if ((await getDoc(doc(db, 'promos', code))).exists()) return err(`${code} already exists. Edit it from the list instead.`);
        await setDoc(doc(db, 'promos', code), { ...data, uses: 0, createdAt: serverTimestamp() });
        logAct('promo', `Created promo code ${code} (${promoText(data)})`);
      } else { await updateDoc(doc(db, 'promos', code), data); logAct('promo', `Edited promo code ${code} (${promoText(data)})`); }
      hidePromoForm();
    } catch (x) { console.error(x); err('Couldn’t save: ' + x.message); }
  });
});

/* members */
// Admins first (the main admin at the top), then members. The main admin (no addedBy) and your own row have no buttons.
function paintMembers() {
  const byName = (a, b) => memberName(a).localeCompare(memberName(b));
  const list = [...admins.filter((a) => !a.addedBy), ...admins.filter((a) => a.addedBy).sort(byName), ...members.slice().sort(byName)];
  $('member-list').innerHTML = list.map((m) => {
    const isAdm = admins.includes(m), main = isAdm && !m.addedBy, mine = m.uid === me()?.uid;
    const tag = main ? 'Main admin' : isAdm ? 'Admin' : 'Member';
    const sub = m.username ? `Username: <span class="mono">${esc(m.username)}</span>` : '';
    const added = m.addedAt ? (sub ? ' · ' : '') + 'added ' + fmtDate(m.addedAt) : '';
    return `<div class="set-row" data-uid="${esc(m.uid)}">
      <div class="set-main"><div class="set-title"><b>${esc(memberName(m) || 'Admin')}${mine ? ' (you)' : ''}</b><span class="tag">${tag}</span></div><p class="note">${sub}${added}</p><p class="note pw-out" hidden></p></div>
      ${main || mine ? '' : `<div class="set-ctl"><button class="ghost sm" type="button" data-mp>New password</button><button class="ghost sm danger" type="button" data-mr>Remove</button></div>`}
    </div>`;
  }).join('') || '<p class="note empty-set">No members yet.</p>';
}
const genPassword = () => { const a = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return Array.from(crypto.getRandomValues(new Uint32Array(12)), (n) => a[n % a.length]).join(''); };
const memberName = (m) => String(m.name || m.username || m.email || m.label || '');
const loginText = (user, pw) => `imprint dashboard\n${location.origin}/admin/\nUsername: ${user}\nPassword: ${pw}`;
function credBox(user, pw) {
  return `Login ready. Send these to them:<br><span class="cred">${esc(location.origin)}/admin/<br>Username: ${esc(user)}<br>Password: ${esc(pw)}</span><button class="ghost sm" type="button" data-copy="${esc(loginText(user, pw))}">Copy login</button>`;
}
document.addEventListener('click', async (e) => {
  const c = e.target.closest('#settings [data-copy]'); if (!c) return;
  await navigator.clipboard.writeText(c.dataset.copy); c.textContent = 'Copied';
});
$('member-list').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const row = b.closest('[data-uid]'), m = [...members, ...admins].find((x) => x.uid === row?.dataset.uid); if (!m) return;
  if (b.hasAttribute('data-mr')) {
    if (!(await ask('Remove ' + memberName(m) + '?', 'Their login is deleted and they lose access straight away.', 'Remove', true))) return;
    await spin(b, async () => { try { await api('admin-members', { action: 'remove', uid: m.uid }); } catch (err) { tell('Something went wrong', err.message); } });
  } else if (b.hasAttribute('data-mp')) {
    if (!(await ask('Set a new password for ' + memberName(m) + '?', 'Their old password stops working and they’re signed out.', 'Set new password'))) return;
    const pw = genPassword();
    await spin(b, async () => {
      try {
        await api('admin-members', { action: 'password', uid: m.uid, password: pw });
        const out = row.querySelector('.pw-out'); out.innerHTML = credBox(m.username || m.email, pw); out.hidden = false;
      } catch (err) { tell('Something went wrong', err.message); }
    });
  }
});
$('member-new').addEventListener('click', () => {
  const f = $('member-form'); f.reset(); formMsg('member-form-msg', '', '');
  f.elements.password.value = genPassword(); f.hidden = false; $('member-new').hidden = true; f.elements.name.focus();
  setRole('member');
});
// Access: Member or Admin
let newRole = 'member';
function setRole(r) {
  newRole = r;
  $('member-role').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.role === r)));
  $('member-role-note').textContent = r === 'admin' ? 'Can do everything you can, except remove or change the main admin.' : 'Sees only the orders you share, and can update them.';
  $('member-form').querySelector('[type=submit]').textContent = r === 'admin' ? 'Create admin login' : 'Create login';
}
$('member-role').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setRole(b.dataset.role); });
$('member-gen').addEventListener('click', () => ($('member-form').elements.password.value = genPassword()));
$('member-cancel').addEventListener('click', () => { $('member-form').hidden = true; $('member-new').hidden = false; });
$('member-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const el = e.target.elements, username = el.username.value.trim().toLowerCase(), pw = el.password.value;
  if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(username)) return formMsg('member-form-msg', 'err', 'Username: 3 to 30 letters or numbers (dots, dashes and underscores are fine).');
  if (pw.length < 8) return formMsg('member-form-msg', 'err', 'Use a password of at least 8 characters.');
  await spin(e.target.querySelector('[type=submit]'), async () => {
    try {
      if (newRole === 'admin' && !(await ask('Make ' + (el.name.value.trim() || username) + ' an admin?', 'They can see and change everything here, including customers, settings and promo codes.', 'Make admin'))) return;
      await api('admin-members', { action: 'add', username, password: pw, name: el.name.value.trim(), role: newRole });
      $('member-form').hidden = true; $('member-new').hidden = false;
      const out = document.createElement('p'); out.className = 'note added-msg';
      out.innerHTML = credBox(username, pw);
      $('member-list').before(out);
    } catch (err) { formMsg('member-form-msg', 'err', esc(err.message)); }
  });
});

/* members see all orders */
function paintTeam() {
  $('all-orders').setAttribute('aria-checked', team.allOrders);
  $('all-note').textContent = team.allOrders ? 'On: members see every order you see.' : 'Off: members only see orders you switch on one by one (the Members switch on each order).';
}
$('all-orders').addEventListener('click', async () => {
  const sw = $('all-orders'); if (sw.disabled || !isAdminRole()) return;
  const on = !team.allOrders;
  if (on && !(await ask('Let members see every order?', 'They’ll see customer details and print files too.', 'Allow'))) return;
  sw.disabled = true; sw.setAttribute('aria-checked', on);
  try { await setDoc(doc(db, 'settings', 'team'), { allOrders: on, updatedAt: serverTimestamp() }); logAct('all_orders', on ? 'Turned on: members see all orders' : 'Turned off: members only see shared orders'); }
  catch (err) { sw.setAttribute('aria-checked', !on); tell('Couldn’t save', err.message); }
  finally { sw.disabled = false; }
});

/* ---------- activity (admin) ---------- */
let logs = [];
function whoOf(l) {
  if (l.uid === me()?.uid) return ['You', ''];
  const m = members.find((x) => x.uid === l.uid);
  if (m) return [memberName(m), 'member'];
  const a = admins.find((x) => x.uid === l.uid);
  if (a) return [memberName(a) || l.who || 'Admin', a.addedBy ? 'admin' : 'main admin'];
  return [l.who || 'Someone', l.role === 'member' ? 'removed member' : l.role || ''];
}
function paintActivity() {
  const sel = $('act-who'), cur = sel.value;
  sel.innerHTML = '<option value="">Everyone</option><option value="_members">All members</option>' + members.map((m) => `<option value="${esc(m.uid)}">${esc(memberName(m))}</option>`).join('');
  sel.value = [...sel.options].some((o) => o.value === cur) ? cur : '';
  const list = logs.filter((l) => !sel.value || (sel.value === '_members' ? l.role === 'member' : l.uid === sel.value));
  $('act-table').querySelector('tbody').innerHTML = list.map((l) => {
    const [who, tag] = whoOf(l);
    return `<tr><td>${fmtDate(l.at, true)}</td><td class="${l.role === 'member' ? 'who-m' : ''}">${esc(who)}${tag ? `<span class="role">${esc(tag)}</span>` : ''}</td><td>${esc(l.text)}</td>
      <td>${l.orderId ? `<a class="link" href="#order=${esc(l.orderId)}" data-open="${esc(l.orderId)}">${esc(l.orderId)}</a>` : ''}</td></tr>`;
  }).join('');
  $('act-empty').hidden = list.length > 0;
}
$('act-who').addEventListener('change', paintActivity);
$('act-table').addEventListener('click', (e) => {
  const a = e.target.closest('[data-open]'); if (!a) return;
  e.preventDefault();
  if (orders.some((o) => o.id === a.dataset.open)) openOrder(a.dataset.open); else tell('That order isn’t in the list any more');
});

ready.then((u) => { if (!u) screen('signin'); });
