// tappy.fyi/member: a restaurant's membership dashboard. Staff find a card (tap it, or type its ID or the member's
// phone number), give new cards to customers, add points for a bill, take top-ups and let members pay with points
// or balance. Reads come straight from Firestore; every change goes through functions/member.mjs.
// tappy.fyi/member/admin (locally ?admin=1): imprint admins see every program and can open any (?c=<id>).
// Nothing records whether an owner or an admin made a change, so restaurants never see admin activity.
import { spin } from '/js/spin.js';
import { db, onUser, isMember, signOut, api } from '/js/fb.js';
import { mountSignIn, openLead } from '/js/tappy-auth.js';
import { mountLeads } from '/js/tappy-leads.js';
import { LOCAL } from '/js/config.js';
import {
  doc, getDoc, getDocs, collection, query, where, orderBy, limit, Timestamp,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { $, esc, SLUG_RE, slugify, rupees, ask, askText, newPassword, USERNAME_RE, usernameOf } from '/tappy-order/shared.js';
import { demoUrl } from '/tappy-member/shared.js';

const Q = new URLSearchParams(location.search);
const ADMIN_PAGE = /^\/member\/admin\/?$/.test(location.pathname) || Q.get('admin') === '1';
const AS = (Q.get('c') || '').toLowerCase();
const HOST = 'tappy.fyi/member/';
const dashUrl = (cid) => (LOCAL ? '/tappy-member/' : '/member') + (cid ? '?c=' + encodeURIComponent(cid) : '');
const adminUrl = () => (LOCAL ? '/tappy-member/?admin=1' : '/member/admin');
export const cardUrl = (slug, code) => LOCAL
  ? location.origin + '/tappy-member/card.html?c=' + encodeURIComponent(slug) + '&k=' + encodeURIComponent(code)
  : 'https://' + HOST + slug + '/' + code;

let user = null, club = null, amAdmin = false, asAdmin = false, busy = false;
const ms = (t) => (t && t.toMillis ? t.toMillis() : 0);
const date = (t) => (ms(t) ? new Date(ms(t)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const when = (t) => (t ? new Date(typeof t === 'number' ? t : ms(t)).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
const pts = (n) => (n || 0).toLocaleString('en-IN') + ' pt' + (n === 1 ? '' : 's');
const toPaise = (v) => { const n = parseFloat(String(v ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
const plain = (p) => (p / 100).toFixed(p % 100 ? 2 : 0);
export function normPhone(v) {
  const s = String(v ?? '').replace(/[\s()-]/g, '');
  if (/^(?:\+?91|0)?[6-9]\d{9}$/.test(s)) return '+91' + s.slice(-10);
  if (/^\+\d{8,15}$/.test(s)) return s;
  return '';
}
const showPhone = (p) => (p && p.startsWith('+91') ? '+91 ' + p.slice(3, 8) + ' ' + p.slice(8) : p || '');
const call = (action, body) => api('member', { action, club: club && club.id, ...body });

/* ---------- which screen ---------- */
function show(which) {
  for (const id of ['loading', 'auth', 'claim', 'dash', 'admin', 'denied']) $(id).hidden = id !== which;
  $('signout').hidden = which === 'auth' || which === 'loading';
}
mountSignIn($('auth'), { product: 'member', eyebrow: 'Membership', admin: ADMIN_PAGE, onStart: () => { busy = true; }, onFail: () => { busy = false; } });
$('claim-lead').addEventListener('click', () => openLead('member'));
$('signout').addEventListener('click', () => spin($('signout'), async () => { await signOut(); location.reload(); }));

onUser(async (u) => {
  if (busy) return;
  user = isMember(u) ? u : null;
  if (!user) return show('auth');
  try {
    if (ADMIN_PAGE || AS) amAdmin = await getDoc(doc(db, 'admins', user.uid)).then((d) => d.exists(), () => false);
    if (ADMIN_PAGE) { if (!amAdmin) return show('denied'); show('admin'); if (!$('admin').querySelector('.lead-btn')) mountLeads($('new-c')); return drawAdmin(); }
    let cid = '';
    if (AS) { const a = await getDoc(doc(db, 'clubSlugs', AS)); cid = a.exists() ? a.data().cid : AS; }
    if (!cid) {
      const own = await getDoc(doc(db, 'clubOwners', user.uid));
      if (!own.exists()) return show('claim');
      cid = own.data().cid;
    }
    await loadClub(cid);
    if (!club) return show('denied');
    asAdmin = club.uid !== user.uid;
    if (asAdmin) { $('as-admin').hidden = false; $('as-name').textContent = club.name; $('as-back').href = adminUrl(); }
    drawHead(); show('dash'); setTab('counter');
    if (Q.get('k')) { $('find-in').value = Q.get('k'); find(); }
  } catch (e) {
    console.error(e);
    if (e.code === 'permission-denied') return show('denied');
    show('claim'); $('claim').querySelector('h1').textContent = 'Couldn’t load your program'; $('claim').querySelector('.muted').textContent = 'Check your connection and refresh the page.';
  }
});
async function loadClub(cid) {
  const s = await getDoc(doc(db, 'clubs', cid));
  club = s.exists() ? { ...s.data(), id: s.id } : null;
  if (club) club.rules = { mode: 'both', earnPct: 5, pointValue: 100, welcomePoints: 0, welcomeBalance: 0, offers: [], topupBonusPct: 0, ...(club.rules || {}) };
}
// What the card holds (Settings): points, a prepaid balance, or both. Buttons, fields and totals follow it.
const usesP = () => club.rules.mode !== 'balance', usesB = () => club.rules.mode !== 'points';
function drawHead() {
  $('c-name').textContent = club.name;
  const r = club.rules;
  const p = usesP() ? (r.earnPct ? r.earnPct + '% back as points · ' : '') + '1 point = ' + rupees(r.pointValue) + (r.welcomePoints ? ' · ' + pts(r.welcomePoints) + ' to join' : '') : '';
  const b = usesB() ? (r.offers.length ? r.offers.map((o) => rupees(o.pay) + ' → ' + rupees(o.get)).join(', ') : 'Prepaid balance') : '';
  $('c-sub').textContent = [p, b].filter(Boolean).join(' · ');
}

/* ---------- tabs ---------- */
let tab = 'counter';
function setTab(t) {
  tab = t;
  document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === t)));
  document.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== t; });
  if (t === 'members') drawMembers();
  if (t === 'cards') drawCards();
  if (t === 'settings') drawSettings();
  if (t === 'page') drawPagePane();
  if (t === 'history') { histData = null; drawHistory(); }
  if (t === 'counter') setTimeout(() => $('find-in').focus(), 0);
}
$('tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setTab(b.dataset.tab); });

/* ---------- history ---------- */
// One day at a time, newest first: what staff did at the counter and what customers did on their card page
// (clubs/{cid}/logs, written by the server). What imprint admins do is never logged.
const ARROW = (d) => '<svg viewBox="0 0 512 512" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="48" d="' + (d === 'left' ? 'M328 112L184 256l144 144' : 'M184 112l144 144-144 144') + '"/></svg>';
let histDay = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; })(), histWho = '', histData = null;
const hm = (t) => new Date(ms(t)).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
async function loadHistory() {
  const day = histDay, start = Timestamp.fromDate(day), end = Timestamp.fromDate(new Date(day.getTime() + 864e5));
  const q = await getDocs(query(collection(db, 'clubs', club.id, 'logs'), where('at', '>=', start), where('at', '<', end), orderBy('at', 'desc'), limit(500)));
  if (day === histDay) histData = q.docs.map((d) => d.data());
}
function drawHistory() {
  const box = $('p-history');
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const label = histDay.getTime() === today.getTime() ? 'Today' : histDay.getTime() === today.getTime() - 864e5 ? 'Yesterday' : histDay.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  const head = `<div class="h-bar"><div class="h-day"><button class="icon-btn sm" type="button" data-a="prev" aria-label="Day before">${ARROW('left')}</button>
      <b>${label}</b><button class="icon-btn sm" type="button" data-a="next" aria-label="Day after"${histDay >= today ? ' disabled' : ''}>${ARROW('right')}</button></div>
      <select class="input h-tbl" id="h-who" aria-label="Show"><option value="">Everyone</option><option value="staff"${histWho === 'staff' ? ' selected' : ''}>Staff</option><option value="customer"${histWho === 'customer' ? ' selected' : ''}>Customers</option></select></div>`;
  if (!histData) {
    box.innerHTML = head + '<div class="panel empty"><p class="muted"><span class="loader" role="status" aria-label="Loading"></span></p></div>';
    loadHistory().then(drawHistory, (e) => { console.error(e); box.innerHTML = head + msgPanel('Couldn’t load the history. Please try again.'); });
    return;
  }
  const n = (k) => histData.filter((l) => l.kind === k).length;
  const cells = [['Card' + (n('give') === 1 ? '' : 's') + ' given', n('give')], usesP() && ['Bill' + (n('earn') === 1 ? '' : 's'), n('earn')], usesB() && ['Top-up' + (n('topup') === 1 ? '' : 's'), n('topup')], ['Paid with card', n('spend')]].filter(Boolean);
  const shown = histData.filter((l) => !histWho || l.by === histWho);
  box.innerHTML = head
    + `<div class="h-sum"${cells.length === 3 ? ' style="grid-template-columns:repeat(3,1fr)"' : ''}>${cells.map(([t, v]) => `<div><b>${v}</b><span>${t}</span></div>`).join('')}</div>`
    + (shown.length ? '<div class="group h-list">' + shown.map((l) => `<div class="ev"><span class="ev-t">${hm(l.at)}</span><div class="ev-b"><div class="ev-h">${l.card ? '<b class="mono">' + esc(l.card.toUpperCase()) + '</b>' : '<b class="muted">Program</b>'}<span class="who ${l.by === 'customer' ? 'customer' : 'staff'}">${l.by === 'customer' ? 'Customer' : 'Staff'}</span></div><p>${esc(l.text)}</p></div></div>`).join('') + '</div>'
      : '<div class="panel empty"><p class="muted">Nothing happened ' + (label === 'Today' ? 'yet today' : 'on this day') + '.</p></div>');
  $('h-who').onchange = () => { histWho = $('h-who').value; drawHistory(); };
}
$('p-history').addEventListener('click', (e) => {
  const a = e.target.closest('[data-a]'); if (!a || a.disabled) return;
  const d = new Date(histDay); d.setDate(d.getDate() + (a.dataset.a === 'prev' ? -1 : 1)); d.setHours(0, 0, 0, 0);
  histDay = d; histData = null; drawHistory();
});

/* ---------- counter: find a card ---------- */
// A card's link is tappy.fyi/member/<address>/<id> (locally ?k=<id>). Staff can type the ID, paste the link, or type a phone number.
const codeFrom = (v) => {
  v = String(v || '').trim().toLowerCase();
  const m = v.match(/member\/[a-z0-9-]+\/([a-z0-9]{6})\b/) || v.match(/[?&]k=([a-z0-9]{6})\b/);
  if (m) return m[1];
  return /^[a-z0-9]{6}$/.test(v.replace(/[\s-]/g, '')) && /[a-z]/.test(v) ? v.replace(/[\s-]/g, '') : '';
};
$('find-form').addEventListener('submit', (e) => { e.preventDefault(); find(); });
async function find() {
  const v = $('find-in').value, box = $('found');
  if (!v.trim()) return $('find-in').focus();
  const code = codeFrom(v), phone = code ? '' : normPhone(v);
  if (!code && !phone) { box.innerHTML = msgPanel('Type a card ID (6 letters and numbers, like ab3k9m) or a phone number.'); return; }
  await spin($('find-go'), async () => {
    try {
      if (code) {
        const c = await getDoc(doc(db, 'clubs', club.id, 'cards', code));
        if (!c.exists()) { box.innerHTML = msgPanel('There’s no card <b class="mono">' + esc(code.toUpperCase()) + '</b> in your program. Check the ID on the back of the card.'); return; }
        const card = { ...c.data(), id: c.id };
        if (card.status === 'new') return drawRegister(card.id);
        // A lost card whose member moved to a new card, then was deleted: blocked for good, tied to no one.
        if (!card.member) { box.innerHTML = msgPanel('Card <b class="mono">' + esc(card.id.toUpperCase()) + '</b> was blocked when its member moved to a new card. It can’t be used or given again.'); return; }
        return openMember(card.member);
      }
      const m = await getDocs(query(collection(db, 'clubs', club.id, 'members'), where('phone', '==', phone), limit(1)));
      if (m.empty) { box.innerHTML = msgPanel('No member has the number ' + esc(showPhone(phone)) + '.'); return; }
      openMember(m.docs[0].id);
    } catch (err) { console.error(err); box.innerHTML = msgPanel('Couldn’t search. Check your connection and try again.'); }
  });
}
const msgPanel = (html) => '<div class="panel"><p class="muted" style="margin:0">' + html + '</p></div>';

// Tap a card on Android Chrome (Web NFC). Elsewhere the button stays hidden: type the ID instead.
if ('NDEFReader' in window) {
  $('tap-go').hidden = false;
  let reader = null, ctrl = null;
  $('tap-go').addEventListener('click', async () => {
    if (ctrl) { ctrl.abort(); ctrl = null; $('tap-go').textContent = 'Tap card'; $('tap-note').hidden = true; return; }
    try {
      reader = reader || new window.NDEFReader(); ctrl = new AbortController();
      await reader.scan({ signal: ctrl.signal });
      $('tap-go').textContent = 'Stop'; $('tap-note').textContent = 'Hold the card to the back of this phone…'; $('tap-note').hidden = false;
      reader.onreading = (ev) => {
        const dec = new TextDecoder();
        for (const rec of ev.message.records) {
          if (rec.recordType !== 'url' && rec.recordType !== 'text') continue;
          const code = codeFrom(dec.decode(rec.data));
          if (code) { $('find-in').value = code; find(); break; }
        }
      };
    } catch (err) { ctrl = null; $('tap-note').textContent = 'Couldn’t start reading cards: ' + (err.message || err); $('tap-note').hidden = false; }
  });
}

/* ---------- counter: a new card ---------- */
function drawRegister(code) {
  $('found').innerHTML = `<div class="mcard">
    <div class="who-l"><div><h2>New card</h2><small>Card <b class="mono">${esc(code.toUpperCase())}</b> isn’t given to anyone yet. Fill this in and hand it over.</small></div><span class="st-pill new">New</span></div>
    <form class="reg" id="reg" novalidate>
      <div class="two"><div class="f"><label for="r-first">First name</label><input class="input" id="r-first" name="first" autocomplete="off" maxlength="40" /></div><div class="f"><label for="r-last">Last name</label><input class="input" id="r-last" name="last" autocomplete="off" maxlength="40" /></div></div>
      <div class="f"><label for="r-dob">Date of birth</label><input class="input" id="r-dob" name="dob" type="date" max="${new Date().toISOString().slice(0, 10)}" /></div>
      <div class="f"><label for="r-phone">Phone number</label><div class="phone-in"><span>+91</span><input class="input" id="r-phone" name="phone" type="tel" inputmode="numeric" autocomplete="off" maxlength="14" /></div></div>
      <div class="f"><label for="r-email">Email <span class="opt">(optional)</span></label><input class="input" id="r-email" name="email" type="email" autocomplete="off" maxlength="120" /></div>
      <p class="note">The phone number is how they use their card, and see it on their own phone by tapping the card.${welcomeLine()}</p>
      <p class="err" role="alert" hidden></p>
      <button class="primary" type="submit">Give card</button>
    </form></div>`;
  const f = $('reg'), err = f.querySelector('.err');
  f.elements.first.focus();
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.hidden = true;
    const v = Object.fromEntries(['first', 'last', 'dob', 'phone', 'email'].map((k) => [k, f.elements[k].value.trim()]));
    const bad = !v.first || !v.last ? 'Enter the first and last name.' : !v.dob ? 'Enter the date of birth.' : !normPhone(v.phone) ? 'Enter a valid phone number.' : '';
    if (bad) { err.textContent = bad; err.hidden = false; return; }
    await spin(f.querySelector('.primary'), async () => {
      try { const r = await call('activate', { code, ...v }); openMember(r.member, 'Card given to ' + v.first + '.'); }
      catch (x) { err.textContent = x.message; err.hidden = false; }
    });
  });
}

