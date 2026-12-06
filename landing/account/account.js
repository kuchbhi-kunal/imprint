// Account: sign in / create account (phone + password, or Google), then your orders.
import {
  SHOP_OPEN, auth, onUser, isMember, phoneOf, signUpWithPhone, signInWithPhone, signInWithGoogle, signOut, changePassword, db,
} from '/js/fb.js';
import { SUPPORT_EMAIL } from '/js/config.js';
import { money } from '/js/pricing.js';
import { collection, query, where, orderBy, getDocs } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { STATUS, orderThumb, fmtDate, fmtPhone } from '/js/orders-ui.js';

const C = window.ImprintCard;
const $ = (id) => document.getElementById(id);
const next = new URLSearchParams(location.search).get('next');
const safeNext = next && /^\/[a-z0-9/_-]*$/i.test(next) ? next : null;
let tab = 'in';
let forceAuth = false; // a guest who tapped "Create account"

if (SUPPORT_EMAIL) {
  $('forgot').innerHTML = `Forgot your password? Email <a class="link" href="mailto:${C.esc(SUPPORT_EMAIL)}">${C.esc(SUPPORT_EMAIL)}</a> with your number and we’ll reset it.`;
  $('forgot').hidden = false;
}

function setTab(t) {
  tab = t;
  document.querySelectorAll('#auth-tabs button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tab === t));
  const f = $('auth-form');
  f.elements.name.hidden = t !== 'up';
  f.elements.password.autocomplete = t === 'up' ? 'new-password' : 'current-password';
  f.elements.password.placeholder = t === 'up' ? 'Password (8+ characters)' : 'Password';
  $('auth-go').textContent = t === 'up' ? 'Create account' : 'Sign in';
  $('auth-title').textContent = t === 'up' ? 'Create account' : 'Sign in';
  $('forgot').style.display = t === 'up' ? 'none' : '';
  authMsg('');
}
$('auth-tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setTab(b.dataset.tab); });
const authMsg = (t) => { $('auth-msg').textContent = t || ''; $('auth-msg').hidden = !t; };

async function done() {
  if (safeNext) location.href = safeNext;
  else { forceAuth = false; show(auth.currentUser); }
}

$('auth-form').addEventListener('submit', async (e) => {
  e.preventDefault(); authMsg('');
  if (!SHOP_OPEN) { authMsg('Accounts open soon.'); return; }
  const f = e.target, btn = $('auth-go');
  btn.disabled = true;
  try {
    if (tab === 'up') {
      if (f.elements.name.value.trim().length < 2) throw new Error('Enter your name.');
      await signUpWithPhone(f.elements.name.value, f.elements.phone.value, f.elements.password.value);
    } else {
      await signInWithPhone(f.elements.phone.value, f.elements.password.value);
    }
    await done();
  } catch (err) { authMsg(err.message); } finally { btn.disabled = false; }
});

$('google').addEventListener('click', async () => {
  authMsg('');
  if (!SHOP_OPEN) { authMsg('Accounts open soon.'); return; }
  try { await signInWithGoogle(); await done(); } catch (err) { authMsg(err.message); }
});

$('signout').addEventListener('click', async () => { await signOut(); location.href = '/'; });
$('guest-create').addEventListener('click', () => { forceAuth = true; setTab('up'); show(window.__user); });

$('pw-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const m = $('pw-msg');
  try { await changePassword(e.target.elements.pw.value); e.target.reset(); m.className = 'ok note'; m.textContent = 'Password updated.'; }
  catch (err) { m.className = 'err'; m.textContent = err.message; }
  m.hidden = false;
});

async function loadOrders(u) {
  const box = $('orders');
  box.innerHTML = '<p class="muted">Loading orders…</p>';
  try {
    const snap = await getDocs(query(collection(db, 'orders'), where('uid', '==', u.uid), orderBy('createdAt', 'desc')));
    const list = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((o) => o.status !== 'pending_payment');
    if (!list.length) { box.innerHTML = '<p class="muted">No orders yet. <a class="link" href="/#design">Design a card</a></p>'; return list; }
    box.innerHTML = '';
    for (const o of list) {
      const cards = o.items.reduce((n, i) => n + i.qty, 0);
      const a = document.createElement('a');
      a.className = 'order'; a.href = '/order/?id=' + encodeURIComponent(o.id);
      a.innerHTML = `<div class="thumb"></div>
        <div><h3>${C.esc(o.id)}</h3><p class="note">${fmtDate(o.createdAt)} · ${cards} card${cards > 1 ? 's' : ''}</p>
        ${o.tracking?.number ? `<p class="note">Tracking: ${C.esc(o.tracking.carrier || '')} ${C.esc(o.tracking.number)}</p>` : ''}</div>
        <div class="order-right"><span class="pill ${o.status}">${STATUS[o.status] || o.status}</span><span>${money(o.amounts.total)}</span></div>`;
      orderThumb(o).then((t) => a.querySelector('.thumb').appendChild(t));
      box.appendChild(a);
    }
    return list;
  } catch (err) {
    console.error(err);
    box.innerHTML = '<p class="err">Couldn’t load your orders. Please refresh.</p>';
    return [];
  }
}

async function show(u) {
  window.__user = u;
  $('loading').hidden = true;
  const member = isMember(u);
  const guestWithOrders = u && u.isAnonymous && !forceAuth;
  $('auth').hidden = member || guestWithOrders;
  $('acct').hidden = !(member || guestWithOrders);
  if (!member && !guestWithOrders) {
    $('auth-sub').textContent = forceAuth ? 'Your guest orders move into your new account.' : 'Track orders and check out faster.';
    return;
  }
  $('acct-name').textContent = member ? (u.displayName || 'Your account') : 'Guest orders';
  $('acct-id').textContent = member ? (fmtPhone(phoneOf(u)) || u.email || '') : 'Orders placed on this device';
  $('pw-panel').hidden = !member || !phoneOf(u);
  $('signout').hidden = !member;
  const list = await loadOrders(u);
  $('guest-box').hidden = member || !list.length;
  if (!member && !list.length) { forceAuth = true; show(u); } // a guest with nothing to show: just offer sign-in
}

setTab('in');
if (!SHOP_OPEN) show(null);
onUser((u) => { if (!forceAuth || isMember(u)) { if (isMember(u)) forceAuth = false; show(u); } });
