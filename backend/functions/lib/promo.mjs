// Promo codes live in Firestore: promos/{CODE} (code in capitals). Nobody can read them from a browser.
// Fields: kind ('each' | 'percent' | 'flat'), value, freeShipping, active, adminOnly, maxUses, uses, expiresAt, note,
//         perCustomer (optional: how many orders one email / phone number may place with it).
//         visible (shown in the cart's list of codes), description (shown under the code in that list).
// A use is reserved when the order is created (so a limited code can't be spent twice at once) and given back if the order expires unpaid.
// Create or edit them in /admin → Settings (or the Firebase console → Firestore → promos).
import { db } from './firebase.mjs';

export const cleanCode = (c) => String(c || '').trim().toUpperCase().replace(/\s+/g, '').slice(0, 40);

// The promo a user may use right now, or throws an Error with a customer-facing message.
export async function findPromo(rawCode, user) {
  const code = cleanCode(rawCode);
  if (!code || !/^[A-Z0-9_-]+$/.test(code)) throw new Error('That code isn’t valid.');
  const snap = await db().collection('promos').doc(code).get();
  const p = snap.exists ? snap.data() : null;
  if (!p || p.active === false) throw new Error('That code isn’t valid.');
  if (p.adminOnly) {
    const admin = user ? await db().collection('admins').doc(user.uid).get() : null;
    if (!admin?.exists) throw new Error('That code isn’t valid.'); // same message: don't reveal admin codes
  }
  const exp = p.expiresAt?.toDate ? p.expiresAt.toDate() : p.expiresAt ? new Date(p.expiresAt) : null;
  if (exp && exp < new Date()) throw new Error('That code has expired.');
  if (p.maxUses && (p.uses || 0) >= p.maxUses) throw new Error('That code has been used up.');
  if (!['each', 'percent', 'flat'].includes(p.kind) || !(Number(p.value) >= 0)) throw new Error('That code isn’t valid.');
  return { code, kind: p.kind, value: Number(p.value), freeShipping: !!p.freeShipping };
}

export const promoLabel = (p) => {
  const off = p.kind === 'each' ? `₹${p.value} per card` : !p.value ? '' : p.kind === 'percent' ? `${p.value}% off` : `₹${p.value} off`;
  return off && p.freeShipping ? off + ' + free shipping' : off || (p.freeShipping ? 'Free shipping' : 'No discount');
};

// Inside the create-order transaction: re-checks the limits with fresh data and reserves one use.
export async function reservePromo(tx, code, contact) {
  const ref = db().collection('promos').doc(code);
  const snap = await tx.get(ref);
  const p = snap.exists ? snap.data() : null;
  if (!p || p.active === false) throw new Error('That code isn’t valid.');
  if (p.maxUses && (p.uses || 0) >= p.maxUses) throw new Error('That code has been used up.');
  if (p.perCustomer) {
    const orders = db().collection('orders');
    const live = (q) => tx.get(q).then((r) => r.docs.filter((d) => !['expired', 'cancelled'].includes(d.data().status)).length);
    const byEmail = await live(orders.where('amounts.promo', '==', code).where('contact.email', '==', contact.email));
    const byPhone = await live(orders.where('amounts.promo', '==', code).where('contact.phone', '==', contact.phone));
    if (Math.max(byEmail, byPhone) >= p.perCustomer) throw new Error('You’ve already used this code.');
  }
  tx.set(ref, { uses: (p.uses || 0) + 1 }, { merge: true });
}

// Codes the admin has made visible and that anyone could use right now, for the cart's list.
export async function visiblePromos() {
  const snap = await db().collection('promos').where('visible', '==', true).get();
  const now = new Date();
  return snap.docs.map((d) => ({ code: d.id, ...d.data() })).filter((p) => {
    const exp = p.expiresAt?.toDate ? p.expiresAt.toDate() : p.expiresAt ? new Date(p.expiresAt) : null;
    return p.active !== false && !p.adminOnly && !(exp && exp < now) && !(p.maxUses && (p.uses || 0) >= p.maxUses)
      && ['each', 'percent', 'flat'].includes(p.kind) && Number(p.value) >= 0;
  }).map((p) => ({ code: p.code, label: promoLabel({ kind: p.kind, value: Number(p.value), freeShipping: !!p.freeShipping }), description: String(p.description || '').slice(0, 200) }));
}
