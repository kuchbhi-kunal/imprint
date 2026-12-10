// Promo codes live in Firestore: promos/{CODE} (code in capitals). Nobody can read them from a browser.
// Fields: kind ('each' | 'percent' | 'flat'), value, freeShipping, active, adminOnly, maxUses, uses, expiresAt, note.
// Create or edit them in the Firebase console → Firestore → promos.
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

export const promoLabel = (p) =>
  (p.kind === 'each' ? `₹${p.value} per card` : p.kind === 'percent' ? `${p.value}% off` : `₹${p.value} off`) +
  (p.freeShipping ? ' + free shipping' : '');