/* ---------- counter: a member ---------- */
let M = null; // the member open at the counter
async function openMember(mid, flash) {
  const box = $('found');
  box.innerHTML = '<div class="panel empty"><span class="loader" role="status" aria-label="Loading"></span></div>';
  setTab('counter');
  try {
    const [m, tx] = await Promise.all([
      getDoc(doc(db, 'clubs', club.id, 'members', mid)),
      getDocs(query(collection(db, 'clubs', club.id, 'members', mid, 'tx'), orderBy('at', 'desc'), limit(30))),
    ]);
    if (!m.exists()) { box.innerHTML = msgPanel('Member not found.'); return; }
    M = { ...m.data(), id: m.id, tx: tx.docs.map((d) => d.data()) };
    const c = M.card ? await getDoc(doc(db, 'clubs', club.id, 'cards', M.card)) : null;
    M.cardStatus = c && c.exists() ? c.data().status : 'none';
    drawMember(flash);
  } catch (err) { console.error(err); box.innerHTML = msgPanel('Couldn’t load the member. Try again.'); }
}
const TX = { earn: 'Points for a bill', topup: 'Top-up', spend: 'Paid with card', welcome: 'Welcome gift', adjust: 'Correction', move: 'New card' };
function txLine(t) {
  const parts = [];
  if (t.points) parts.push((t.points > 0 ? '<span class="plus">+' : '<span>−') + pts(Math.abs(t.points)) + '</span>');
  if (t.amount) parts.push((t.amount > 0 ? '<span class="plus">+' : '<span>−') + rupees(Math.abs(t.amount)) + '</span>');
  const sub = [when(t.at), t.bill ? 'bill ' + rupees(t.bill) : '', t.paid ? 'paid ' + rupees(t.paid) : '', t.note || ''].filter(Boolean).join(' · ');
  return `<div class="tx"><div>${esc(TX[t.kind] || t.kind)}<small>${esc(sub)}</small></div><div class="d">${parts.join('<br>') || '—'}</div></div>`;
}
function drawMember(flash) {
  const m = M, blocked = m.cardStatus === 'blocked', r = club.rules;
  $('found').innerHTML = `<div class="mcard">
    ${flash ? '<p class="ok note" role="status" style="margin:0">' + esc(flash) + '</p>' : ''}
    <div class="who-l"><div><h2>${esc(m.first + ' ' + m.last)}</h2>
      <small>${esc(showPhone(m.phone))}${m.email ? ' · ' + esc(m.email) : ''} · card <b class="mono">${esc((m.card || '').toUpperCase())}</b> · member since ${date(m.joinedAt)}</small></div>
      <span class="st-pill ${blocked ? 'off' : 'on'}">${blocked ? 'Blocked' : 'Active'}</span></div>
    <div class="nums"${usesP() && usesB() ? '' : ' style="grid-template-columns:1fr"'}>${usesP() ? `<div><b>${(m.points || 0).toLocaleString('en-IN')}</b><span>points · worth ${rupees((m.points || 0) * r.pointValue)}</span></div>` : ''}${usesB() ? `<div><b>${rupees(m.balance || 0)}</b><span>balance</span></div>` : ''}</div>
    ${blocked ? '<p class="note" style="margin:0">This card is blocked. Unblock it, or move them to a new card.</p>' : `<div class="acts3"${usesP() && usesB() ? '' : ' style="grid-template-columns:repeat(2,1fr)"'}>
      ${usesP() ? '<button class="primary" type="button" data-act="earn">Add bill</button>' : ''}
      ${usesB() ? '<button class="primary" type="button" data-act="topup">Top up</button>' : ''}
      <button class="primary" type="button" data-act="spend">Pay with card</button></div>`}
    <div class="more">
      <button class="ghost sm" type="button" data-act="edit">Edit details</button>
      <button class="ghost sm" type="button" data-act="replace">New card</button>
      <button class="ghost sm" type="button" data-act="adjust">Correction</button>
      <a class="ghost sm" href="${esc(cardUrl(club.slug || club.id, m.card))}" target="_blank" rel="noopener">View member page</a>
      <button class="ghost sm${blocked ? '' : ' danger'}" type="button" data-act="${blocked ? 'unblock' : 'block'}">${blocked ? 'Unblock card' : 'Block card'}</button>
      <button class="ghost sm danger" type="button" data-act="remove">Delete member</button>
    </div>
    <div><p class="o-h" style="margin:4px 4px 8px">History</p>${m.tx.length ? '<div class="group">' + m.tx.map(txLine).join('') + '</div>' : '<p class="muted">Nothing yet.</p>'}</div>
  </div>`;
}
$('found').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b || !M) return;
  const a = b.dataset.act;
  if (a === 'block' || a === 'unblock') return blockCard(a, b);
  if (a === 'replace') return replaceCard();
  if (a === 'remove') return removeMember(b);
  openAct(a);
});
async function blockCard(a, b) {
  if (a === 'block' && !(await ask('Block card ' + M.card.toUpperCase() + '?', 'Use this if the card is lost. It can’t be used until you unblock it. Their points and balance stay safe.', 'Block', true))) return;
  await spin(b, async () => {
    try { await call(a, { member: M.id }); openMember(M.id, a === 'block' ? 'Card blocked.' : 'Card unblocked.'); }
    catch (x) { await ask('Couldn’t do that', x.message, 'Got it', false, true); }
  });
}
async function removeMember(b) {
  const left = [usesP() && M.points && pts(M.points), usesB() && M.balance && rupees(M.balance) + ' balance'].filter(Boolean);
  const text = (left.length ? 'They still have ' + left.join(' and ') + ', which will be lost. ' : '') + 'Their history is deleted and card ' + (M.card || '').toUpperCase() + ' is freed to give to someone new.';
  if (!(await ask('Delete ' + M.first + ' ' + M.last + '?', text, 'Continue', true))) return;
  const typed = await askText('Confirm delete', '', 'Type ' + M.first + ' to confirm', 'Delete member');
  if (typed === null) return;
  if (typed.trim().toLowerCase() !== M.first.trim().toLowerCase()) return ask('Not deleted', 'The name didn’t match, so ' + M.first + ' is still a member.', 'Got it', false, true);
  await spin(b, async () => {
    try {
      const r = await call('remove', { member: M.id });
      M = null; $('find-in').value = '';
      $('found').innerHTML = '<div class="panel empty"><p class="muted">Member deleted.' + (r.freed ? ' Card ' + esc(r.freed.toUpperCase()) + ' is free to give again.' : '') + '</p></div>';
    } catch (x) { await ask('Couldn’t delete', x.message, 'Got it', false, true); }
  });
}
async function replaceCard() {
  const code = await askText('New card for ' + M.first, '', 'New card’s ID, like ab3k9m', 'Move to this card');
  if (!code) return;
  try { await call('replace', { member: M.id, code: codeFrom(code) || code.trim().toLowerCase() }); openMember(M.id, 'Moved to the new card. The old card is blocked.'); }
  catch (x) { await ask('Couldn’t move the card', x.message, 'Got it', false, true); }
}

