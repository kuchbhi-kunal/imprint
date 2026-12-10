// Runs every hour (Netlify scheduled function). Housekeeping:
// - unpaid orders older than a day become "expired": their uploaded files are deleted and any promo use they
//   reserved is given back. (If Cashfree money still arrives later, it's recorded and the admin is emailed.)
// - old rate-limit counters are deleted.
import { db } from './lib/firebase.mjs';
import { expireOrder } from './lib/order.mjs';

export const config = { schedule: '@hourly' };

export default async () => {
  if (!process.env.FIREBASE_PROJECT_ID) return new Response(null, { status: 204 });
  const cutoff = Date.now() - 24 * 3600e3;
  const snap = await db().collection('orders').where('status', '==', 'pending_payment').limit(300).get();
  let expired = 0;
  for (const d of snap.docs) {
    const t = d.data().createdAt?.toMillis?.() || 0;
    if (t && t < cutoff && (await expireOrder(d.id))) expired++;
  }
  const old = await db().collection('ratelimits').where('until', '<', new Date()).limit(400).get();
  if (!old.empty) { const b = db().batch(); old.docs.forEach((x) => b.delete(x.ref)); await b.commit(); }
  console.log('[expire-orders]', { expired, ratelimitsDeleted: old.size });
  return new Response(null, { status: 204 });
};
