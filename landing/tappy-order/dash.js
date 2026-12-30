// tappy.fyi/order: the restaurant's dashboard. Sign in, set up the restaurant, then the menu, tables and settings.
// Everything is read and written straight from the browser (Firestore is in Mumbai, so it's quick);
// backend/firestore.rules decides who may change what.
import { spin } from '/js/spin.js';
import { cropPhoto } from '/js/crop.js';
import { ref, uploadBytes, getDownloadURL } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-storage.js';
import { db, auth, storage, onUser, isMember, signIn, signUp, signInWithGoogle, signOut, resetPassword, api } from '/js/fb.js';
import {
  doc, getDoc, collection, getDocs, writeBatch, updateDoc, setDoc, deleteDoc, serverTimestamp, onSnapshot, query, where,
  addDoc, orderBy, limit, Timestamp, getCountFromServer,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { $, esc, SLUG_RE, slugify, toPaise, rupees, plain, randomCode, newId, ORDER_HOST, tableUrl, FOOD_TYPES, foodMark, downloadQr, ask, askText, computeBill, billHtml, restaurantUrl, pageEditorUrl, dashUrl, adminUrl, chargeLabel, loginEmail, usernameOf, restaurantId, addressOwner, freeAddress, RESERVED, newPassword, USERNAME_RE } from '/tappy-order/shared.js';

let user = null, r = null; // the signed-in person and their restaurant (restaurants/{r.id}; its address is r.slug)
// tappy.fyi/order/admin (locally ?admin=1): imprint admins see every restaurant. ?r=<slug>: open that restaurant's
// dashboard. Owners can only open their own; admins can open any, to fix things (their changes show as Admin in History).
const Q = new URLSearchParams(location.search);
const ADMIN_PAGE = /^\/order\/admin\/?$/.test(location.pathname) || Q.get('admin') === '1';
const AS = (Q.get('r') || '').toLowerCase();
let amAdmin = false, asAdmin = false; // asAdmin: an admin working in someone else's restaurant
let tables = [];
const ICON = {
  up: '<svg viewBox="0 0 512 512" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="48" d="M112 328l144-144 144 144"/></svg>',
  down: '<svg viewBox="0 0 512 512" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="48" d="M112 184l144 144 144-144"/></svg>',
  edit: '<svg viewBox="0 0 512 512" aria-hidden="true"><path d="M384 224v184a40 40 0 01-40 40H104a40 40 0 01-40-40V168a40 40 0 0140-40h167.48M459.94 53.25a16.06 16.06 0 00-23.22-.56L424.35 65a8 8 0 000 11.31l11.34 11.32a8 8 0 0011.34 0l12.06-12c6.1-6.09 6.67-16.01.85-22.38zM399.34 90L218.82 270.2a9 9 0 00-2.31 3.93L208.16 299a3.91 3.91 0 004.86 4.86l24.85-8.35a9 9 0 003.93-2.31L422 112.66a9 9 0 000-12.66l-9.95-10a9 9 0 00-12.71 0z" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/></svg>',
  left: '<svg viewBox="0 0 512 512" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="48" d="M328 112L184 256l144 144"/></svg>',
  right: '<svg viewBox="0 0 512 512" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="48" d="M184 112l144 144-144 144"/></svg>',
  del: '<svg viewBox="0 0 512 512" aria-hidden="true"><path d="M112 112l20 320c.95 18.49 14.4 32 32 32h184c17.67 0 30.87-13.51 32-32l20-320" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/><path stroke="currentColor" stroke-linecap="round" stroke-miterlimit="10" stroke-width="32" d="M80 112h352"/><path d="M192 112V72h0a23.93 23.93 0 0124-24h80a23.93 23.93 0 0124 24h0v40M256 176v224M184 176l8 224M328 176l-8 224" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/></svg>',
};

/* ---------- which screen ---------- */
function show(which) {
  for (const id of ['loading', 'auth', 'claim', 'dash', 'admin', 'denied']) $(id).hidden = id !== which;
  $('signout').hidden = which === 'auth' || which === 'loading';
}

onUser(async (u) => {
  if (busy) return;
  user = isMember(u) ? u : null;
  if (!user) { show('auth'); return; }
  try {
    if (ADMIN_PAGE || AS) amAdmin = await getDoc(doc(db, 'admins', user.uid)).then((d) => d.exists(), () => false);
    if (ADMIN_PAGE) { if (!amAdmin) return show('denied'); show('admin'); return drawAdmin(); }
    let rid = AS && await restaurantId(AS); // ?r= may be an old or new address, or the id
    if (!rid) {
      const own = await getDoc(doc(db, 'restaurantOwners', user.uid));
      if (!own.exists()) { show('claim'); $('c-name').focus(); return; }
      rid = own.data().slug; // the restaurant's id (its first address)
    }
    const snap = await getDoc(doc(db, 'restaurants', rid));
    if (!snap.exists() || (snap.data().uid !== user.uid && !amAdmin)) return show('denied');
    r = { ...snap.data(), id: snap.id };
    if (!r.slug) r.slug = r.id;
    asAdmin = r.uid !== user.uid;
    if (asAdmin) { $('as-admin').hidden = false; $('as-name').textContent = r.name; $('as-back').href = adminUrl(); }
    // the owner's email, for the admin page (older restaurants didn't keep it)
    else if (user.email && r.email !== user.email) save({ email: user.email });
    await loadTables();
    drawDash();
    show('dash');
    listen();
  } catch (e) { console.error(e); show('auth'); authMsg('Couldn’t load your restaurant. Please refresh.'); }
});

/* ---------- sign in ---------- */
let tab = 'in', busy = false;
const authMsg = (t, ok) => { const m = $('auth-msg'); m.textContent = t || ''; m.className = ok ? 'ok note' : 'err'; m.hidden = !t; };
function setTab(t) {
  tab = t;
  document.querySelectorAll('#auth-tabs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === t)));
  const f = $('auth-form');
  f.elements.name.hidden = t !== 'up'; $('phone-row').hidden = t !== 'up';
  f.elements.password.autocomplete = t === 'up' ? 'new-password' : 'current-password';
  f.elements.password.placeholder = t === 'up' ? 'Password (8+ characters)' : 'Password';
  $('auth-go').textContent = $('auth-title').textContent = t === 'up' ? 'Create account' : 'Sign in';
  $('forgot').hidden = t === 'up'; authMsg('');
  f.elements.email.placeholder = t === 'up' ? 'Email' : 'Email or username';
}
$('auth-tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setTab(b.dataset.tab); });
const afterSignIn = () => { busy = false; location.reload(); }; // simplest way to land on the right screen
$('auth-form').addEventListener('submit', async (e) => {
  e.preventDefault(); authMsg('');
  const f = e.target; busy = true;
  await spin($('auth-go'), async () => {
    try {
      if (tab === 'up') await signUp(f.elements.name.value, f.elements.email.value, f.elements.phone.value, f.elements.password.value);
      else await signIn(loginEmail(f.elements.email.value), f.elements.password.value); // a username, or an email
      afterSignIn();
    } catch (err) { busy = false; authMsg(f.elements.email.value.includes('@') ? err.message : err.message.replace('email and password', 'username and password')); }
  });
});
$('google').addEventListener('click', async () => {
  authMsg(''); busy = true;
  await spin($('google'), async () => { try { await signInWithGoogle(); afterSignIn(); } catch (err) { busy = false; authMsg(err.message); } });
});
$('forgot').addEventListener('click', async () => {
  const email = $('auth-form').elements.email.value; authMsg('');
  if (email.trim() && !email.includes('@')) return authMsg('Usernames are set up by imprint. Ask them for a new password.');
  await spin($('forgot'), async () => {
    try { await resetPassword(email); authMsg('If ' + email.trim() + ' has an account, a reset link is on its way.', true); }
    catch (err) { authMsg(err.message); }
  });
});
$('signout').addEventListener('click', () => spin($('signout'), async () => { await signOut(); location.reload(); }));

/* ---------- live address check ----------
   Under an address field, as the person types: is it free? An address made from the name gets the next free number
   (blue-door-2) by itself; one typed by hand shows "taken" with the next free one to use instead. */
function addrCheck(nameIn, slugIn, out, rid) {
  let touched = false, t = 0, seq = 0;
  const say = (html, ok) => { out.innerHTML = html; out.className = 'note addr-st' + (ok === true ? ' ok' : ok === false ? ' err' : ''); out.hidden = !html; };
  const run = () => {
    clearTimeout(t); const my = ++seq, typed = slugIn.value.trim(), base = touched ? typed : slugify(nameIn.value);
    if (!base) return say('');
    if (touched && (!SLUG_RE.test(typed) || RESERVED.includes(typed)))
      return say(RESERVED.includes(typed) ? 'That address is taken.' : '3 to 30 letters, numbers or dashes. It can’t start or end with a dash.', false);
    say('Checking…');
    t = setTimeout(async () => {
      const free = await freeAddress(base, rid).catch(() => undefined);
      if (my !== seq) return; // a newer check is running
      if (free === undefined) return say('Couldn’t check the address. Check your connection.', false);
      if (!touched) { slugIn.value = free || ''; return free ? say(esc(ORDER_HOST + free) + ' is free.', true) : say(''); }
      if (free === typed) return say(esc(ORDER_HOST + typed) + ' is free.', true);
      say(esc(ORDER_HOST + typed) + ' is taken.' + (free ? ' <button type="button" class="use">Use ' + esc(free) + '</button>' : ''), false);
      const use = out.querySelector('.use'); if (use) use.onclick = () => { slugIn.value = free; run(); };
    }, 350);
  };
  nameIn.addEventListener('input', () => { if (!touched) run(); });
  slugIn.addEventListener('input', () => { touched = true; slugIn.value = slugIn.value.toLowerCase().replace(/[^a-z0-9-]/g, ''); run(); });
  return { reset: () => { touched = false; seq++; clearTimeout(t); say(''); }, busy: () => out.textContent === 'Checking…' };
}

/* ---------- set up the restaurant ---------- */
const claimCheck = addrCheck($('c-name'), $('c-slug'), $('c-st'));
const claimMsg = (t) => { $('claim-msg').textContent = t || ''; $('claim-msg').hidden = !t; };
$('claim-form').addEventListener('submit', async (e) => {
  e.preventDefault(); claimMsg('');
  const name = $('c-name').value.trim(), slug = $('c-slug').value.trim();
  if (!name) return claimMsg('Enter your restaurant’s name.');
  if (!SLUG_RE.test(slug)) return claimMsg('The address needs 3 to 30 letters, numbers or dashes, and can’t start or end with a dash.');
  if (slug === 'edit' || slug === 'admin') return claimMsg('That address is taken. Try another.');
  await spin($('claim-go'), async () => {
    try {
      if (await addressOwner(slug)) return claimMsg(ORDER_HOST + slug + ' is taken. Try another address.');
      const b = writeBatch(db);
      b.set(doc(db, 'restaurants', slug), { uid: user.uid, slug, name, email: user.email || '', open: false, menu: [], charges: [], gstin: '', createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      b.set(doc(db, 'restaurantOwners', user.uid), { slug });
      await b.commit();
      location.reload();
    } catch (err) { console.error(err); claimMsg('Couldn’t create it. The address may have just been taken, or you already have a restaurant. Please try again.'); }
  });
});

/* ---------- history log ---------- */
// One line in the restaurant's history (restaurants/{slug}/logs). Staff actions only: what customers did is read
// from their orders. Never blocks the action itself.
function log(kind, text, table = '') {
  addDoc(collection(db, 'restaurants', r.id, 'logs'), { at: serverTimestamp(), kind, text: String(text).slice(0, 300), table: String(table).slice(0, 40), uid: user.uid })
    .catch((e) => console.error('log', e));
}

/* ---------- dashboard ---------- */
let pane = 'orders';
$('tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { pane = b.dataset.tab; if (pane === 'history') histData = null; drawDash(); } });
function drawDash() {
  $('r-name').textContent = r.name;
  $('r-addr').textContent = ORDER_HOST + r.slug;
  document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === pane)));
  document.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== pane; });
  ({ orders: drawOrders, history: drawHistory, menu: drawMenu, tables: drawTables, page: drawPage, settings: drawSettings })[pane]();
}

// Saves part of the restaurant doc. The menu is one list on the restaurant, so customers load everything in one read.
let saving = Promise.resolve();
function save(fields) {
  Object.assign(r, fields);
  saving = saving.then(() => updateDoc(doc(db, 'restaurants', r.id), { ...fields, updatedAt: serverTimestamp() }))
    .catch((e) => { console.error(e); ask('Couldn’t save', 'Check your connection and try again. Refresh the page to see what was saved.', 'OK', false, true); });
  return saving;
}

/* ---------- history ---------- */
// One day at a time: what customers did (from bills and orders) and what staff did (from the log), newest first.
let histDay = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; })(), histTable = '', histData = null;
const WHO = { customer: 'Customer', staff: 'Staff', admin: 'Admin', auto: 'Automatic' };
const hm = (t) => new Date(ms(t)).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
async function loadHistory() {
  const day = histDay, start = Timestamp.fromDate(day), end = Timestamp.fromDate(new Date(day.getTime() + 864e5));
  const [ss, ls] = await Promise.all([
    getDocs(query(collection(db, 'restaurants', r.id, 'sessions'), where('openedAt', '>=', start), where('openedAt', '<', end), orderBy('openedAt', 'desc'), limit(200))),
    getDocs(query(collection(db, 'restaurants', r.id, 'logs'), where('at', '>=', start), where('at', '<', end), orderBy('at', 'desc'), limit(500))),
  ]);
  const sess = ss.docs.map((d) => ({ id: d.id, ...d.data() }));
  const ords = await Promise.all(sess.map((x) => getDocs(collection(db, 'restaurants', r.id, 'sessions', x.id, 'tableOrders')).then((q) => q.docs.map((o) => ({ id: o.id, ...o.data() })))));
  const ev = [], sum = { bills: 0, orders: 0, cancelled: 0, total: 0 };
  const names = (o) => linesOf(o).map((l) => l.qty + ' × ' + l.name).join(', ');
  sess.forEach((x, i) => {
    const os = ords[i];
    ev.push({ at: x.openedAt, table: x.tableName, who: 'customer', text: 'Opened a new bill', seq: -1 }); // seq: order within the same second
    os.forEach((o) => {
      ev.push({ at: o.createdAt, table: x.tableName, who: 'customer', text: 'Ordered ' + names(o) + (o.note ? ' · “' + o.note + '”' : '') });
      sum.orders++; if (o.status === 'cancelled') sum.cancelled++;
    });
    if (x.billAt) ev.push({ at: x.billAt, table: x.tableName, who: 'customer', text: 'Asked for the bill' });
    const b = computeBill(os, r.charges);
    if (x.status === 'closed') { sum.bills++; sum.total += b.total; }
  });
  ls.docs.forEach((d) => {
    const l = d.data();
    ev.push({ at: l.at, table: l.table, who: l.uid !== r.uid ? 'admin' : l.kind === 'clear' && /automatically/.test(l.text) ? 'auto' : 'staff', text: l.text });
  });
  ev.sort((a, b) => ms(b.at) - ms(a.at) || (b.seq || 0) - (a.seq || 0));
  if (day === histDay) histData = { ev, sum };
}
function drawHistory() {
  const box = $('p-history');
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const label = histDay.getTime() === today.getTime() ? 'Today' : histDay.getTime() === today.getTime() - 864e5 ? 'Yesterday' : histDay.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  const head = `<div class="h-bar"><div class="h-day"><button class="icon-btn sm" type="button" data-a="prev" aria-label="Day before">${ICON.left}</button>
      <b>${label}</b><button class="icon-btn sm" type="button" data-a="next" aria-label="Day after"${histDay >= today ? ' disabled' : ''}>${ICON.right}</button></div>
      <select class="input h-tbl" id="h-tbl" aria-label="Table"></select></div>`;
  if (!histData) { box.innerHTML = head + '<div class="panel empty" style="padding:24px"><p class="muted" style="margin:0"><span class="loader" role="status" aria-label="Loading"></span></p></div>'; fillTableFilter([]); loadHistory().then(drawHistory, (e) => { console.error(e); box.innerHTML = head + '<div class="panel empty"><p class="muted">Couldn’t load the history. Refresh to try again.</p></div>'; }); return; }
  const { ev, sum } = histData;
  const shown = ev.filter((e) => !histTable || (histTable === '-' ? !e.table : e.table === histTable));
  box.innerHTML = head
    + `<div class="h-sum"><div><b>${sum.bills}</b><span>bill${sum.bills === 1 ? '' : 's'} paid</span></div><div><b>${rupees(sum.total)}</b><span>billed</span></div><div><b>${sum.orders}</b><span>order${sum.orders === 1 ? '' : 's'}</span></div><div><b>${sum.cancelled}</b><span>cancelled</span></div></div>`
    + (shown.length ? '<div class="group h-list">' + shown.map((e) => `<div class="ev"><span class="ev-t">${hm(e.at)}</span><div class="ev-b"><div class="ev-h">${e.table ? '<b>' + esc(e.table) + '</b>' : '<b class="muted">Restaurant</b>'}<span class="who ${e.who}">${WHO[e.who]}</span></div><p>${esc(e.text)}</p></div></div>`).join('') + '</div>'
      : '<div class="panel empty" style="padding:24px"><p class="muted" style="margin:0">Nothing happened ' + (label === 'Today' ? 'yet today' : 'on this day') + '.</p></div>')
    + '<p class="note" style="margin:12px 4px 0">Bills are listed on the day they were opened. Changes made by imprint support show as Admin.</p>';
  fillTableFilter(ev);
}
function fillTableFilter(ev) {
  const names = [...new Set([...tables.map((t) => t.name), ...ev.map((e) => e.table).filter(Boolean)])];
  $('h-tbl').innerHTML = '<option value="">All tables</option>' + names.map((n) => `<option value="${esc(n)}"${n === histTable ? ' selected' : ''}>${esc(n)}</option>`).join('') + `<option value="-"${histTable === '-' ? ' selected' : ''}>Menu and settings</option>`;
  $('h-tbl').onchange = () => { histTable = $('h-tbl').value; drawHistory(); };
}
$('p-history').addEventListener('click', (e) => {
  const a = e.target.closest('[data-a]'); if (!a || a.disabled) return;
  const d = new Date(histDay); d.setDate(d.getDate() + (a.dataset.a === 'prev' ? -1 : 1)); d.setHours(0, 0, 0, 0);
  histDay = d; histData = null; drawHistory();
});