/* ---------- counter: add bill, top up, pay, correction, edit ---------- */
function openAct(kind) {
  const r = club.rules, m = M, box = $('act');
  const money = (name, ph, id = '') => `<div class="money-in"><span>₹</span><input class="input"${id ? ' id="' + id + '"' : ''} name="${name}" inputmode="decimal" placeholder="${ph}" autocomplete="off" /></div>`;
  const body = {
    earn: `<h3 id="act-title">Add a bill</h3><p class="muted">${esc(m.first)} earns ${r.earnPct}% back as points.</p>
      <form novalidate><div class="f"><label for="a-bill">Bill amount</label>${money('bill', '0', 'a-bill')}</div><div class="calc" id="act-calc">Enter the bill to see the points.</div>`,
    topup: `<h3 id="act-title">Top up</h3><p class="muted">Money ${esc(m.first)} pays you now, added to their card.</p>
      <form novalidate>${r.offers.length ? '<div class="chips2">' + r.offers.map((o) => `<button type="button" data-pay="${o.pay}">Pay ${rupees(o.pay)} → get ${rupees(o.get)}</button>`).join('') + '</div>' : ''}
      <div class="f"><label for="a-paid">Amount paid</label>${money('paid', '0', 'a-paid')}</div><div class="calc" id="act-calc">Enter the amount paid.</div>`,
    spend: `<h3 id="act-title">Pay with card</h3><p class="muted">${esc(m.first)} has ${[usesP() ? pts(m.points || 0) + ' (worth ' + rupees((m.points || 0) * r.pointValue) + ')' : '', usesB() ? rupees(m.balance || 0) + ' balance' : ''].filter(Boolean).join(' and ')}.</p>
      <form novalidate>${usesP() ? '<div class="f"><label for="a-pts">Points to use</label><input class="input" id="a-pts" name="points" inputmode="numeric" placeholder="0" autocomplete="off" /></div>' : ''}
      ${usesB() ? '<div class="f"><label for="a-amt">Balance to use</label>' + money('amount', '0', 'a-amt') + '</div>' : ''}
      <div class="calc" id="act-calc">Takes ${rupees(0)} off the bill.</div>
      <div class="f"><label for="a-phone">Their phone number</label><div class="phone-in"><span>+91</span><input class="input" id="a-phone" name="phone" type="tel" inputmode="numeric" autocomplete="off" maxlength="14" placeholder="Ask them to say it" /></div>
      <p class="note">Must match the number on the card.</p></div>`,
    adjust: `<h3 id="act-title">Correction</h3><p class="muted">Fix a mistake. Use a minus sign to take away.</p>
      <form novalidate>${usesP() ? '<div class="f"><label for="a-pts">Points</label><input class="input" id="a-pts" name="points" inputmode="numeric" placeholder="e.g. 50 or -50" autocomplete="off" /></div>' : ''}
      ${usesB() ? '<div class="f"><label for="a-amt">Balance (₹)</label><input class="input" id="a-amt" name="amount" inputmode="decimal" placeholder="e.g. 200 or -200" autocomplete="off" /></div>' : ''}
      <div class="f"><label for="a-note">Reason</label><input class="input" id="a-note" name="note" placeholder="e.g. Bill entered twice" maxlength="120" autocomplete="off" /></div>`,
    edit: `<h3 id="act-title">Edit details</h3>
      <form novalidate><div class="f"><label for="e-first">First name</label><input class="input" id="e-first" name="first" maxlength="40" value="${esc(m.first)}" /></div>
      <div class="f"><label for="e-last">Last name</label><input class="input" id="e-last" name="last" maxlength="40" value="${esc(m.last)}" /></div>
      <div class="f"><label for="e-dob">Date of birth</label><input class="input" id="e-dob" name="dob" type="date" value="${esc(m.dob)}" /></div>
      <div class="f"><label for="e-phone">Phone number</label><div class="phone-in"><span>+91</span><input class="input" id="e-phone" name="phone" type="tel" inputmode="numeric" maxlength="14" value="${esc((m.phone || '').replace(/^\+91/, ''))}" /></div></div>
      <div class="f"><label for="e-email">Email <span class="opt">(optional)</span></label><input class="input" id="e-email" name="email" type="email" maxlength="120" value="${esc(m.email || '')}" /></div>`,
  }[kind];
  const ok = { earn: 'Add points', topup: 'Add to card', spend: 'Use', adjust: 'Save', edit: 'Save' }[kind];
  box.innerHTML = body + `<p class="err" role="alert" hidden></p><div class="acts"><button class="ghost" type="button" data-no>Cancel</button><button class="primary" type="submit">${ok}</button></div></form>`;
  const f = box.querySelector('form'), err = f.querySelector('.err'), calc = $('act-calc');
  const upd = () => {
    if (!calc) return;
    if (kind === 'earn') { const b = toPaise(f.elements.bill.value); calc.innerHTML = b > 0 ? 'Earns <b>' + pts(Math.floor(b * r.earnPct / 100 / r.pointValue)) + '</b>' : 'Enter the bill to see the points.'; }
    if (kind === 'topup') {
      const p = toPaise(f.elements.paid.value), o = r.offers.find((x) => x.pay === p), g = o ? o.get : p + Math.floor(p * r.topupBonusPct / 100);
      calc.innerHTML = p > 0 ? 'Adds <b>' + rupees(g) + '</b> to the card' + (g > p ? ' (' + rupees(g - p) + ' extra' + (o ? ', offer' : '') + ')' : '') : 'Enter the amount paid.';
    }
    if (kind === 'spend') { const n = f.elements.points ? parseInt(f.elements.points.value, 10) || 0 : 0, a = f.elements.amount ? toPaise(f.elements.amount.value) || 0 : 0; calc.innerHTML = 'Takes <b>' + rupees(n * r.pointValue + a) + '</b> off the bill.'; }
  };
  f.addEventListener('input', upd);
  f.querySelectorAll('[data-pay]').forEach((b) => b.addEventListener('click', () => { f.elements.paid.value = plain(+b.dataset.pay); upd(); }));
  box.querySelector('[data-no]').onclick = closeAct;
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.hidden = true;
    const v = (k) => (f.elements[k] ? f.elements[k].value.trim() : '');
    let body2, done;
    if (kind === 'earn') { const bill = toPaise(v('bill')); if (!(bill > 0)) return fail('Enter the bill amount.'); body2 = { bill }; done = (x) => pts(x.earned) + ' added.'; }
    if (kind === 'topup') { const paid = toPaise(v('paid')); if (!(paid > 0)) return fail('Enter the amount paid.'); body2 = { paid }; done = (x) => rupees(x.added) + ' added to the card.'; }
    if (kind === 'spend') {
      const points = parseInt(v('points'), 10) || 0, amount = toPaise(v('amount')) || 0;
      if (points < 0 || amount < 0 || (!points && !amount)) return fail(usesP() && usesB() ? 'Enter the points or balance to use.' : usesP() ? 'Enter the points to use.' : 'Enter the amount to use.');
      if (points > (m.points || 0)) return fail('They have ' + pts(m.points || 0) + '.');
      if (amount > (m.balance || 0)) return fail('Their balance is ' + rupees(m.balance || 0) + '.');
      if (!normPhone(v('phone'))) return fail('Enter their phone number.');
      body2 = { points, amount, phone: v('phone') }; done = () => rupees(points * r.pointValue + amount) + ' taken off the bill.';
    }
    if (kind === 'adjust') {
      const points = parseInt(v('points'), 10) || 0, amount = Math.round((parseFloat(v('amount')) || 0) * 100);
      if (!points && !amount) return fail(usesP() && usesB() ? 'Enter the points or balance to change.' : usesP() ? 'Enter the points to change.' : 'Enter the amount to change.');
      if (!v('note')) return fail('Add a short reason.');
      body2 = { points, amount, note: v('note') }; done = () => 'Correction saved.';
    }
    if (kind === 'edit') { body2 = Object.fromEntries(['first', 'last', 'dob', 'phone', 'email'].map((k) => [k, v(k)])); done = () => 'Details saved.'; }
    await spin(f.querySelector('.primary'), async () => {
      try { const x = await call(kind, { member: m.id, ...body2 }); closeAct(); openMember(m.id, done(x)); }
      catch (x) { fail(x.message); }
    });
  });
  function fail(t) { err.textContent = t; err.hidden = false; }
  $('act-bg').classList.add('open');
  const first = f.querySelector('input:not([type=hidden])'); if (first) first.focus();
}
const closeAct = () => $('act-bg').classList.remove('open');
$('act-bg').addEventListener('click', (e) => { if (e.target === $('act-bg')) closeAct(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('act-bg').classList.contains('open') && !$('ask').classList.contains('open')) closeAct(); });

