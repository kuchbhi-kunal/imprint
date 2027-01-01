// POST /.netlify/functions/member
// tappy member: a restaurant's membership cards. Every change to cards, members, points and balance happens here,
// on the server; browsers can only read (backend/firestore.rules). Owners act on their own club; imprint admins
// (admins/{uid}) on any. Nothing records which of the two did it: restaurants never see admin activity.
//
// Data:
//   clubs/{cid}                 { uid, slug, name, email, rules, createdAt, updatedAt }   cid = its first address
//   clubSlugs/{address}         { cid }   every address a club has had (cards keep working after a rename)
//   clubOwners/{uid}            { cid }
//   clubs/{cid}/cards/{code}    { status: 'new'|'active'|'blocked', member, createdAt, activatedAt, tries, lockedUntil }
//   clubs/{cid}/members/{mid}   { first, last, dob, phone, email, card, points, balance, visits, joinedAt, lastAt }
//   clubs/{cid}/members/{mid}/tx/{id}  { kind, points, amount, bill, paid, note, at, after: { points, balance } }
// Money is in paise. Points are whole numbers; rules.pointValue says what one point is worth (paise).
//
// Actions (body.action):
//   owner or admin: rules, activate, remove, earn, topup, spend, adjust, edit, replace, block, unblock
//   admin only:     create, password, login (look up the owner's username and password), delete
import { auth, db, bucket, userFrom, FieldValue } from './lib/firebase.mjs';
import { json, fail, readJson } from './lib/http.mjs';
import { saveLogin, readLogin, forgetLogin } from './lib/creds.mjs';

const OWNER_DOMAIN = 'owners.tappy.fyi';
const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,29}$/;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;
const TAKEN = new Set(['admin', 'edit']); // tappy.fyi/member/admin
const CODE_RE = /^[a-z0-9]{6}$/;
const ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789'; // no 0/o, 1/l/i: people read card IDs aloud
const MAX_TRIES = 5, LOCK_MS = 3600e3; // wrong phone numbers on one card, then it pauses for an hour