/* ---------- admin: every restaurant ---------- */
async function drawAdmin() {
  const box = $('admin-list');
  box.innerHTML = '<div class="panel empty" style="padding:24px"><p class="muted" style="margin:0"><span class="loader" role="status" aria-label="Loading"></span></p></div>';
  try {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const list = (await getDocs(collection(db, 'restaurants'))).docs.map((d) => ({ ...d.data(), id: d.id, slug: d.data().slug || d.id })).sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
    const n = (q) => getCountFromServer(q).then((c) => c.data().count, () => 0);
    await Promise.all(list.map(async (x) => {
      const sc = collection(db, 'restaurants', x.id, 'sessions');
      [x.nTables, x.nOpen, x.nToday] = await Promise.all([n(collection(db, 'restaurants', x.id, 'tables')), n(query(sc, where('status', '==', 'open'))), n(query(sc, where('openedAt', '>=', Timestamp.fromDate(today))))]);
      x.nDishes = (x.menu || []).reduce((k, c) => k + (c.items || []).length, 0);
    }));
    const tot = (k) => list.reduce((a, x) => a + (x[k] || 0), 0);
    $('admin-sum').innerHTML = `<div><b>${list.length}</b><span>restaurant${list.length === 1 ? '' : 's'}</span></div><div><b>${list.filter((x) => x.open).length}</b><span>taking orders now</span></div>`
      + `<div><b>${tot('nTables')}</b><span>tables</span></div><div><b>${tot('nOpen')}</b><span>tables open now</span></div><div><b>${tot('nToday')}</b><span>bills today</span></div>`;
    const draw = () => {
      const f = $('admin-q').value.trim().toLowerCase();
      const rows = list.filter((x) => !f || [x.name, x.slug, x.email].some((v) => (v || '').toLowerCase().includes(f)));
      box.innerHTML = rows.length ? '<div class="group">' + rows.map((x) => `<div class="row a-row">
          <div class="nm"><b>${esc(x.name)} <span class="st-pill${x.open ? ' served' : ''}">${x.open ? 'Taking orders' : 'Closed'}</span></b>
            <small>${esc(ORDER_HOST + x.slug)} · ${usernameOf(x.email) ? 'username <b class="mono">' + esc(usernameOf(x.email)) + '</b>' : esc(x.email || 'owner email not known yet')} · since ${new Date(ms(x.createdAt)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</small>
            <small>${x.nDishes} dish${x.nDishes === 1 ? '' : 'es'} · ${x.nTables} table${x.nTables === 1 ? '' : 's'} · ${x.nOpen} open now · ${x.nToday} bill${x.nToday === 1 ? '' : 's'} today</small></div>
          <div class="a-acts"><a class="primary" href="${dashUrl(x.id)}">Open</a><a class="ghost sm" href="${pageEditorUrl(x.id)}">Edit page</a><a class="ghost sm" href="${restaurantUrl(x.slug)}" target="_blank" rel="noopener">View</a>${usernameOf(x.email) ? `<button class="ghost sm" type="button" data-pw="${esc(x.id)}">New password</button>` : ''}<button class="ghost sm danger" type="button" data-del="${esc(x.id)}">Delete</button></div></div>`).join('') + '</div>'
        : '<div class="panel empty" style="padding:24px"><p class="muted" style="margin:0">' + (list.length ? 'No restaurant matches.' : 'No restaurants yet.') + '</p></div>';
    };
    $('admin-q').oninput = draw; draw();
    box.onclick = (e) => {
      const b = e.target.closest('[data-pw]'); if (b) return openPw(list.find((x) => x.id === b.dataset.pw));
      const d = e.target.closest('[data-del]'); if (d) delRestaurant(list.find((x) => x.id === d.dataset.del), d);
    };
  } catch (e) { console.error(e); box.innerHTML = '<div class="panel empty"><p class="muted">Couldn’t load the restaurants. Refresh to try again.</p></div>'; }
}