/* ---------- members ---------- */
let members = null;
async function drawMembers() {
  const box = $('m-list');
  box.innerHTML = '<div class="panel empty"><span class="loader" role="status" aria-label="Loading"></span></div>';
  try {
    members = (await getDocs(query(collection(db, 'clubs', club.id, 'members'), orderBy('lastAt', 'desc'), limit(1000)))).docs.map((d) => ({ ...d.data(), id: d.id }));
  } catch (e) { console.error(e); box.innerHTML = msgPanel('Couldn’t load the members.'); return; }
  const sum = (k) => members.reduce((a, m) => a + (m[k] || 0), 0);
  $('m-sum').innerHTML = `<div><b>${members.length}</b><span>member${members.length === 1 ? '' : 's'}</span></div>`
    + (usesP() ? `<div><b>${sum('points').toLocaleString('en-IN')}</b><span>points held</span></div>` : '')
    + (usesB() ? `<div><b>${rupees(sum('balance'))}</b><span>balance held</span></div>` : '')
    + `<div><b>${sum('visits').toLocaleString('en-IN')}</b><span>visits</span></div>`;
  const draw = () => {
    const f = $('m-q').value.trim().toLowerCase(), fd = f.replace(/\D/g, '');
    const rows = members.filter((m) => !f || (m.first + ' ' + m.last).toLowerCase().includes(f) || (m.card || '').includes(f) || (fd.length >= 3 && (m.phone || '').includes(fd)));
    box.innerHTML = rows.length ? '<div class="group">' + rows.slice(0, 300).map((m) => `<div class="row m-row" data-m="${m.id}" role="button" tabindex="0">
        <div class="nm"><b>${esc(m.first + ' ' + m.last)}</b><small>${esc(showPhone(m.phone))} · <span class="mono">${esc((m.card || '').toUpperCase())}</span></small></div>
        <div class="r">${usesP() ? pts(m.points || 0) : rupees(m.balance || 0)}${usesP() && usesB() ? '<small>' + rupees(m.balance || 0) + '</small>' : ''}</div></div>`).join('') + '</div>'
      : msgPanel(members.length ? 'No member matches.' : 'No members yet. Give a card at the Counter to add the first one.');
  };
  $('m-q').oninput = draw; draw();
  box.onclick = (e) => { const r = e.target.closest('[data-m]'); if (r) openMember(r.dataset.m); };
  box.onkeydown = (e) => { const r = e.target.closest('[data-m]'); if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openMember(r.dataset.m); } };
}

