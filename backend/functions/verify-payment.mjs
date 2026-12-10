// POST /.netlify/functions/verify-payment
// Called by the browser after the Cashfree checkout closes, and by the order page after a redirect.
// Asks Cashfree directly whether the order is paid (never trusts the browser), then marks it paid.
import { db, userFrom } from './lib/firebase.mjs';
import { json, fail, readJson } from './lib/http.mjs';
import { markPaid } from './lib/order.mjs';
import { paymentStatus, mockPayments } from './lib/cashfree.mjs';

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const user = await userFrom(req);
  if (!user) return fail(401, 'Not signed in');
  const b = (await readJson(req)) || {};
  const orderId = String(b.orderId || '');
  const snap = await db().collection('orders').doc(orderId).get();
  if (!snap.exists || snap.data().uid !== user.uid) return fail(404, 'Order not found');
  const o = snap.data();
  if (o.status !== 'pending_payment') return json(200, { ok: true, orderId, status: o.status });

  let st;
  if (mockPayments && o.payment?.mock) st = b.mockPaid ? { paid: true, amount: o.amounts.total, paymentId: 'mock_' + Date.now(), method: 'mock' } : { paid: false, status: 'ACTIVE' };
  else {
    try { st = await paymentStatus(orderId); }
    catch (e) { console.error(e); return fail(502, 'Couldn’t confirm the payment yet. If money was taken, your order will update within a few minutes.'); }
  }
  if (!st.paid) return json(200, { ok: false, orderId, status: 'unpaid' });
  if (Math.round(st.amount) !== o.amounts.total) { console.error('amount mismatch', orderId, st.amount, o.amounts.total); return fail(409, 'Payment amount doesn’t match the order. We’ll look into it.'); }
  const r = await markPaid(orderId, { paymentId: st.paymentId, method: st.method, via: 'checkout' });
  if (r.status === 'paid' || r.already) return json(200, { ok: true, orderId, status: 'paid' });
  return fail(409, 'Order is ' + r.status);
};