// Add a restaurant for someone: their username login and the restaurant, made together on the server
// (backend/functions/tappy-owners.mjs). Then show the sign-in details to send them.
let newUserTouched = false;
const newMsg = (t) => { $('new-msg').textContent = t || ''; $('new-msg').hidden = !t; };
$('new-r').onclick = () => {
  $('new-form').reset(); newUserTouched = false; newCheck.reset(); newMsg('');
  $('n-pw').value = newPassword(); $('new-bg').classList.add('open'); $('n-name').focus();
};
const newCheck = addrCheck($('n-name'), $('n-slug'), $('n-st'));
$('n-name').addEventListener('input', () => {
  if (!newUserTouched) $('n-user').value = slugify($('n-name').value).replace(/-/g, '').slice(0, 30);
});
$('n-user').oninput = () => { newUserTouched = true; $('n-user').value = $('n-user').value.toLowerCase().replace(/[^a-z0-9._-]/g, ''); };
$('n-gen').onclick = () => { $('n-pw').value = newPassword(); };
const closeNew = () => $('new-bg').classList.remove('open');
$('new-no').onclick = closeNew;
$('new-bg').addEventListener('click', (e) => { if (e.target === $('new-bg')) closeNew(); });
$('new-form').addEventListener('submit', async (e) => {
  e.preventDefault(); newMsg('');
  const name = $('n-name').value.trim(), slug = $('n-slug').value.trim(), username = $('n-user').value.trim(), password = $('n-pw').value;
  if (!name) return newMsg('Enter the restaurant’s name.');
  if (!SLUG_RE.test(slug) || slug === 'edit' || slug === 'admin') return newMsg('The address needs 3 to 30 letters, numbers or dashes, and can’t start or end with a dash.');
  if (!USERNAME_RE.test(username)) return newMsg('Username: 3 to 30 letters or numbers (dots, dashes and underscores are fine).');
  if (password.length < 8) return newMsg('Use a password of at least 8 characters.');
  await spin($('new-go'), async () => {
    try {
      await api('tappy-owners', { action: 'create', name, slug, username, password });
      closeNew(); showCred(name, username, password); drawAdmin();
    } catch (err) { newMsg(err.message); }
  });
});
// Delete a restaurant (admins). Two steps: a warning, then typing its address, since it can't be undone.
async function delRestaurant(x, btn) {
  const user = usernameOf(x.email);
  const ok = await ask('Delete ' + x.name + '?', 'This deletes its menu, page, tables, bills, orders and history, for good. Its table cards and QR codes stop working, and ' + ORDER_HOST + x.slug + ' becomes free for anyone to take.'
    + (user ? ' The owner’s login (username ' + user + ') is deleted too.' : ' The owner keeps their imprint account.'), 'Delete', true);
  if (!ok) return;
  const typed = await askText('Type ' + x.slug + ' to delete it', '', x.slug, 'Delete for good');
  if (typed === null) return;
  if (typed.trim().toLowerCase() !== x.slug) return ask('Not deleted', 'The address you typed didn’t match ' + x.slug + '.', 'OK', false, true);
  await spin(btn, async () => {
    try { await api('tappy-owners', { action: 'delete', slug: x.id, confirm: typed.trim() }); drawAdmin(); }
    catch (err) { ask('Couldn’t delete it', err.message || 'Please try again.', 'OK', false, true); }
  });
}
let pwFor = null;
function openPw(x) {
  pwFor = x; $('pw-who').textContent = x.name + ' · username ' + usernameOf(x.email);
  $('pw-in').value = newPassword(); $('pw-msg').hidden = true; $('pw-bg').classList.add('open');
}
$('pw-gen').onclick = () => { $('pw-in').value = newPassword(); };
const closePw = () => $('pw-bg').classList.remove('open');
$('pw-no').onclick = closePw;
$('pw-bg').addEventListener('click', (e) => { if (e.target === $('pw-bg')) closePw(); });
$('pw-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const password = $('pw-in').value, m = (t) => { $('pw-msg').textContent = t; $('pw-msg').hidden = false; };
  if (password.length < 8) return m('Use a password of at least 8 characters.');
  await spin($('pw-go'), async () => {
    try { await api('tappy-owners', { action: 'password', slug: pwFor.id, password }); closePw(); showCred(pwFor.name, usernameOf(pwFor.email), password); }
    catch (err) { m(err.message); }
  });
});
let credText = '';
function showCred(name, username, password) {
  const site = location.hostname.endsWith('localhost') ? location.origin + '/tappy-order/' : 'https://tappy.fyi/order';
  credText = `${name} on tappy\nSign in at ${site}\nUsername: ${username}\nPassword: ${password}`;
  $('cred-box').innerHTML = `<span>Sign in at</span><b>${esc(site.replace(/^https?:\/\//, ''))}</b><span>Username</span><b>${esc(username)}</b><span>Password</span><b>${esc(password)}</b>`;
  $('cred-copy').textContent = 'Copy'; $('cred-bg').classList.add('open');
}
$('cred-copy').onclick = async () => { try { await navigator.clipboard.writeText(credText); $('cred-copy').textContent = 'Copied'; } catch (_) {} };
$('cred-ok').onclick = () => $('cred-bg').classList.remove('open');