/* ---------- cards ---------- */
async function drawCards(fresh) {
  const box = $('p-cards');
  box.innerHTML = '<div class="panel empty"><span class="loader" role="status" aria-label="Loading"></span></div>';
  let cards;
  try { cards = (await getDocs(collection(db, 'clubs', club.id, 'cards'))).docs.map((d) => ({ ...d.data(), id: d.id })).sort((a, b) => ms(b.createdAt) - ms(a.createdAt)); }
  catch (e) { console.error(e); box.innerHTML = msgPanel('Couldn’t load the cards.'); return; }
  const n = (s) => cards.filter((c) => c.status === s).length;
  const unused = cards.filter((c) => c.status === 'new');
  box.innerHTML = `<div class="h-sum"><div><b>${cards.length}</b><span>cards</span></div><div><b>${n('new')}</b><span>ready to give</span></div><div><b>${n('active')}</b><span>given out</span></div><div><b>${n('blocked')}</b><span>blocked</span></div></div>
    ${amAdmin ? `<div class="card-make input-row"><span>New member pages</span><input class="input" id="mk-n" type="number" min="1" max="200" value="10" aria-label="How many new member pages" /><button class="primary" type="button" id="mk-go">Add</button></div>` : `<p class="note" style="margin-bottom:16px">Need more member pages or cards? <button type="button" class="link" id="more-cards">Ask imprint</button></p>`}
    ${unused.length ? `<div class="head-acts"><p class="o-h" style="margin:0">Ready to give (${unused.length})</p><button class="ghost sm" type="button" id="csv">Download list</button></div>
      <div class="group">${unused.slice(0, 200).map((c) => `<div class="row"><span class="mono">${esc(c.id.toUpperCase())}${fresh && fresh.includes(c.id) ? ' <span class="st-pill new">just made</span>' : ''}</span><span class="note" style="overflow-wrap:anywhere">${esc(cardUrl(club.slug || club.id, c.id).replace(/^https?:\/\//, ''))}</span><button class="ghost sm" type="button" data-give="${esc(c.id)}">Give</button></div>`).join('')}</div>` : ''}`;
  box.querySelectorAll('[data-give]').forEach((b) => { b.onclick = () => { setTab('counter'); $('find-in').value = b.dataset.give; find(); }; });
  const mk = $('mk-go');
  if (mk) mk.onclick = () => spin(mk, async () => {
    try { const r = await call('cards', { n: parseInt($('mk-n').value, 10) }); drawCards(r.codes); }
    catch (x) { await ask('Couldn’t make cards', x.message, 'Got it', false, true); }
  });
  const more = $('more-cards'); if (more) more.onclick = () => openLead('member');
  const csv = $('csv');
  if (csv) csv.onclick = () => {
    const rows = [['card id', 'link']].concat(unused.map((c) => [c.id.toUpperCase(), cardUrl(club.slug || club.id, c.id)]));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv' }));
    a.download = (club.slug || club.id) + '-cards.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
}

/* ---------- page ---------- */
// The card page is made in the imprint page editor (membership mode); the phone shows it with a sample member.
function drawPagePane() {
  if (!club) return;
  const slug = club.slug || club.id;
  $('pg-edit').href = (LOCAL ? '/editor/' : '/member/edit') + '?c=' + encodeURIComponent(club.id);
  $('pg-view').href = demoUrl(slug);
  const f = $('pg-frame'), src = demoUrl(slug);
  if (f.dataset.src !== src) { f.dataset.src = src; f.src = src; }
}

// "They get 100 pts and ₹200 for joining." (whatever the card holds), or nothing.
function welcomeLine() {
  const r = club.rules, g = [usesP() && r.welcomePoints && pts(r.welcomePoints), usesB() && r.welcomeBalance && rupees(r.welcomeBalance)].filter(Boolean);
  return g.length ? ' They get ' + g.join(' and ') + ' for joining.' : '';
}

/* ---------- settings ---------- */
function drawSettings() {
  const r = club.rules, box = $('p-settings');
  const offerRow = (o = {}) => `<div class="offer"><div class="money-in"><span>₹</span><input class="input" data-o="pay" inputmode="decimal" placeholder="Pay" aria-label="Customer pays" value="${o.pay ? plain(o.pay) : ''}" /></div><span>gets</span>
    <div class="money-in"><span>₹</span><input class="input" data-o="get" inputmode="decimal" placeholder="Value" aria-label="Card gets" value="${o.get ? plain(o.get) : ''}" /></div>
    <button class="icon-btn sm" type="button" data-del-o aria-label="Remove offer"><svg viewBox="0 0 512 512" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="40" d="M368 368L144 144M368 144L144 368"/></svg></button></div>`;
  box.innerHTML = `<form id="set-form" novalidate>
    ${amAdmin ? `<div class="set-grid">
      <div class="f"><label for="s-name">Restaurant name</label><input class="input" id="s-name" maxlength="80" value="${esc(club.name)}" /></div>
      <div class="f"><label for="s-slug">Address</label><div class="addr-in"><span>${esc(HOST)}</span><input class="input" id="s-slug" maxlength="30" value="${esc(club.slug || club.id)}" autocapitalize="none" spellcheck="false" /></div>
        <p class="note addr-st" id="s-st" aria-live="polite" hidden></p><p class="f-hint">Cards with an old address keep working.</p></div></div>`
    : `<div class="f"><label>Restaurant name and address</label><p>${esc(club.name)}</p><p class="muted">${esc(HOST + (club.slug || club.id))}</p></div>`}
    <h2 class="set-h">The card holds</h2>
    <div class="seg" id="s-mode" role="group" aria-label="What the card holds" style="display:grid;width:100%;max-width:520px">
      ${[['both', 'Points and balance'], ['points', 'Points only'], ['balance', 'Balance only']].map(([v, l]) => `<button type="button" data-mode="${v}" aria-pressed="${r.mode === v}">${l}</button>`).join('')}</div>
    <p class="note" id="s-mode-note" style="margin:8px 4px 0"></p>
    <h2 class="set-h">Welcome gift</h2>
    <div class="set-grid">
      <div class="f" data-sec="points"><label for="s-wel">Points for joining</label><input class="input" id="s-wel" inputmode="numeric" value="${r.welcomePoints}" /></div>
      <div class="f" data-sec="balance"><label for="s-welb">Balance for joining (₹)</label><input class="input" id="s-welb" inputmode="decimal" value="${r.welcomeBalance ? plain(r.welcomeBalance) : 0}" /></div>
    </div>
    <p class="note" style="margin:8px 4px 0">Given once, when a new member gets their card. 0 for none.</p>
    <div data-sec="points"><h2 class="set-h">Points</h2>
    <div class="set-grid">
      <div class="f"><label for="s-earn">Points back on a bill (%)</label><input class="input" id="s-earn" inputmode="decimal" value="${r.earnPct}" /><p class="note">0 turns off points for bills.</p></div>
      <div class="f"><label for="s-pv">One point is worth (₹)</label><input class="input" id="s-pv" inputmode="decimal" value="${plain(r.pointValue)}" /></div>
    </div>
    <p class="note" id="s-eg" style="margin-top:10px"></p></div>
    <div data-sec="balance"><h2 class="set-h">Top-ups</h2>
    <p class="note" style="margin:-4px 4px 10px">Offers for set amounts, like pay ₹1,000 and get ₹1,200 on the card. Other amounts get the extra % below.</p>
    <div id="offers" style="display:flex;flex-direction:column;gap:8px">${r.offers.map(offerRow).join('')}</div>
    <button class="ghost sm" type="button" id="add-o" style="margin-top:10px">Add offer</button>
    <div class="f" style="margin-top:16px;max-width:300px"><label for="s-bonus">Extra on other top-ups (%)</label><input class="input" id="s-bonus" inputmode="decimal" value="${r.topupBonusPct}" /></div></div>
    <p class="err" id="set-msg" role="alert" hidden></p>
    <div class="set-acts"><button class="primary" type="submit" id="set-go">Save</button><span class="ok note" id="set-ok" hidden>Saved</span></div>
    <h2 class="set-h">Card links</h2>
    <p class="note" style="margin:0 4px">Each card opens <b>${esc(HOST + (club.slug || club.id))}/&lt;card id&gt;</b>. Customers enter their phone number there to see what’s on their card.</p>
  </form>`;
  const eg = () => {
    const pct = parseFloat($('s-earn').value) || 0, pv = toPaise($('s-pv').value) || 100, p = Math.floor(100000 * pct / 100 / pv);
    $('s-eg').textContent = pct ? 'A ₹1,000 bill earns ' + pts(p) + ', worth ' + rupees(p * pv) + ' off a later bill.' : 'Bills don’t earn points.';
  };
  eg(); $('set-form').addEventListener('input', eg);
  let mode = r.mode;
  const NOTE = { both: 'Points as a reward on every bill, and a prepaid balance customers top up.', points: 'A rewards card: points on every bill, used for money off later. No top-ups.', balance: 'A prepaid card: customers pay in advance and spend it here. No points.' };
  const setMode = (v) => {
    mode = v;
    $('s-mode').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.mode === v)));
    box.querySelectorAll('[data-sec=points]').forEach((x) => { x.hidden = v === 'balance'; }); box.querySelectorAll('[data-sec=balance]').forEach((x) => { x.hidden = v === 'points'; });
    $('s-mode-note').textContent = NOTE[v];
  };
  setMode(mode);
  // "Saved" shows after a save and goes away as soon as anything on the form changes again.
  const unsaved = () => { $('set-ok').hidden = true; };
  $('set-form').addEventListener('input', unsaved);
  $('s-mode').onclick = (e) => { const x = e.target.closest('[data-mode]'); if (x) { setMode(x.dataset.mode); unsaved(); } };
  // Admins: is the typed address free? (every old address of this program counts as its own)
  let st = 0, sq = 0;
  const slugIn = $('s-slug'), stOut = $('s-st');
  const addrSay = (t, ok) => { stOut.textContent = t; stOut.className = 'note addr-st' + (ok === true ? ' ok' : ok === false ? ' err' : ''); stOut.hidden = !t; };
  if (slugIn) slugIn.oninput = () => {
    slugIn.value = slugIn.value.toLowerCase().replace(/[^a-z0-9-]/g, '');
    clearTimeout(st); const my = ++sq, v = slugIn.value;
    if (v === (club.slug || club.id)) return addrSay('');
    if (!SLUG_RE.test(v) || ['admin', 'edit'].includes(v)) return addrSay('3 to 30 letters, numbers or dashes. It can’t start or end with a dash.', false);
    addrSay('Checking…');
    st = setTimeout(async () => {
      try {
        const [a, o] = await Promise.all([getDoc(doc(db, 'clubSlugs', v)), getDoc(doc(db, 'clubs', v))]);
        if (my !== sq) return;
        const taken = (a.exists() && a.data().cid !== club.id) || (o.exists() && v !== club.id);
        addrSay(HOST + v + (taken ? ' is taken.' : ' is free.'), !taken);
      } catch { if (my === sq) addrSay('Couldn’t check the address. Check your connection.', false); }
    }, 350);
  };
  $('add-o').onclick = () => { $('offers').insertAdjacentHTML('beforeend', offerRow()); $('offers').lastElementChild.querySelector('input').focus(); unsaved(); };
  $('offers').onclick = (e) => { const b = e.target.closest('[data-del-o]'); if (b) { b.parentElement.remove(); unsaved(); } };
  $('set-form').addEventListener('submit', async (e) => {
    e.preventDefault(); $('set-msg').hidden = true; $('set-ok').hidden = true;
    const say = (t) => { $('set-msg').textContent = t; $('set-msg').hidden = false; };
    const offers = [];
    for (const row of $('offers').children) {
      const pay = toPaise(row.querySelector('[data-o=pay]').value), get = toPaise(row.querySelector('[data-o=get]').value);
      if (!pay && !get) continue;
      if (!(pay > 0) || !(get >= pay)) return say('Each offer needs an amount to pay and a value at least as big.');
      if (get > pay * 3) return say('An offer can give at most 3 times what’s paid.');
      offers.push({ pay, get });
    }
    const rules = { mode, earnPct: parseFloat($('s-earn').value) || 0, pointValue: toPaise($('s-pv').value), welcomePoints: parseInt($('s-wel').value, 10) || 0, welcomeBalance: toPaise($('s-welb').value) || 0, offers, topupBonusPct: parseFloat($('s-bonus').value) || 0 };
    if (!(rules.pointValue > 0)) return say('Enter what one point is worth.');
    const name = amAdmin ? $('s-name').value.trim() : undefined; if (amAdmin && !name) return say('Enter the restaurant’s name.');
    const slug = amAdmin ? $('s-slug').value.trim() : '';
    if (slugIn && stOut.textContent === 'Checking…') return say('Still checking the address. Try again in a moment.');
    await spin($('set-go'), async () => {
      try {
        if (amAdmin && slug !== (club.slug || club.id)) await call('address', { club: club.id, slug });
        await call('rules', { club: club.id, name, rules }); await loadClub(club.id); $('as-name').textContent = club.name; drawHead(); drawSettings(); $('set-ok').hidden = false;
      } catch (x) { say(x.message); }
    });
  });
}

