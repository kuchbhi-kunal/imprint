// POST /.netlify/functions/member-card   (no sign-in: this is the customer's own card page)
// tappy.fyi/member/<restaurant address>/<card id> is written on the card. Anyone who taps it sees the restaurant's name;
// only someone who types the phone number the card is registered to sees its points, balance and recent history.
//   { addr, code }          -> { club: { name, slug, page }, status: 'active'|'new'|'blocked'|'none' }
//   { addr, code: 'demo' }  -> the page with no card (status 'demo'): the page shows a sample member
//   { addr, code, phone }   -> also { member: { first, points, balance, pointValue, history: [...] } }
// Wrong numbers count on the card (shared with spending at the counter): 5 wrong and it pauses for an hour.
import { db } from './lib/firebase.mjs';
import { json, fail, readJson, allow, clientIp } from './lib/http.mjs';
import { normPhone, cleanRules } from './member.mjs';

const MAX_TRIES = 5, LOCK_MS = 3600e3;

export default async (req, context) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const b = (await readJson(req)) || {};
  const addr = String(b.addr || '').toLowerCase(), code = String(b.code || '').toLowerCase();
  if (!/^[a-z0-9-]{3,30}$/.test(addr) || !(code === 'demo' || /^[a-z0-9]{6}$/.test(code))) return json(200, { status: 'none' });
  const alias = await db().collection('clubSlugs').doc(addr).get();
  const cid = alias.exists ? alias.data().cid : addr;
  const cs = await db().collection('clubs').doc(cid).get();
  if (!cs.exists) return json(200, { status: 'none' });
  const club = cs.data(), out = { club: { name: club.name, slug: club.slug, page: club.page || null, mode: cleanRules(club.rules).mode } };
  if (code === 'demo') return json(200, { ...out, status: 'demo' });
  const cRef = cs.ref.collection('cards').doc(code), c = (await cRef.get()).data();
  if (!c) return json(200, { ...out, status: 'none' });
  if (c.status !== 'active') return json(200, { ...out, status: c.status });
  out.status = 'active';
  if (b.phone === undefined) return json(200, out);

  if (!(await allow('mcard|' + clientIp(req, context), 30, 3600))) return fail(429, 'Too many tries. Please wait a while.');
  const lockedUntil = c.lockedUntil?.toMillis?.() || 0;
  if (lockedUntil > Date.now()) return fail(429, 'Too many wrong numbers. Try again after ' + new Date(lockedUntil).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) + '.');
  const mRef = cs.ref.collection('members').doc(c.member), m = (await mRef.get()).data();
  if (!m || normPhone(b.phone) !== m.phone) {
    const tries = (c.tries || 0) + 1;
    await cRef.set(tries >= MAX_TRIES ? { tries: 0, lockedUntil: new Date(Date.now() + LOCK_MS) } : { tries }, { merge: true });
    return fail(403, tries >= MAX_TRIES ? 'Too many wrong numbers. Try again in an hour.' : 'That number doesn’t match this card. Use the number you gave when you got it.');
  }
  if (c.tries) await cRef.set({ tries: 0 }, { merge: true });
  const tx = await mRef.collection('tx').orderBy('at', 'desc').limit(20).get();
  const rules = cleanRules(club.rules);
  out.member = {
    first: m.first, points: m.points || 0, balance: m.balance || 0, pointValue: rules.pointValue, mode: rules.mode,
    history: tx.docs.map((d) => { const t = d.data(); return { kind: t.kind, points: t.points || 0, amount: t.amount || 0, bill: t.bill || 0, paid: t.paid || 0, at: t.at?.toMillis?.() || 0 }; }),
  };
  return json(200, out);
};