/* ---------- page ---------- */
// The restaurant's page is built in the imprint page editor (restaurant mode); this tab shows it and links there.
function drawPage() {
  const url = restaurantUrl(r.slug);
  $('pg-edit').href = pageEditorUrl(r.id);
  $('pg-view').href = url;
  $('pg-addr').textContent = ORDER_HOST + r.slug;
  if ($('pg-frame').dataset.src !== url) { $('pg-frame').dataset.src = url; $('pg-frame').src = url; }
  else $('pg-frame').contentWindow?.location.reload(); // pick up changes made in the editor
}

/* ---------- menu ---------- */
function drawMenu() {
  const box = $('p-menu');
  if (!r.menu.length) {
    box.innerHTML = '<div class="panel empty"><h3>Add your menu</h3><p class="muted">Start with a section, like Starters or Coffee, then add dishes to it.</p><button class="primary" type="button" id="add-cat" style="width:auto;padding:0 28px">Add a section</button></div>';
    $('add-cat').onclick = addCat; return;
  }
  box.innerHTML = r.menu.map((c, ci) => `<div class="cat" data-c="${ci}">
      <div class="cat-h"><h3>${esc(c.name)}</h3>
        <button class="icon-btn sm" type="button" data-a="cup" aria-label="Move section up"${ci ? '' : ' disabled'}>${ICON.up}</button>
        <button class="icon-btn sm" type="button" data-a="cdown" aria-label="Move section down"${ci < r.menu.length - 1 ? '' : ' disabled'}>${ICON.down}</button>
        <button class="icon-btn sm" type="button" data-a="cname" aria-label="Rename section">${ICON.edit}</button>
        <button class="icon-btn sm" type="button" data-a="cdel" aria-label="Delete section">${ICON.del}</button></div>
      <div class="group">${c.items.map((it, ii) => `<div class="row item${it.available ? '' : ' off'}" data-i="${ii}" role="button" tabindex="0">
          <div class="nm">${it.img ? '<img class="dthumb" src="' + esc(it.img) + '" alt="" loading="lazy">' : ''}${foodMark(it.type)}<div><b>${esc(it.name)}</b>${it.desc ? '<small>' + esc(it.desc) + '</small>' : ''}</div></div>
          <div class="pr">${it.available ? '' : '<span class="sold">Sold out · </span>'}${rupees(it.price)}</div></div>`).join('')}
        <button class="row add-row" type="button" data-a="iadd">+ Add item</button></div></div>`).join('')
    + '<button class="ghost" type="button" id="add-cat">Add a section</button>';
  $('add-cat').onclick = addCat;
}
$('p-menu').addEventListener('click', async (e) => {
  const cat = e.target.closest('[data-c]'); if (!cat) return;
  const ci = +cat.dataset.c, c = r.menu[ci];
  const a = e.target.closest('[data-a]')?.dataset.a, row = e.target.closest('[data-i]');
  if (a === 'iadd') return openItem(ci, -1);
  if (row && !a) return openItem(ci, +row.dataset.i);
  const menu = r.menu.slice();
  if (a === 'cup' && ci > 0) [menu[ci - 1], menu[ci]] = [menu[ci], menu[ci - 1]];
  else if (a === 'cdown' && ci < menu.length - 1) [menu[ci + 1], menu[ci]] = [menu[ci], menu[ci + 1]];
  else if (a === 'cname') { const n = await askText('Rename section', c.name, 'e.g. Starters'); if (!n) return; menu[ci] = { ...c, name: n.slice(0, 60) }; log('menu', 'Renamed section ' + c.name + ' to ' + menu[ci].name); }
  else if (a === 'cdel') {
    if (!(await ask('Delete ' + c.name + '?', c.items.length ? 'Its ' + c.items.length + ' item' + (c.items.length > 1 ? 's' : '') + ' will be deleted too.' : '', 'Delete', true))) return;
    menu.splice(ci, 1); log('menu', 'Deleted section ' + c.name + (c.items.length ? ' and its ' + c.items.length + ' item' + (c.items.length > 1 ? 's' : '') : ''));
  } else return;
  save({ menu }); drawMenu();
});
$('p-menu').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.item')) e.target.click(); });
async function addCat() {
  const n = await askText('New section', '', 'e.g. Starters, Mains, Coffee', 'Add');
  if (!n) return;
  save({ menu: [...r.menu, { id: newId(), name: n.slice(0, 60), items: [] }] }); drawMenu();
  log('menu', 'Added section ' + n.slice(0, 60));
}