/* ---------- admin: every program ---------- */
let programs = [];
async function drawAdmin() {
  const box = $('admin-list');
  box.innerHTML = '<div class="panel empty"><span class="loader" role="status" aria-label="Loading"></span></div>';
  try {
    programs = (await getDocs(collection(db, 'clubs'))).docs.map((d) => ({ ...d.data(), id: d.id, slug: d.data().slug || d.id })).sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
    await Promise.all(programs.map(async (p) => {
      const m = await getDocs(collection(db, 'clubs', p.id, 'members'));
      p.nMembers = m.size; p.points = 0; p.balance = 0;
      m.forEach((d) => { p.points += d.data().points || 0; p.balance += d.data().balance || 0; });
    }));
    const tot = (k) => programs.reduce((a, p) => a + (p[k] || 0), 0);
    $('admin-sum').innerHTML = `<div><b>${programs.length}</b><span>program${programs.length === 1 ? '' : 's'}</span></div><div><b>${tot('nMembers')}</b><span>members</span></div><div><b>${rupees(tot('balance'))}</b><span>balance held</span></div>`;
    box.innerHTML = programs.length ? '<div class="group">' + programs.map((p) => `<div class="row a-row">
        <div class="nm"><b>${esc(p.name)}</b><small>${esc(HOST + p.slug)} · ${usernameOf(p.email) ? 'username <span class="mono">' + esc(usernameOf(p.email)) + '</span>' : esc(p.email || '')} · since ${date(p.createdAt)}</small>
          <small>${p.nMembers} member${p.nMembers === 1 ? '' : 's'} · ${pts(p.points)} · ${rupees(p.balance)} balance</small></div>
        <div class="a-acts"><a class="primary" href="${dashUrl(p.id)}">Open</a>${usernameOf(p.email) ? `<button class="ghost sm" type="button" data-login="${esc(p.id)}">Login</button><button class="ghost sm" type="button" data-pw="${esc(p.id)}">New password</button>` : ''}<button class="ghost sm danger" type="button" data-del="${p.id}">Delete</button></div></div>`).join('') + '</div>'
      : msgPanel('No programs yet.');
    box.onclick = (e) => {
      const l = e.target.closest('[data-login]'); if (l) return showLogin(programs.find((p) => p.id === l.dataset.login), l);
      const b = e.target.closest('[data-pw]'); if (b) return openPw(programs.find((p) => p.id === b.dataset.pw));
      const d = e.target.closest('[data-del]'); if (d) delProgram(programs.find((p) => p.id === d.dataset.del), d);
    };
  } catch (e) { console.error(e); box.innerHTML = msgPanel('Couldn’t load the programs. Refresh to try again.'); }
}

