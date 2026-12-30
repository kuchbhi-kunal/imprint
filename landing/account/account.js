// Account: sign in / create account (email + password + mobile, or Google), then your orders.
import { spin } from '/js/spin.js';
import {
  SHOP_OPEN, auth, onUser, isMember, signUp, signIn, signInWithGoogle, signOut, changePassword, resetPassword,
  profileOf, savePhone, hasPassword, db, api,
} from '/js/fb.js';
import { money } from '/js/pricing.js';
import { collection, query, where, orderBy, getDocs } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { STATUS, orderThumb, fmtDate, fmtPhone } from '/js/orders-ui.js';

const C = window.ImprintCard;
const $ = (id) => document.getElementById(id);
const next = new URLSearchParams(location.search).get('next');
const safeNext = next && /^\/(?!\/)[a-z0-9/_-]*(\?[a-z0-9=&_-]*)?$/i.test(next) ? next : null; // same-site paths only (not //other-host)
const forPages = !!safeNext && safeNext.startsWith('/editor/'); // came from "Create your page"
let tab = 'in';
let forceAuth = false; // a guest who tapped "Create account"
let busy = false; // mid sign-in: done() decides what to show, not the auth listener

function setTab(t) {
  tab = t;
  document.querySelectorAll('#auth-tabs button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tab === t));
  const f = $('auth-form');
  f.elements.name.hidden = t !== 'up';
  $('phone-row').hidden = t !== 'up';
  f.elements.password.autocomplete = t === 'up' ? 'new-password' : 'current-password';
  f.elements.password.placeholder = t === 'up' ? 'Password (8+ characters)' : 'Password';
  $('auth-go').textContent = t === 'up' ? 'Create account' : 'Sign in';
  $('auth-title').textContent = forPages ? (t === 'up' ? 'Create your free page' : 'Sign in to your page') : (t === 'up' ? 'Create account' : 'Sign in');
  $('forgot').hidden = t === 'up';
  authMsg('');
}
$('auth-tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setTab(b.dataset.tab); });
const authMsg = (t, ok) => { const m = $('auth-msg'); m.textContent = t || ''; m.className = ok ? 'ok note' : 'err'; m.hidden = !t; };

async function done() {
  const u = auth.currentUser;
  if (isMember(u) && !(await profileOf(u)).phone) { show(u); return; } // Google sign-in: ask for the number first
  if (safeNext) location.href = safeNext;
  else { forceAuth = false; show(auth.currentUser); }
}

$('auth-form').addEventListener('submit', async (e) => {
  e.preventDefault(); authMsg('');
  if (!SHOP_OPEN) { authMsg('Accounts open soon.'); return; }
  const f = e.target;
  busy = true;
  await spin($('auth-go'), async () => {
    try {
      if (tab === 'up') await signUp(f.elements.name.value, f.elements.email.value, f.elements.phone.value, f.elements.password.value);
      else await signIn(f.elements.email.value, f.elements.password.value);
      await done();
    } catch (err) { authMsg(err.message); }
  });
  busy = false;
});

$('forgot').addEventListener('click', async () => {
  authMsg('');
  if (!SHOP_OPEN) { authMsg('Accounts open soon.'); return; }
  const email = $('auth-form').elements.email.value;
  await spin($('forgot'), async () => {
    try { await resetPassword(email); authMsg('If ' + email.trim() + ' has an account, a reset link is on its way. Check your inbox and spam.', true); }
    catch (err) { authMsg(err.message); }
  });
});

$('phone-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const m = $('phone-msg'); m.hidden = true;
  await spin(e.target.querySelector('[type=submit]'), async () => {
    try { await savePhone(e.target.elements.phone.value); await done(); }
    catch (err) { m.textContent = err.message; m.hidden = false; }
  });
});

$('google').addEventListener('click', async () => {
  authMsg('');
  if (!SHOP_OPEN) { authMsg('Accounts open soon.'); return; }
  busy = true;
  await spin($('google'), async () => { try { await signInWithGoogle(); await done(); } catch (err) { authMsg(err.message); } });
  busy = false;
});

// A yes/no question in the site's own dialog.
function ask(title, text, ok, danger) {
  return new Promise((done) => {
    const bg = $('ask'), okb = $('ask-ok'), nob = $('ask-no');
    $('ask-title').textContent = title; $('ask-text').textContent = text || '';
    okb.textContent = ok || 'OK'; okb.classList.toggle('danger', !!danger);
    const end = (v) => { bg.classList.remove('open'); removeEventListener('keydown', key); okb.onclick = nob.onclick = bg.onclick = null; done(v); };
    const key = (e) => { if (e.key === 'Escape') end(false); };
    okb.onclick = () => end(true); nob.onclick = () => end(false);
    bg.onclick = (e) => { if (e.target === bg) end(false); };
    addEventListener('keydown', key);
    bg.classList.add('open'); nob.focus();
  });
}
$('del-acct').addEventListener('click', async () => {
  const yes = await ask('Delete your account?', 'Your sign-in, saved details and your imprint page (with its photos) will be deleted. This can’t be undone. Past orders are kept for our records.', 'Delete account', true);
  if (!yes) return;
  await spin($('del-acct'), async () => {
    try { await api('account-delete', {}); await signOut().catch(() => {}); location.href = '/'; }
    catch (e) { await ask('Couldn’t delete your account', e.message || 'Please try again.', 'OK'); }
  });
});
$('signout').addEventListener('click', () => spin($('signout'), async () => { await signOut(); location.href = '/'; }));
$('guest-create').addEventListener('click', () => { forceAuth = true; setTab('up'); show(window.__user); });

$('pw-toggle').addEventListener('click', () => {
  const f = $('pw-form'); f.hidden = !f.hidden;
  $('pw-toggle').setAttribute('aria-expanded', String(!f.hidden));
  $('pw-msg').hidden = true;
  if (!f.hidden) f.elements.pw.focus();
});
$('pw-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const m = $('pw-msg');
  await spin(e.target.querySelector('[type=submit]'), async () => { try { await changePassword(e.target.elements.pw.value); e.target.reset(); m.className = 'ok note'; m.textContent = 'Password updated.'; setTimeout(() => { $('pw-form').hidden = true; $('pw-toggle').setAttribute('aria-expanded', 'false'); m.hidden = true; }, 1800); }
  catch (err) { m.className = 'err'; m.textContent = err.message; } });
  m.hidden = false;
});