// Add / edit one dish.
let editing = null; // [section index, item index or -1]
let itemImg = ''; // the dish's photo (a pages/ upload), '' for none
const drawPhoto = () => {
  $('i-th').style.backgroundImage = itemImg ? 'url(' + JSON.stringify(itemImg) + ')' : '';
  $('i-up').textContent = itemImg ? 'Change' : 'Upload'; $('i-rm').hidden = !itemImg; $('i-perr').hidden = true;
};
// A dish photo: cropped square, shrunk to 800px, uploaded with the person's other page pictures.
$('i-up').onclick = () => {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    const err = (t) => { $('i-perr').textContent = t; $('i-perr').hidden = false; };
    try {
      const bmp = await createImageBitmap(f).catch(() => null);
      if (!bmp) return err('That file isn’t an image we can read.');
      const a = await cropPhoto(bmp, { ratio: 1, title: 'Crop dish photo' }); if (!a) return;
      $('i-up').disabled = true; $('i-up').textContent = 'Uploading…';
      const s = Math.min(1, 800 / a.w), c = document.createElement('canvas'); c.width = Math.round(a.w * s); c.height = Math.round(a.h * s);
      c.getContext('2d').drawImage(bmp, a.x, a.y, a.w, a.h, 0, 0, c.width, c.height);
      let blob = await new Promise((ok) => c.toBlob(ok, 'image/webp', 0.85));
      if (!blob || blob.type !== 'image/webp') blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.86));
      const r2 = ref(storage, 'pages/' + user.uid + '/' + Date.now().toString(36) + newId() + (blob.type === 'image/webp' ? '.webp' : '.jpg'));
      await uploadBytes(r2, blob, { contentType: blob.type, cacheControl: 'public, max-age=31536000, immutable' });
      itemImg = await getDownloadURL(r2); drawPhoto();
    } catch (e) { console.error(e); err('Upload failed. Please try again.'); }
    finally { $('i-up').disabled = false; if (!itemImg) $('i-up').textContent = 'Upload'; }
  };
  inp.click();
};
$('i-rm').onclick = () => { itemImg = ''; drawPhoto(); };
let itemType = 'veg';
function drawType() {
  $('i-type').innerHTML = FOOD_TYPES.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === itemType}">${l}</button>`).join('');
}
$('i-type').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { itemType = b.dataset.v; drawType(); } });
$('i-avail').onclick = () => $('i-avail').setAttribute('aria-checked', String($('i-avail').getAttribute('aria-checked') !== 'true'));
function openItem(ci, ii) {
  editing = [ci, ii];
  const it = ii >= 0 ? r.menu[ci].items[ii] : { name: '', desc: '', price: NaN, type: 'veg', available: true };
  $('item-title').textContent = ii >= 0 ? 'Edit item' : 'Add to ' + r.menu[ci].name;
  $('i-name').value = it.name; $('i-desc').value = it.desc || ''; $('i-price').value = Number.isFinite(it.price) ? plain(it.price) : '';
  itemType = it.type || ''; drawType();
  $('i-avail').setAttribute('aria-checked', String(it.available !== false));
  itemImg = it.img || ''; drawPhoto();
  $('i-del').hidden = ii < 0; $('item-msg').hidden = true;
  $('item-bg').classList.add('open'); $('i-name').focus();
}
const closeItem = () => $('item-bg').classList.remove('open');
$('item-bg').addEventListener('click', (e) => { if (e.target === $('item-bg')) closeItem(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('item-bg').classList.contains('open') && !$('ask').classList.contains('open')) closeItem(); });
$('item-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('i-name').value.trim(), price = toPaise($('i-price').value);
  const msg = (t) => { $('item-msg').textContent = t; $('item-msg').hidden = false; };
  if (!name) return msg('Enter the item’s name.');
  if (!Number.isFinite(price) || price < 0 || price > 10000000) return msg('Enter a price, like 180 or 149.50.');
  const [ci, ii] = editing;
  const menu = r.menu.map((c) => ({ ...c, items: c.items.slice() }));
  const it = { id: ii >= 0 ? menu[ci].items[ii].id : newId(), name: name.slice(0, 80), desc: $('i-desc').value.trim().slice(0, 160), price, type: itemType, available: $('i-avail').getAttribute('aria-checked') === 'true', ...(itemImg ? { img: itemImg } : {}) };
  const was = ii >= 0 ? menu[ci].items[ii] : null;
  if (ii >= 0) menu[ci].items[ii] = it; else menu[ci].items.push(it);
  save({ menu }); closeItem(); drawMenu();
  if (!was) log('menu', 'Added ' + it.name + ' (' + rupees(it.price) + ') to ' + menu[ci].name);
  else {
    const what = [];
    if (was.available !== false && !it.available) what.push('marked sold out');
    if (was.available === false && it.available) what.push('back on the menu');
    if (was.price !== it.price) what.push('price ' + rupees(was.price) + ' → ' + rupees(it.price));
    if (was.name !== it.name) what.push('renamed from ' + was.name);
    if (!what.length) what.push('edited');
    log('menu', it.name + ': ' + what.join(', '));
  }
});
$('i-del').addEventListener('click', async () => {
  const [ci, ii] = editing;
  if (!(await ask('Delete ' + r.menu[ci].items[ii].name + '?', '', 'Delete', true))) return;
  const menu = r.menu.map((c) => ({ ...c, items: c.items.slice() }));
  const gone = menu[ci].items.splice(ii, 1)[0];
  save({ menu }); closeItem(); drawMenu();
  log('menu', 'Deleted ' + gone.name);
});