// Add a program: the owner's username login (made new, or an existing tappy order login) and the program.
let slugTouched = false, userTouched = false, slugSeq = 0;
const newMsg = (t) => { $('new-msg').textContent = t || ''; $('new-msg').hidden = !t; };
async function freeSlug(base) {
  for (let n = 1; n <= 30; n++) {
    const end = n === 1 ? '' : '-' + n, s = base.slice(0, 30 - end.length).replace(/-+$/, '') + end;
    if (!SLUG_RE.test(s) || s === 'admin' || s === 'edit') continue;
    if (!(await getDoc(doc(db, 'clubSlugs', s))).exists()) return s;
  }
  return null;
}
async function checkSlug() {
  const st = $('n-st'), my = ++slugSeq, typed = $('n-slug').value.trim(), base = slugTouched ? typed : slugify($('n-name').value);
  const say = (t, ok) => { st.textContent = t; st.className = 'note addr-st' + (ok === true ? ' ok' : ok === false ? ' err' : ''); st.hidden = !t; };
  if (!base) return say('');
  if (slugTouched && !SLUG_RE.test(typed)) return say('3 to 30 letters, numbers or dashes. It can’t start or end with a dash.', false);
  say('Checking…');
  const free = await freeSlug(base).catch(() => undefined);
  if (my !== slugSeq) return;
  if (free === undefined) return say('Couldn’t check the address.', false);
  if (!slugTouched) { $('n-slug').value = free || ''; if (!userTouched) $('n-user').value = (free || '').replace(/-/g, ''); return say(free ? HOST + free + ' is free.' : '', true); }
  say(free === typed ? HOST + typed + ' is free.' : HOST + typed + ' is taken.' + (free ? ' Try ' + free + '.' : ''), free === typed);
}
let slugT = 0;
const slugSoon = () => { clearTimeout(slugT); slugT = setTimeout(checkSlug, 300); };
$('n-name').addEventListener('input', () => { if (!slugTouched) slugSoon(); });
$('n-slug').addEventListener('input', () => { slugTouched = true; $('n-slug').value = $('n-slug').value.toLowerCase().replace(/[^a-z0-9-]/g, ''); slugSoon(); });
$('n-user').addEventListener('input', () => { userTouched = true; });
$('n-gen').onclick = () => { $('n-pw').value = newPassword(); };
$('new-c').onclick = () => {
  $('new-form').reset(); slugTouched = userTouched = false; newMsg(''); $('n-st').hidden = true;
  $('n-pw').value = newPassword(); $('new-bg').classList.add('open'); $('n-name').focus();
};
const closeNew = () => $('new-bg').classList.remove('open');
$('new-no').onclick = closeNew;
$('new-bg').addEventListener('click', (e) => { if (e.target === $('new-bg')) closeNew(); });
$('new-form').addEventListener('submit', async (e) => {
  e.preventDefault(); newMsg('');
  const name = $('n-name').value.trim(), slug = $('n-slug').value.trim(), username = $('n-user').value.trim().toLowerCase(), password = $('n-pw').value;
  if (!name) return newMsg('Enter the restaurant’s name.');
  if (!SLUG_RE.test(slug)) return newMsg('Enter an address: 3 to 30 letters, numbers or dashes.');
  if (!USERNAME_RE.test(username)) return newMsg('Username: 3 to 30 letters or numbers (dots, dashes and underscores are fine).');
  await spin($('new-go'), async () => {
    try {
      const r = await api('member', { action: 'create', name, slug, username, password });
      closeNew(); drawAdmin();
      if (r.existing) { const l = await api('member', { action: 'login', club: r.club }).catch(() => ({ username, password: null })); showCred(name, username, l.password, false, true); }
      else showCred(name, username, password);
    } catch (x) { newMsg(x.message); }
  });
});
// The owner's sign-in. The admin can look it up again any time (Login); logins made before passwords were
// saved show none until the admin sets a new one.
async function showLogin(p, btn) {
  await spin(btn, async () => {
    try { const r = await api('member', { action: 'login', club: p.id }); showCred(p.name, r.username, r.password, true); }
    catch (x) { await ask('Couldn’t load the login', x.message, 'Got it', false, true); }
  });
}
// existing: the program uses a login that already runs a tappy order restaurant (same username and password).
function showCred(name, username, password, lookup, existing) {
  $('cred-title').textContent = lookup ? name : 'Send these to the owner';
  $('cred-box').innerHTML = `<span>Program</span><b>${esc(name)}</b><span>Sign in at</span><b>tappy.fyi/member</b><span>Username</span><b>${esc(username)}</b>`
    + `<span>Password</span><b>${password ? esc(password) : existing ? 'same as their tappy order one' : '<span class="muted">Not saved</span>'}</b>`;
  $('cred-note').hidden = false;
  $('cred-note').textContent = password ? 'You can see these again any time: Login, on this page.' + (existing ? ' It’s the same login as their tappy order restaurant.' : '')
    : existing ? 'It’s the same login as their tappy order restaurant.' : 'This login was made before passwords were saved. Set a new password to see it here.';
  $('cred-copy').onclick = () => navigator.clipboard.writeText(`${name}\nSign in at https://tappy.fyi/member\nUsername: ${username}` + (password ? `\nPassword: ${password}` : '')).then(() => { $('cred-copy').textContent = 'Copied'; });
  $('cred-copy').textContent = 'Copy';
  $('cred-bg').classList.add('open');
}
$('cred-ok').onclick = () => $('cred-bg').classList.remove('open');