// mode: what the card holds. 'points' (rewards only), 'balance' (prepaid money only) or 'both'.
export const MODES = ['both', 'points', 'balance'];
export const DEFAULT_RULES = { mode: 'both', earnPct: 5, pointValue: 100, welcomePoints: 0, welcomeBalance: 0, offers: [], topupBonusPct: 0 };
export const usesPoints = (rules) => rules.mode !== 'balance';
export const usesBalance = (rules) => rules.mode !== 'points';
const clip = (v, n) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, n);
const int = (v) => (Number.isFinite(+v) ? Math.round(+v) : NaN);
const now = () => FieldValue.serverTimestamp();
// The program's History (clubs/{cid}/logs): who did what and when. by: 'staff' (the owner's login at the counter)
// or 'customer' (their own card page). What imprint admins do is never written. Never blocks the action itself.
export function clubLog(ref, by, kind, text, extra = {}) {
  return ref.collection('logs').add({ at: now(), by, kind, text: String(text).slice(0, 300), card: extra.card || '', member: extra.member || '' })
    .catch((e) => console.error('[member log]', e));
}
const rs = (paise) => '₹' + ((paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const ps = (n) => (n || 0).toLocaleString('en-IN') + ' pt' + (Math.abs(n) === 1 ? '' : 's');
const signed = (v, f) => (v > 0 ? '+' : '−') + f(Math.abs(v));
// Card IDs always mix letters and numbers (e.g. k7m2qx), so they read as an ID.
const randomCode = () => {
  for (;;) {
    const b = new Uint8Array(6); crypto.getRandomValues(b);
    const c = Array.from(b, (x) => ALPHA[x % ALPHA.length]).join('');
    if (/[a-z]/.test(c) && /\d/.test(c)) return c;
  }
};
// Makes n new, unused card IDs for a program.
async function makeCards(ref, n) {
  const made = [];
  for (let tries = 0; made.length < n && tries < n * 5; tries++) {
    const code = randomCode(), cRef = ref.collection('cards').doc(code);
    try { await cRef.create({ status: 'new', member: null, createdAt: now() }); made.push(code); }
    catch (e) { if (e.code !== 6 && !/already exists/i.test(e.message)) throw e; } // taken: try another
  }
  return made;
}
// Every new program starts with this many free cards.
const FREE_CARDS = 10;

// Phone numbers are kept as +<country><number>. A plain 10-digit number is Indian.
export function normPhone(v) {
  const s = String(v ?? '').replace(/[\s()-]/g, '');
  if (/^(?:\+?91|0)?[6-9]\d{9}$/.test(s)) return '+91' + s.slice(-10);
  if (/^\+\d{8,15}$/.test(s)) return s;
  return '';
}
export const cleanRules = (r = {}) => {
  const pct = (v, max) => Math.min(max, Math.max(0, Math.round((+v || 0) * 100) / 100));
  const offers = (Array.isArray(r.offers) ? r.offers : []).slice(0, 10)
    .map((o) => ({ pay: int(o?.pay), get: int(o?.get) }))
    .filter((o) => o.pay > 0 && o.get >= o.pay && o.get <= o.pay * 3 && o.pay <= 10000000)
    .sort((a, b) => a.pay - b.pay);
  return {
    mode: MODES.includes(r.mode) ? r.mode : 'both',
    earnPct: pct(r.earnPct ?? DEFAULT_RULES.earnPct, 100),
    pointValue: Math.min(100000, Math.max(1, int(r.pointValue) || DEFAULT_RULES.pointValue)),
    welcomePoints: Math.min(100000, Math.max(0, int(r.welcomePoints) || 0)),
    welcomeBalance: Math.min(1000000, Math.max(0, int(r.welcomeBalance) || 0)), // paise, up to ₹10,000
    offers,
    topupBonusPct: pct(r.topupBonusPct, 200),
  };
};
// What a top-up of `paid` puts on the card: the matching offer, else the general bonus %.
export function topupGets(paid, rules) {
  const o = rules.offers.find((x) => x.pay === paid);
  if (o) return o.get;
  return paid + Math.floor((paid * rules.topupBonusPct) / 100);
}
export const earnPoints = (bill, rules) => Math.floor((bill * rules.earnPct) / 100 / rules.pointValue);

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const user = await userFrom(req);
  if (!user || user.firebase?.sign_in_provider === 'anonymous') return fail(401, 'Please sign in again.');
  const b = (await readJson(req)) || {};
  const admin = (await db().collection('admins').doc(user.uid).get()).exists;
  const pending = []; // History lines still being written: waited for before the reply, so none are lost
  try {
    if (['create', 'password', 'login', 'delete'].includes(b.action)) {
      if (!admin) return fail(403, 'Admins only');
      return await adminAction(b);
    }
    // The club: an admin names it; an owner always gets their own.
    let cid = clip(b.club, 30).toLowerCase();
    if (!admin) { const o = await db().collection('clubOwners').doc(user.uid).get(); cid = o.exists ? o.data().cid : ''; }
    if (!cid) return fail(403, 'This account doesn’t have a membership program.');
    const ref = db().collection('clubs').doc(cid), snap = await ref.get();
    if (!snap.exists) return fail(404, 'Program not found.');
    const club = { ...snap.data(), id: cid, ref };
    club.log = admin ? () => {} : (kind, text, extra) => { pending.push(clubLog(ref, 'staff', kind, text, extra)); };
    club.rules = cleanRules(club.rules);
    const fn = ACTIONS[b.action];
    if (!fn) return fail(400, 'Unknown action');
    if (b.action === 'cards' && !admin) return fail(403, 'Ask imprint for more member pages.'); // extra pages are paid: admins make them
    const res = await fn(club, b, admin);
    await Promise.all(pending);
    return res;
  } catch (e) {
    await Promise.all(pending); // a failed try (wrong number) is still logged
    if (e.userMessage) return fail(e.status || 400, e.userMessage);
    console.error('[member]', b.action, e);
    return fail(500, 'Something went wrong. Please try again.');
  }
};

const oops = (msg, status = 400) => Object.assign(new Error(msg), { userMessage: msg, status });

/* ---------- owner (or admin) actions ---------- */
async function memberRef(club, mid) {
  const id = clip(mid, 40);
  if (!id) throw oops('Member not found.', 404);
  return club.ref.collection('members').doc(id);
}
// One change to a member's points and/or balance, with its line in their history, in one transaction.
async function change(club, mid, fn) {
  const mRef = await memberRef(club, mid);
  return db().runTransaction(async (tx) => {
    const s = await tx.get(mRef);
    if (!s.exists) throw oops('Member not found.', 404);
    const m = s.data();
    const card = m.card ? await tx.get(club.ref.collection('cards').doc(m.card)) : null;
    const res = await fn(m, tx, card);
    const points = (m.points || 0) + (res.points || 0), balance = (m.balance || 0) + (res.amount || 0);
    if (points < 0) throw oops('Not enough points.');
    if (balance < 0) throw oops('Not enough balance.');
    const upd = { points, balance, ...(res.visit ? { visits: FieldValue.increment(1), lastAt: now() } : {}), ...(res.member || {}) };
    tx.update(mRef, upd);
    tx.set(mRef.collection('tx').doc(), { kind: res.kind, points: res.points || 0, amount: res.amount || 0, ...(res.bill ? { bill: res.bill } : {}),
      ...(res.paid ? { paid: res.paid } : {}), ...(res.note ? { note: res.note } : {}), at: now(), after: { points, balance } });
    return { points, balance, earned: res.points || 0, added: res.amount || 0, name: m.first + ' ' + m.last, card: m.card || '' };
  });
}
const money = (v, what) => { const n = int(v); if (!(n > 0) || n > 100000000) throw oops('Enter the ' + what + '.'); return n; };

const ACTIONS = {
  async rules(club, b, admin) {
    const name = admin ? clip(b.name, 80) : ''; // the name is changed by imprint admins only
    if (admin && b.name !== undefined && !name) throw oops('Enter the restaurant’s name.');
    await club.ref.update({ rules: cleanRules(b.rules || club.rules), ...(name ? { name } : {}), updatedAt: now() });
    club.log('settings', 'Changed the program settings');
    return json(200, { ok: true });
  },

  // A new address (tappy.fyi/member/<address>). Admins only. Every old address keeps working (clubSlugs), so cards
  // written with an old link still open the program.
  async address(club, b, admin) {
    if (!admin) throw oops('Ask imprint to change the address.', 403);
    const slug = clip(b.slug, 30).toLowerCase();
    if (!SLUG_RE.test(slug) || TAKEN.has(slug)) throw oops('The address needs 3 to 30 letters, numbers or dashes, and can’t start or end with a dash.');
    if (slug === (club.slug || club.id)) return json(200, { slug });
    const alias = db().collection('clubSlugs').doc(slug), other = db().collection('clubs').doc(slug);
    await db().runTransaction(async (tx) => {
      const [a, o] = [await tx.get(alias), await tx.get(other)];
      if ((a.exists && a.data().cid !== club.id) || (o.exists && slug !== club.id)) throw oops('tappy.fyi/member/' + slug + ' is taken. Try another address.');
      tx.set(alias, { cid: club.id }); tx.update(club.ref, { slug, updatedAt: now() });
    });
    return json(200, { slug });
  },

  // A batch of new card IDs, to be written onto NFC cards.
  async cards(club, b) {
    const n = int(b.n);
    if (!(n >= 1 && n <= 200)) throw oops('Make between 1 and 200 cards at a time.');
    return json(200, { codes: await makeCards(club.ref, n) });
  },

  // Gives a new card to a customer.
  async activate(club, b) {
    const code = clip(b.code, 6).toLowerCase();
    if (!CODE_RE.test(code)) throw oops('A card ID has 6 letters and numbers.');
    const first = clip(b.first, 40), last = clip(b.last, 40), dob = clip(b.dob, 10), phone = normPhone(b.phone), email = clip(b.email, 120).toLowerCase();
    if (!first || !last) throw oops('Enter the first and last name.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || isNaN(Date.parse(dob)) || Date.parse(dob) > Date.now() || +dob.slice(0, 4) < 1900) throw oops('Enter the date of birth.');
    if (!phone) throw oops('Enter a valid phone number.');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw oops('That email doesn’t look right.');
    const cRef = club.ref.collection('cards').doc(code), mRef = club.ref.collection('members').doc();
    const dupe = await club.ref.collection('members').where('phone', '==', phone).limit(1).get();
    if (!dupe.empty) throw oops('That phone number already has a card here (' + String(dupe.docs[0].data().card).toUpperCase() + '). Use Replace card on that member instead.');
    // A welcome gift on joining: points and/or balance, whichever the card holds.
    const welcome = usesPoints(club.rules) ? club.rules.welcomePoints : 0, welcomeBal = usesBalance(club.rules) ? club.rules.welcomeBalance : 0;
    await db().runTransaction(async (tx) => {
      const c = await tx.get(cRef);
      if (!c.exists) throw oops('There’s no card ' + code.toUpperCase() + ' in this program.', 404);
      if (c.data().status !== 'new') throw oops('Card ' + code.toUpperCase() + ' is already in use.');
      tx.update(cRef, { status: 'active', member: mRef.id, activatedAt: now() });
      tx.set(mRef, { first, last, dob, phone, email, card: code, points: welcome, balance: welcomeBal, visits: 0, joinedAt: now(), lastAt: now() });
      if (welcome || welcomeBal) tx.set(mRef.collection('tx').doc(), { kind: 'welcome', points: welcome, amount: welcomeBal, at: now(), after: { points: welcome, balance: welcomeBal } });
    });
    club.log('give', 'Gave card ' + code.toUpperCase() + ' to ' + first + ' ' + last + (welcome || welcomeBal ? ' · welcome gift ' + [welcome && ps(welcome), welcomeBal && rs(welcomeBal)].filter(Boolean).join(' + ') : ''), { card: code, member: mRef.id });
    return json(200, { member: mRef.id });
  },

  // Points for a bill, by the restaurant's earn %.
  async earn(club, b) {
    if (!usesPoints(club.rules)) throw oops('This program doesn’t use points.');
    const bill = money(b.bill, 'bill amount');
    return json(200, await change(club, b.member, (m, tx, card) => {
      if (card?.data()?.status === 'blocked') throw oops('This card is blocked.');
      return { kind: 'earn', bill, points: earnPoints(bill, club.rules), visit: true };
    }).then((r) => (club.log('earn', 'Bill of ' + rs(bill) + ' for ' + r.name + ' · +' + ps(r.earned), { card: r.card, member: b.member }), r)));
  },

  // Money paid at the counter (to the restaurant) goes on the card, with the offer or bonus.
  async topup(club, b) {
    if (!usesBalance(club.rules)) throw oops('This program doesn’t take top-ups.');
    const paid = money(b.paid, 'amount paid');
    return json(200, await change(club, b.member, (m, tx, card) => {
      if (card?.data()?.status === 'blocked') throw oops('This card is blocked.');
      return { kind: 'topup', paid, amount: topupGets(paid, club.rules) };
    }).then((r) => (club.log('topup', 'Top-up for ' + r.name + ' · paid ' + rs(paid) + ', got ' + rs(r.added), { card: r.card, member: b.member }), r)));
  },

  // Paying with points and/or balance. The customer's phone number must match the card's.
  async spend(club, b) {
    const points = Math.max(0, int(b.points) || 0), amount = Math.max(0, int(b.amount) || 0);
    if (!points && !amount) throw oops('Enter the points or amount to use.');
    if (points && !usesPoints(club.rules)) throw oops('This program doesn’t use points.');
    if (amount && !usesBalance(club.rules)) throw oops('This program doesn’t use a balance.');
    const phone = normPhone(b.phone);
    const mRef = await memberRef(club, b.member);
    // Wrong numbers are counted on the card, outside the spend transaction (so a failed try still counts).
    const m0 = (await mRef.get()).data(); if (!m0) throw oops('Member not found.', 404);
    const cRef = club.ref.collection('cards').doc(m0.card), c0 = (await cRef.get()).data() || {};
    const lockedUntil = c0.lockedUntil?.toMillis?.() || 0;
    if (lockedUntil > Date.now()) throw oops('Too many wrong numbers. This card can be used again after ' + new Date(lockedUntil).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) + '.', 429);
    if (!phone || phone !== m0.phone) {
      const tries = (c0.tries || 0) + 1;
      await cRef.set(tries >= MAX_TRIES ? { tries: 0, lockedUntil: new Date(Date.now() + LOCK_MS) } : { tries }, { merge: true });
      club.log('wrong', 'Wrong phone number at the counter for ' + m0.first + ' ' + m0.last + (tries >= MAX_TRIES ? ' · card paused for an hour' : ' (' + tries + ' of ' + MAX_TRIES + ')'), { card: m0.card, member: mRef.id });
      throw oops(tries >= MAX_TRIES ? 'Too many wrong numbers. This card is paused for an hour.' : 'That phone number doesn’t match this card.', 403);
    }
    if (c0.tries) await cRef.set({ tries: 0 }, { merge: true });
    return json(200, await change(club, b.member, (m, tx, card) => {
      if (card?.data()?.status === 'blocked') throw oops('This card is blocked.');
      return { kind: 'spend', points: -points, amount: -amount, note: points ? 'Points worth ' + (points * club.rules.pointValue / 100).toLocaleString('en-IN') + ' rupees' : '', visit: true };
    }).then((r) => (club.log('spend', r.name + ' paid with card · ' + [points && ps(points), amount && rs(amount)].filter(Boolean).join(' + '), { card: r.card, member: b.member }), r)));
  },

  // A correction by the restaurant (plus or minus), with a reason.
  async adjust(club, b) {
    const points = int(b.points) || 0, amount = int(b.amount) || 0, note = clip(b.note, 120);
    if (!points && !amount) throw oops('Enter the points or amount to change.');
    if (!note) throw oops('Add a short reason.');
    return json(200, await change(club, b.member, () => ({ kind: 'adjust', points, amount, note }))
      .then((r) => (club.log('adjust', 'Correction for ' + r.name + ' · ' + [points && signed(points, ps), amount && signed(amount, rs)].filter(Boolean).join(', ') + ' · “' + note + '”', { card: r.card, member: b.member }), r)));
  },

  async edit(club, b) {
    const mRef = await memberRef(club, b.member);
    const first = clip(b.first, 40), last = clip(b.last, 40), dob = clip(b.dob, 10), phone = normPhone(b.phone), email = clip(b.email, 120).toLowerCase();
    if (!first || !last) throw oops('Enter the first and last name.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || isNaN(Date.parse(dob))) throw oops('Enter the date of birth.');
    if (!phone) throw oops('Enter a valid phone number.');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw oops('That email doesn’t look right.');
    const dupe = await club.ref.collection('members').where('phone', '==', phone).limit(2).get();
    if (dupe.docs.some((d) => d.id !== mRef.id)) throw oops('Another member already has that phone number.');
    const old = (await mRef.get()).data();
    if (!old) throw oops('Member not found.', 404);
    await mRef.update({ first, last, dob, phone, email });
    const changed = [old.first !== first || old.last !== last ? 'name' : '', old.dob !== dob ? 'date of birth' : '', old.phone !== phone ? 'phone' : '', (old.email || '') !== email ? 'email' : ''].filter(Boolean);
    if (changed.length) club.log('edit', 'Changed ' + changed.join(', ') + ' for ' + first + ' ' + last + (changed.includes('name') ? ' (was ' + old.first + ' ' + old.last + ')' : ''), { card: old.card, member: mRef.id });
    return json(200, { ok: true });
  },

  // Lost or broken card: the member moves to a new card; the old one is blocked for good.
  async replace(club, b) {
    const code = clip(b.code, 6).toLowerCase();
    if (!CODE_RE.test(code)) throw oops('A card ID has 6 letters and numbers.');
    const mRef = await memberRef(club, b.member), nRef = club.ref.collection('cards').doc(code);
    let moved = null;
    await db().runTransaction(async (tx) => {
      const [ms, ns] = [await tx.get(mRef), await tx.get(nRef)];
      if (!ms.exists) throw oops('Member not found.', 404);
      if (!ns.exists) throw oops('There’s no card ' + code.toUpperCase() + ' in this program.', 404);
      if (ns.data().status !== 'new') throw oops('Card ' + code.toUpperCase() + ' is already in use.');
      const m = ms.data();
      if (m.card) tx.update(club.ref.collection('cards').doc(m.card), { status: 'blocked' });
      tx.update(nRef, { status: 'active', member: mRef.id, activatedAt: now() });
      tx.update(mRef, { card: code });
      tx.set(mRef.collection('tx').doc(), { kind: 'move', points: 0, amount: 0, note: 'Moved from card ' + String(m.card || '').toUpperCase() + ' to ' + code.toUpperCase(), at: now(), after: { points: m.points || 0, balance: m.balance || 0 } });
      moved = m;
    });
    club.log('replace', 'Moved ' + moved.first + ' ' + moved.last + ' from card ' + String(moved.card || '').toUpperCase() + ' to ' + code.toUpperCase() + ' · old card blocked', { card: code, member: mRef.id });
    return json(200, { ok: true });
  },
  async block(club, b) { return setBlocked(club, b, true); },
  async unblock(club, b) { return setBlocked(club, b, false); },

  // Deletes a member and their history, and frees their card so it can be given to someone new.
  // Old cards they were moved off (lost cards) stay blocked, just no longer tied to anyone.
  async remove(club, b) {
    const mRef = await memberRef(club, b.member);
    const snap = await mRef.get();
    if (!snap.exists) throw oops('Member not found.', 404);
    const txs = await mRef.collection('tx').get();
    for (let i = 0; i < txs.docs.length; i += 400) {
      const batch = db().batch(); txs.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref)); await batch.commit();
    }
    const old = await club.ref.collection('cards').where('member', '==', mRef.id).get();
    await db().runTransaction(async (t) => {
      const cur = await t.get(mRef);
      if (!cur.exists) return;
      for (const c of old.docs) {
        if (c.id === cur.data().card) t.update(c.ref, { status: 'new', member: null, activatedAt: null, tries: 0, lockedUntil: null, pageTries: 0, pageLockedUntil: null });
        else t.update(c.ref, { member: null });
      }
      t.delete(mRef);
    });
    const g = snap.data(), lost = [g.points && ps(g.points), g.balance && rs(g.balance)].filter(Boolean);
    club.log('remove', 'Deleted member ' + g.first + ' ' + g.last + ' · card ' + String(g.card || '').toUpperCase() + ' freed' + (lost.length ? ' · ' + lost.join(' + ') + ' removed' : ''), { card: g.card });
    return json(200, { freed: g.card || null });
  },
};
async function setBlocked(club, b, on) {
  const mRef = await memberRef(club, b.member), m = (await mRef.get()).data();
  if (!m?.card) throw oops('Member not found.', 404);
  await club.ref.collection('cards').doc(m.card).update({ status: on ? 'blocked' : 'active', tries: 0, lockedUntil: null });
  club.log(on ? 'block' : 'unblock', (on ? 'Blocked' : 'Unblocked') + ' card ' + m.card.toUpperCase() + ' (' + m.first + ' ' + m.last + ')', { card: m.card, member: mRef.id });
  return json(200, { ok: true });
}