/* ---------- tables ---------- */
async function loadTables() {
  const snap = await getDocs(collection(db, 'restaurants', r.id, 'tables'));
  tables = snap.docs.map((d) => ({ code: d.id, ...d.data() })).sort((a, b) => a.n - b.n);
}
function drawTables() {
  const box = $('p-tables');
  const head = `<div class="head-acts"><p class="note">Each table gets its own link. Write it to the table’s NFC card with the imprint app, or print its QR code.</p>
    <button class="primary" type="button" id="add-tbl" style="width:auto;padding:0 22px;flex:none">Add table</button></div>`;
  if (!tables.length) { box.innerHTML = head + '<div class="panel empty"><p class="muted" style="margin:0">No tables yet.</p></div>'; }
  else box.innerHTML = head + '<div class="group">' + tables.map((t, i) => `<div class="row tbl" data-t="${i}">
      <div class="nm"><b>${esc(t.name)}</b><small>${esc(tableUrl(r.slug, t.code).replace(/^https:\/\//, ''))}</small></div>
      <div class="tbl-acts"><button class="ghost sm" type="button" data-a="copy">Copy link</button><button class="ghost sm" type="button" data-a="qr">QR</button>
        <button class="icon-btn sm" type="button" data-a="name" aria-label="Rename">${ICON.edit}</button><button class="icon-btn sm" type="button" data-a="del" aria-label="Delete">${ICON.del}</button></div></div>`).join('') + '</div>';
  $('add-tbl').onclick = () => spin($('add-tbl'), addTable);
}
async function addTable() {
  const n = tables.length ? Math.max(...tables.map((t) => t.n)) + 1 : 1;
  for (let tries = 0; tries < 3; tries++) {
    const code = randomCode(6);
    try {
      await setDoc(doc(db, 'restaurants', r.id, 'tables', code), { name: 'Table ' + n, n, session: null, createdAt: serverTimestamp() });
      tables.push({ code, name: 'Table ' + n, n, session: null }); drawTables(); log('tables', 'Added Table ' + n, 'Table ' + n); return;
    } catch (e) { console.error(e); } // a code clash (very unlikely) fails the create rule: try a new code
  }
  ask('Couldn’t add a table', 'Please try again.', 'OK', false, true);
}
$('p-tables').addEventListener('click', async (e) => {
  const a = e.target.closest('[data-a]'), row = e.target.closest('[data-t]'); if (!a || !row) return;
  const t = tables[+row.dataset.t], url = tableUrl(r.slug, t.code);
  if (a.dataset.a === 'copy') { try { await navigator.clipboard.writeText(url); a.textContent = 'Copied'; setTimeout(() => { a.textContent = 'Copy link'; }, 1500); } catch (_) {} }
  else if (a.dataset.a === 'qr') downloadQr(url, r.slug + '-' + t.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
  else if (a.dataset.a === 'name') {
    const n = await askText('Rename table', t.name, 'e.g. Table 4, Window, Patio 2'); if (!n) return;
    log('tables', 'Renamed ' + t.name + ' to ' + n.slice(0, 40), n.slice(0, 40));
    t.name = n.slice(0, 40);
    await updateDoc(doc(db, 'restaurants', r.id, 'tables', t.code), { name: t.name, n: t.n }).catch((err) => console.error(err));
    drawTables();
  } else if (a.dataset.a === 'del') {
    if (!(await ask('Delete ' + t.name + '?', 'Its link and QR code stop working. A card with this link would need rewriting.', 'Delete', true))) return;
    await deleteDoc(doc(db, 'restaurants', r.id, 'tables', t.code)).catch((err) => console.error(err));
    tables = tables.filter((x) => x !== t); drawTables(); log('tables', 'Deleted ' + t.name, t.name);
  }
});

/* ---------- settings ---------- */
// The address a new name gets: its own address, or the next free number. r.slug if unchanged; null if the name can't
// make an address; undefined if the check failed.
const newAddress = (nm) => slugify(nm) === r.slug ? Promise.resolve(r.slug) : freeAddress(slugify(nm), r.id).catch(() => undefined);
function drawSettings() {
  const ch = r.charges || [];
  // A sample bill, so the restaurant sees exactly what customers will see.
  const sample = computeBill([{ status: 'accepted', lines: [{ id: 'a', name: 'Food on a sample bill', price: 100000, qty: 1 }] }], ch);
  $('p-settings').innerHTML = `<form id="set-form" class="stack fields" novalidate style="max-width:460px">
      <div class="f"><label for="s-name">Restaurant name</label><input class="input" id="s-name" maxlength="80" value="${esc(r.name)}" /></div>
      <div class="f"><label for="s-gst">GSTIN <span class="opt">(optional, shown on the bill)</span></label><input class="input" id="s-gst" maxlength="15" value="${esc(r.gstin || '')}" placeholder="e.g. 27ABCDE1234F1Z5" autocapitalize="characters" spellcheck="false" /></div>
      <div class="f"><label>Address</label><p class="muted"><span id="s-addr">${esc(ORDER_HOST + r.slug)}</span> · follows the name. Old links, table cards and QR codes keep working.</p><p class="note addr-st" id="s-st" aria-live="polite" hidden></p></div>
      <p class="err" id="set-msg" role="alert" hidden></p>
      <button class="primary" type="submit" style="width:auto;padding:0 28px;align-self:flex-start">Save</button></form>
    <p class="set-h">Charges on the bill</p>
    <p class="note" style="margin:0 4px 12px;max-width:560px">Taxes and charges added to every bill, in this order. For GST at 5%, add CGST 2.5% and SGST 2.5%. In India a service charge can’t be compulsory, so mark it optional.</p>
    ${ch.length ? '<div class="group">' + ch.map((c, i) => `<div class="row chg${c.on ? '' : ' off'}" data-g="${i}">
        <div class="nm"><b>${esc(c.name)}${c.optional ? ' <span class="muted" style="font-size:13px">· optional</span>' : ''}</b><small>${esc(chargeLabel(c))}</small></div>
        <div class="chg-acts">
          <button class="icon-btn sm" type="button" data-a="up" aria-label="Move up"${i ? '' : ' disabled'}>${ICON.up}</button>
          <button class="icon-btn sm" type="button" data-a="edit" aria-label="Edit">${ICON.edit}</button>
          <button class="switch" type="button" role="switch" data-a="on" aria-checked="${!!c.on}" aria-label="Add to bills"></button></div></div>`).join('') + '</div>' : ''}
    <button class="ghost" type="button" id="add-chg" style="margin-top:12px">Add a charge</button>
    ${ch.some((c) => c.on) ? '<div class="panel preview" style="max-width:460px"><p class="note">On a ₹1,000 bill:</p>' + billHtml(sample, { items: false }) + '</div>' : ''}`;
  // Live: the address the new name will get.
  let st = 0, sq = 0;
  $('s-name').oninput = () => {
    clearTimeout(st); const my = ++sq, nm = $('s-name').value.trim().slice(0, 80), out = $('s-st');
    if (!nm || nm === r.name || slugify(nm) === r.slug) { out.hidden = true; return; }
    out.className = 'note addr-st'; out.textContent = 'Checking the address…'; out.hidden = false;
    st = setTimeout(async () => {
      const a = await newAddress(nm); if (my !== sq) return;
      if (a === undefined) out.textContent = 'Couldn’t check the address. Check your connection.';
      else if (!a) out.textContent = 'This name can’t be made into an address, so it will stay ' + ORDER_HOST + r.slug + '.';
      else { out.className = 'note addr-st ok'; out.textContent = 'New address when you save: ' + ORDER_HOST + a + (a !== slugify(nm) ? ' (' + slugify(nm) + ' is taken)' : ''); }
    }, 350);
  };
  $('set-form').onsubmit = async (e) => {
    e.preventDefault();
    const name = $('s-name').value.trim(), gstin = $('s-gst').value.trim().toUpperCase();
    const m = (t) => { $('set-msg').textContent = t; $('set-msg').hidden = false; };
    if (!name) return m('Enter a name.');
    if (gstin && !/^[0-9]{2}[A-Z0-9]{13}$/.test(gstin)) return m('A GSTIN has 15 letters and numbers, like 27ABCDE1234F1Z5.');
    const nm = name.slice(0, 80), what = [nm !== r.name && 'name to ' + nm, gstin !== (r.gstin || '') && (gstin ? 'GSTIN to ' + gstin : 'removed the GSTIN')].filter(Boolean);
    let note = '';
    await spin(e.target.querySelector('[type=submit]'), async () => {
      // A new name brings a new address, if it's free. The old one keeps working (it forwards to the new one).
      // Taken by another restaurant: the next free number (blue-door-2).
      let addr = null;
      const want = nm !== r.name ? await newAddress(nm) : r.slug; // only a new name moves the address
      if (want === undefined) note = 'Couldn’t check the address, so it stays ' + ORDER_HOST + r.slug + '.';
      else if (want === null) note = 'The name can’t be made into an address, so it stays ' + ORDER_HOST + r.slug + '.';
      else if (want && want !== r.slug) addr = { slug: want, claim: (await addressOwner(want)) !== r.id };
      if (!addr) return save({ name: nm, gstin });
      await saving;
      const b = writeBatch(db);
      if (addr.claim) b.set(doc(db, 'restaurantSlugs', addr.slug), { rid: r.id, at: serverTimestamp() });
      b.update(doc(db, 'restaurants', r.id), { name: nm, gstin, slug: addr.slug, updatedAt: serverTimestamp() });
      await b.commit();
      Object.assign(r, { name: nm, gstin, slug: addr.slug });
      what.push('address to ' + ORDER_HOST + addr.slug);
    }).catch((err) => { console.error(err); note = 'Couldn’t save. Please try again.'; });
    if (what.length) log('settings', 'Changed ' + what.join(' and '));
    drawDash();
    if (note) { $('set-msg').textContent = note; $('set-msg').hidden = false; }
  };
  $('add-chg').onclick = () => openCharge(-1);
}
$('p-settings').addEventListener('click', (e) => {
  const a = e.target.closest('[data-a]'), row = e.target.closest('[data-g]'); if (!a || !row) return;
  const i = +row.dataset.g, ch = (r.charges || []).map((c) => ({ ...c }));
  if (a.dataset.a === 'on') { ch[i].on = !ch[i].on; save({ charges: ch }); drawSettings(); log('settings', (ch[i].on ? 'Turned on ' : 'Turned off ') + ch[i].name + ' (' + chargeLabel(ch[i]) + ')'); }
  else if (a.dataset.a === 'up' && i > 0) { [ch[i - 1], ch[i]] = [ch[i], ch[i - 1]]; save({ charges: ch }); drawSettings(); }
  else if (a.dataset.a === 'edit') openCharge(i);
});
// Add / edit one charge.
let chgAt = -1, chgKind = 'pct', chgBase = 'food';
const drawSegs = () => {
  document.querySelectorAll('#g-kind button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === chgKind)));
  document.querySelectorAll('#g-base button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === chgBase)));
  $('g-unit').textContent = chgKind === 'pct' ? '%' : '₹'; $('g-val-l').textContent = chgKind === 'pct' ? 'Percentage' : 'Amount';
  $('g-base-f').hidden = chgKind !== 'pct';
};
$('g-kind').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { chgKind = b.dataset.v; drawSegs(); } });
$('g-base').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { chgBase = b.dataset.v; drawSegs(); } });
$('g-opt').onclick = () => $('g-opt').setAttribute('aria-checked', String($('g-opt').getAttribute('aria-checked') !== 'true'));
function openCharge(i) {
  chgAt = i;
  const c = i >= 0 ? r.charges[i] : { name: '', kind: 'pct', value: NaN, base: 'food', optional: false };
  $('chg-title').textContent = i >= 0 ? 'Edit charge' : 'Add a charge';
  $('g-name').value = c.name; chgKind = c.kind; chgBase = c.base || 'food';
  $('g-val').value = Number.isFinite(c.value) ? (c.kind === 'pct' ? String(c.value) : plain(c.value)) : '';
  $('g-opt').setAttribute('aria-checked', String(!!c.optional));
  $('g-del').hidden = i < 0; $('chg-msg').hidden = true; drawSegs();
  $('chg-bg').classList.add('open'); $('g-name').focus();
}
const closeCharge = () => $('chg-bg').classList.remove('open');
$('chg-bg').addEventListener('click', (e) => { if (e.target === $('chg-bg')) closeCharge(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('chg-bg').classList.contains('open') && !$('ask').classList.contains('open')) closeCharge(); });
$('chg-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const msg = (t) => { $('chg-msg').textContent = t; $('chg-msg').hidden = false; };
  const name = $('g-name').value.trim();
  if (!name) return msg('Enter the name shown on the bill.');
  let value;
  if (chgKind === 'pct') {
    value = Math.round(parseFloat($('g-val').value) * 100) / 100;
    if (!(value > 0 && value <= 100)) return msg('Enter a percentage between 0 and 100, like 2.5.');
  } else {
    value = toPaise($('g-val').value);
    if (!(value > 0 && value <= 1000000)) return msg('Enter an amount, like 20 or 49.50.');
  }
  const ch = (r.charges || []).map((c) => ({ ...c }));
  if (chgAt < 0 && ch.length >= 10) return msg('You can have up to 10 charges.');
  const c = { id: chgAt >= 0 ? ch[chgAt].id : newId(), name: name.slice(0, 40), kind: chgKind, value, base: chgKind === 'pct' ? chgBase : 'food', optional: $('g-opt').getAttribute('aria-checked') === 'true', on: chgAt >= 0 ? ch[chgAt].on : true };
  if (chgAt >= 0) ch[chgAt] = c; else ch.push(c);
  log('settings', (chgAt >= 0 ? 'Edited charge ' : 'Added charge ') + c.name + ' (' + chargeLabel(c) + ')');
  save({ charges: ch }); closeCharge(); drawSettings();
});
$('g-del').addEventListener('click', async () => {
  if (!(await ask('Delete ' + r.charges[chgAt].name + '?', 'It won’t be added to bills any more.', 'Delete', true))) return;
  log('settings', 'Deleted charge ' + r.charges[chgAt].name);
  save({ charges: r.charges.filter((_, i) => i !== chgAt) }); closeCharge(); drawSettings();
});