let pwFor = null;
function openPw(p) {
  pwFor = p; $('pw-who').textContent = p.name + ' · username ' + usernameOf(p.email); $('pw-in').value = newPassword(); $('pw-msg').hidden = true;
  $('pw-bg').classList.add('open'); $('pw-in').focus();
}
$('pw-gen').onclick = () => { $('pw-in').value = newPassword(); };
$('pw-no').onclick = () => $('pw-bg').classList.remove('open');
$('pw-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const password = $('pw-in').value;
  await spin($('pw-go'), async () => {
    try { await api('member', { action: 'password', club: pwFor.id, password }); $('pw-bg').classList.remove('open'); showCred(pwFor.name, usernameOf(pwFor.email), password); }
    catch (x) { $('pw-msg').textContent = x.message; $('pw-msg').hidden = false; }
  });
});
async function delProgram(p, btn) {
  const typed = await askText('Delete ' + p.name + '?', '', 'Type ' + p.slug + ' to confirm', 'Delete');
  if (!typed) return;
  if (typed.trim().toLowerCase() !== p.slug) return ask('Not deleted', 'The address didn’t match.', 'Got it', false, true);
  await spin(btn, async () => {
    try { await api('member', { action: 'delete', club: p.id, confirm: typed.trim() }); drawAdmin(); }
    catch (x) { await ask('Couldn’t delete', x.message, 'Got it', false, true); }
  });
}