async function loadOrders(u) {
  const box = $('orders');
  box.innerHTML = '<p class="muted"><span class="loader" role="status" aria-label="Loading"></span></p>';
  try {
    const snap = await getDocs(query(collection(db, 'orders'), where('uid', '==', u.uid), orderBy('createdAt', 'desc')));
    const list = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((o) => !['pending_payment', 'expired'].includes(o.status));
    if (!list.length) { box.innerHTML = '<p class="muted">No orders yet. <a class="link" href="/#design">Design a card</a></p>'; return list; }
    box.innerHTML = '';
    for (const o of list) {
      const cards = o.items.reduce((n, i) => n + i.qty, 0);
      const a = document.createElement('a');
      a.className = 'order'; a.href = '/order/?id=' + encodeURIComponent(o.id);
      a.innerHTML = `<div class="thumb"></div>
        <div><h3>${C.esc(o.id)}</h3><p class="note">${fmtDate(o.createdAt)} · ${cards} card${cards > 1 ? 's' : ''}</p>
        ${o.tracking?.number || o.tracking?.carrier ? `<p class="note">Tracking: <b style="color:var(--text)">${C.esc([o.tracking.carrier, o.tracking.number].filter(Boolean).join(' · '))}</b></p>` : ''}</div>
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
  const profile = member ? await profileOf(u) : {};
  const needPhone = member && !profile.phone;
  $('auth').hidden = member || guestWithOrders;
  $('phone-step').hidden = !needPhone;
  $('acct').hidden = needPhone || !(member || guestWithOrders);
  if (needPhone) return;
  if (!member && !guestWithOrders) {
    $('auth-sub').hidden = forPages;
    $('auth-sub').textContent = forceAuth ? 'Your guest orders move into your new account.' : 'Track orders and check out faster.';
    return;
  }
  $('acct-name').textContent = member ? (u.displayName || 'Your account') : 'Guest orders';
  $('acct-id').textContent = member ? [u.email, fmtPhone(profile.phone)].filter(Boolean).join(' · ') : 'Orders placed on this device';
  $('pw-toggle').hidden = !hasPassword(u);
  $('signout').hidden = !member;
  $('danger').hidden = !member;
  const list = await loadOrders(u);
  if (member && localStorage.getItem('imprint-claim-failed')) {
    const n = document.createElement('p'); n.className = 'note'; n.style.marginTop = '12px';
    n.innerHTML = 'Some orders you placed as a guest couldn’t be moved into this account. They’re still yours: open them from your confirmation email, or use <a class="link" href="/order/?find=1">Find your order</a>.';
    $('orders').prepend(n);
  }
  $('guest-box').hidden = member || !list.length;
  if (!member && !list.length) { forceAuth = true; show(u); } // a guest with nothing to show: just offer sign-in
}

// /account/?create=1 (e.g. "Create account" on a guest's order page) opens straight on the sign-up form.
const wantsCreate = new URLSearchParams(location.search).get('create') === '1';
setTab(wantsCreate ? 'up' : 'in'); // "Create your page" opens on Sign in too; new people switch to Create account
if (wantsCreate || forPages) forceAuth = true;
if (forPages) $('guest-note').hidden = true;
if (!SHOP_OPEN) show(null);
let shown = false;
onUser((u) => {
  if (busy) return;
  if (isMember(u)) forceAuth = false;
  if (!forceAuth || isMember(u) || !shown) { shown = true; show(u); }
});