/* ---------- orders (live) ---------- */
// Open bills (sessions) and their orders, kept up to date with live listeners. Each open session gets its own
// listener on its orders, so no extra database indexes are needed.
const IDLE = 3 * 3600e3; // a bill idle this long clears itself
const sessions = new Map(); // sid -> session data
const orders = new Map(); // sid -> [orders]
const subs = new Map(); // sid -> unsubscribe
let firstLoad = true, seen = new Set();
const ms = (t) => (t && t.toMillis ? t.toMillis() : Date.now()); // pending server times count as now
function listen() {
  onSnapshot(doc(db, 'restaurants', r.id), (s) => { if (s.exists()) { const d = s.data(); r.open = d.open; if (pane === 'orders') drawOrders(); } });
  onSnapshot(query(collection(db, 'restaurants', r.id, 'sessions'), where('status', '==', 'open')), (snap) => {
    const live = new Set();
    snap.docs.forEach((d) => {
      const before = sessions.get(d.id);
      if (before && !before.billAt && d.data().billAt) ding(); // a table asked for the bill
      live.add(d.id); sessions.set(d.id, d.data());
      if (!subs.has(d.id)) subs.set(d.id, onSnapshot(collection(db, 'restaurants', r.id, 'sessions', d.id, 'tableOrders'), (os) => {
        orders.set(d.id, os.docs.map((o) => ({ id: o.id, ...o.data() })).sort((a, b) => ms(a.createdAt) - ms(b.createdAt)));
        changedOrders();
      }));
    });
    for (const sid of [...sessions.keys()]) if (!live.has(sid)) { sessions.delete(sid); orders.delete(sid); subs.get(sid)?.(); subs.delete(sid); }
    changedOrders();
    autoClear();
  });
  setInterval(() => { autoClear(); if (pane === 'orders') drawOrders(); }, 30e3); // keeps "5 min ago" fresh
}
function changedOrders() {
  const fresh = [];
  for (const list of orders.values()) for (const o of list) if (o.status === 'new' && !seen.has(o.id)) { seen.add(o.id); fresh.push(o); }
  if (fresh.length && !firstLoad) ding();
  if (orders.size === sessions.size) firstLoad = false;
  const n = [...orders.values()].flat().filter((o) => o.status === 'new').length;
  $('new-n').textContent = n || '';
  document.title = (n ? '(' + n + ') ' : '') + 'Table ordering · tappy';
  if (pane === 'orders') drawOrders();
}
// A short two-note chime. Browsers only play sound after the page has been clicked once, so the switch row says so.
let audio;
addEventListener('pointerdown', () => { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume?.(); }, { once: false });
function ding() {
  if (!audio) return;
  const t = audio.currentTime;
  [[880, 0], [1320, 0.16]].forEach(([f, d]) => {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = f; o.type = 'sine'; o.connect(g); g.connect(audio.destination);
    g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(0.3, t + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.35);
    o.start(t + d); o.stop(t + d + 0.4);
  });
}
// Bills idle for 3 hours close themselves (customers can also start a new one after that, see firestore.rules).
async function autoClear() {
  for (const [sid, s] of sessions) {
    if (Date.now() - ms(s.lastAt) < IDLE) continue;
    const pending = (orders.get(sid) || []).some((o) => o.status === 'new');
    if (pending) continue; // never drop an order nobody has looked at
    await closeSession(sid, s, 'auto').catch((e) => console.error(e));
  }
}
// by: 'staff' (Paid, clear table) or 'auto' (idle for 3 hours). Admins show as Admin in History (from the log's uid).
async function closeSession(sid, s, by = 'staff') {
  const b = writeBatch(db);
  b.update(doc(db, 'restaurants', r.id, 'sessions', sid), { status: 'closed', closedAt: serverTimestamp(), closedBy: by });
  // Only free the table if it still points at this bill (customers may have started a newer one after the auto-clear).
  const tref = doc(db, 'restaurants', r.id, 'tables', s.table), ts = await getDoc(tref);
  if (ts.exists() && ts.data().session === sid) b.update(tref, { session: null });
  await b.commit();
  const bill = computeBill(orders.get(sid) || [], r.charges);
  log('clear', (by === 'auto' ? 'Cleared automatically after 3 hours with no activity' : 'Marked paid and cleared') + (bill.total ? ' · bill ' + rupees(bill.total) : ''), s.tableName);
}