/* ---------- admin actions (tappy.fyi/member/admin) ---------- */
async function adminAction(b) {
  if (b.action === 'create') {
    const name = clip(b.name, 80), slug = clip(b.slug, 30).toLowerCase(), username = clip(b.username, 30).toLowerCase(), password = String(b.password || '');
    if (!name) throw oops('Enter the restaurant’s name.');
    if (!SLUG_RE.test(slug) || TAKEN.has(slug)) throw oops('The address needs 3 to 30 letters, numbers or dashes, and can’t start or end with a dash.');
    if (!USERNAME_RE.test(username)) throw oops('Username: 3 to 30 letters or numbers (dots, dashes and underscores are fine).');
    const ref = db().collection('clubs').doc(slug), alias = db().collection('clubSlugs').doc(slug);
    if ((await ref.get()).exists || (await alias.get()).exists) throw oops('tappy.fyi/member/' + slug + ' is taken. Try another address.');
    const email = `${username}@${OWNER_DOMAIN}`;
    // An existing username (e.g. the restaurant's tappy order login) can also run its membership program.
    let u = await auth().getUserByEmail(email).catch(() => null), made = false;
    if (u) {
      if ((await db().collection('clubOwners').doc(u.uid).get()).exists) throw oops('That username already runs a membership program.');
    } else {
      if (password.length < 8 || password.length > 100) throw oops('Use a password of 8 to 100 characters.');
      u = await auth().createUser({ email, password, displayName: name, emailVerified: true }); made = true;
      await saveLogin(u.uid, username, password);
    }
    try {
      await db().runTransaction(async (tx) => {
        if ((await tx.get(ref)).exists || (await tx.get(alias)).exists) throw oops('tappy.fyi/member/' + slug + ' was just taken. Try another address.');
        tx.set(ref, { uid: u.uid, slug, name, email, rules: DEFAULT_RULES, createdAt: now(), updatedAt: now() });
        tx.set(alias, { cid: slug });
        tx.set(db().collection('clubOwners').doc(u.uid), { cid: slug });
      });
    } catch (e) { if (made) { await auth().deleteUser(u.uid).catch(() => {}); await forgetLogin(u.uid); } throw e; }
    await makeCards(ref, FREE_CARDS);
    return json(200, { club: slug, username, existing: !made });
  }
  const cid = clip(b.club, 30).toLowerCase();
  const ref = SLUG_RE.test(cid) ? db().collection('clubs').doc(cid) : null, snap = ref && await ref.get();
  if (!snap?.exists) throw oops('Program not found.', 404);
  const club = snap.data();
  if (b.action === 'password') {
    const password = String(b.password || '');
    if (password.length < 8 || password.length > 100) throw oops('Use a password of 8 to 100 characters.');
    const owner = await auth().getUser(club.uid).catch(() => null);
    if (!owner) throw oops('The owner’s login no longer exists.', 404);
    if (!owner.email?.endsWith('@' + OWNER_DOMAIN)) throw oops('This owner signs in with their own email.');
    await auth().updateUser(owner.uid, { password });
    await saveLogin(owner.uid, owner.email.split('@')[0], password);
    await auth().revokeRefreshTokens(owner.uid).catch(() => {});
    return json(200, { ok: true });
  }
  if (b.action === 'login') {
    const owner = await auth().getUser(club.uid).catch(() => null);
    if (!owner?.email?.endsWith('@' + OWNER_DOMAIN)) throw oops('This owner signs in with their own email.');
    return json(200, await readLogin(owner.uid, owner.email.split('@')[0]));
  }
  if (b.action === 'delete') {
    if (clip(b.confirm, 30).toLowerCase() !== (club.slug || cid)) throw oops('Type the address, ' + (club.slug || cid) + ', to delete it.');
    await db().recursiveDelete(ref); // cards, members, history
    const aliases = await db().collection('clubSlugs').where('cid', '==', cid).get();
    const batch = db().batch();
    aliases.docs.forEach((d) => batch.delete(d.ref));
    const own = db().collection('clubOwners').doc(club.uid), o = await own.get();
    if (o.exists && o.data().cid === cid) batch.delete(own);
    await batch.commit();
    // The login goes too, unless it also runs a tappy order restaurant.
    let login = 'kept';
    const owner = await auth().getUser(club.uid).catch(() => null);
    const runsOrder = (await db().collection('restaurantOwners').doc(club.uid).get()).exists;
    if (owner?.email?.endsWith('@' + OWNER_DOMAIN) && !runsOrder) {
      await bucket().deleteFiles({ prefix: 'pages/' + club.uid + '/' }).catch(() => {});
      await auth().deleteUser(club.uid).catch(() => {}); await forgetLogin(club.uid); login = 'deleted';
    }
    return json(200, { ok: true, login });
  }
  throw oops('Unknown action');
}