// Finds a dish on the current menu by id.
const dish = (id) => { for (const c of r.menu) for (const it of c.items) if (it.id === id) return it; return null; };
const qtyOk = (q) => Math.max(1, Math.min(20, Math.floor(+q || 1)));
// What an order holds: the accepted snapshot (lines) if there is one, otherwise the live menu.
function linesOf(o) {
  if (o.lines) return o.lines;
  return (o.items || []).map((i) => { const d = dish(i.id); return d ? { id: i.id, name: d.name, price: d.price, qty: qtyOk(i.qty), ok: d.available !== false } : { id: i.id, name: 'No longer on the menu', price: 0, qty: qtyOk(i.qty), gone: true }; });
}
const ago = (t) => { const m = Math.round((Date.now() - ms(t)) / 60e3); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min ago'; };
const LABEL = { new: 'New', accepted: 'Accepted', served: 'Served', cancelled: 'Cancelled' };
const linesHtml = (ls) => '<ul class="lines">' + ls.map((l) => `<li class="${l.gone || l.ok === false ? 'gone' : ''}"><span>${l.qty} × ${esc(l.name)}${l.ok === false ? ' (sold out)' : ''}</span><span>${l.gone ? '' : rupees(l.price * l.qty)}</span></li>`).join('') + '</ul>';

function drawOrders() {
  const box = $('p-orders');
  const open = [...sessions.entries()].sort((a, b) => ms(a[1].openedAt) - ms(b[1].openedAt));
  const fresh = [];
  for (const [sid, s] of open) for (const o of orders.get(sid) || []) if (o.status === 'new') fresh.push({ o, s, sid });
  fresh.sort((a, b) => ms(a.o.createdAt) - ms(b.o.createdAt));
  let h = `<div class="live panel"><div><b>${r.open ? 'Taking orders' : 'Not taking orders'}</b><p class="note">${r.open ? 'Customers can order from their tables. Keep this page open to hear new orders.' : 'Customers can see the menu but can’t order. Turn this on when you open.'}</p></div>
    <button class="switch" type="button" role="switch" id="open-sw" aria-checked="${!!r.open}" aria-label="Taking orders"></button></div>`;
  h += '<p class="o-h">New orders</p>';
  h += fresh.length ? '<div class="o-list">' + fresh.map(({ o, s, sid }) => {
    const ls = linesOf(o), okLines = ls.filter((l) => !l.gone && l.ok !== false);
    return `<div class="ocard fresh" data-s="${sid}" data-o="${o.id}"><div class="top"><b>${esc(s.tableName)}</b><span>${ago(o.createdAt)}</span></div>${linesHtml(ls)}
      ${o.note ? '<p class="onote">“' + esc(o.note) + '”</p>' : ''}
      <div class="oacts"><button class="ghost danger" type="button" data-a="cancel">Cancel</button><button class="primary" type="button" data-a="accept"${okLines.length ? '' : ' disabled'}>Accept · ${rupees(okLines.reduce((n, l) => n + l.price * l.qty, 0))}</button></div></div>`;
  }).join('') + '</div>' : '<div class="panel empty" style="padding:24px"><p class="muted" style="margin:0">No new orders.</p></div>';
  const busyTables = open.filter(([sid]) => (orders.get(sid) || []).some((o) => o.status !== 'new')).sort((a, b) => (b[1].billAt ? 1 : 0) - (a[1].billAt ? 1 : 0));
  h += '<p class="o-h">Open tables</p>';
  h += busyTables.length ? '<div class="o-list">' + busyTables.map(([sid, s]) => {
    const list = (orders.get(sid) || []).filter((o) => o.status !== 'new');
    return `<div class="ocard${s.billAt ? ' billreq' : ''}" data-s="${sid}"><div class="top"><b>${esc(s.tableName)}</b><span>${s.billAt ? '<span class="st-pill bill">Bill requested</span> ' : ''}open ${ago(s.openedAt).replace(' ago', '')}</span></div>`
      + list.map((o) => `<div class="sub-o" data-o="${o.id}"><div class="st"><span class="st-pill ${o.status}">${LABEL[o.status]}</span><span>${ago(o.createdAt)}${o.status === 'accepted' ? ' · <button class="ghost sm" type="button" data-a="served">Served</button>' : ''}</span></div>${linesHtml(linesOf(o))}${o.note ? '<p class="onote">“' + esc(o.note) + '”</p>' : ''}</div>`).join('')
      + `<div>${billHtml(computeBill(orders.get(sid) || [], r.charges), { items: false })}</div>`
      + (s.billAt ? '<button class="ghost wide" type="button" data-a="reopen">Let them order again</button>' : '')
      + '<button class="ghost wide" type="button" data-a="clear">Paid, clear table</button></div>';
  }).join('') + '</div>' : '<div class="panel empty" style="padding:24px"><p class="muted" style="margin:0">No tables are open.</p></div>';
  box.innerHTML = h;
  $('open-sw').onclick = () => { const on = !r.open; save({ open: on }); drawOrders(); log('open', on ? 'Started taking orders' : 'Stopped taking orders'); };
}
$('p-orders').addEventListener('click', async (e) => {
  const a = e.target.closest('[data-a]'); if (!a) return;
  const card = e.target.closest('[data-s]'), sid = card?.dataset.s, s = sessions.get(sid);
  const oid = e.target.closest('[data-o]')?.dataset.o, o = (orders.get(sid) || []).find((x) => x.id === oid);
  const ref = oid && doc(db, 'restaurants', r.id, 'sessions', sid, 'tableOrders', oid);
  try {
    if (a.dataset.a === 'accept' && o) {
      const lines = linesOf(o).filter((l) => !l.gone && l.ok !== false).map(({ id, name, price, qty }) => ({ id, name, price, qty }));
      const total = lines.reduce((n, l) => n + l.price * l.qty, 0), dropped = linesOf(o).length - lines.length;
      await spin(a, () => updateDoc(ref, { status: 'accepted', lines, total, acceptedAt: serverTimestamp() }));
      log('accept', 'Accepted ' + lines.map((l) => l.qty + ' × ' + l.name).join(', ') + ' · ' + rupees(total) + (dropped ? ' (' + dropped + ' sold-out item' + (dropped > 1 ? 's' : '') + ' left out)' : ''), s.tableName);
    } else if (a.dataset.a === 'cancel' && o) {
      if (!(await ask('Cancel this order?', 'The customer will see it as cancelled.', 'Cancel order', true))) return;
      await updateDoc(ref, { status: 'cancelled', cancelledAt: serverTimestamp() });
      log('cancel', 'Cancelled ' + linesOf(o).map((l) => l.qty + ' × ' + l.name).join(', '), s.tableName);
    } else if (a.dataset.a === 'served' && o) {
      await spin(a, () => updateDoc(ref, { status: 'served', servedAt: serverTimestamp() }));
      log('served', 'Served ' + linesOf(o).map((l) => l.qty + ' × ' + l.name).join(', '), s.tableName);
    } else if (a.dataset.a === 'reopen' && s) {
      await spin(a, () => updateDoc(doc(db, 'restaurants', r.id, 'sessions', sid), { billAt: null }));
      log('reopen', 'Let the table order again after asking for the bill', s.tableName);
    } else if (a.dataset.a === 'clear' && s) {
      const pending = (orders.get(sid) || []).some((x) => x.status === 'new');
      if (!(await ask('Clear ' + s.tableName + '?', (pending ? 'It still has a new order nobody has accepted. ' : '') + 'Mark it paid. The next people who tap the card start a fresh bill.', 'Paid, clear table'))) return;
      await closeSession(sid, s);
    }
  } catch (err) { console.error(err); ask('That didn’t work', 'Check your connection and try again.', 'OK', false, true); }
});
