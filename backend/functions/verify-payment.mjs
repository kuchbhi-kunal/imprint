// POST /.netlify/functions/verify-payment
// Called by the browser after the Cashfree checkout closes, and by the order page after a redirect.
// Asks Cashfree directly whether the order is paid (never trusts the browser), then marks it paid.
import { db, userFrom } from './lib/firebase.mjs';
import { json, fail, readJson, later, ORDER_ID_RE } from './lib/http.mjs';
import { markPaid, afterPaid } from './lib/order.mjs';
import { paymentStatus, mockPayments } from './lib/cashfree.mjs';

export default async (req, context) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const user = await userFrom(req);
  if (!user) return fail(401, 'Not signed in');
  const b = (await readJson(req)) || {};
  const orderId = String(b.orderId || '');
  if (!ORDER_ID_RE.test(orderId)) return fail(404, 'Order not found');
  const snap = await db().collection('orders').doc(orderId).get();
  if (!snap.exists || snap.data().uid !== user.uid) return fail(404, 'Order not found');
  const o = snap.data();
  // Paid (or further along) already: nothing to ask Cashfree. Cancelled/expired orders are still checked,
  // so money that arrives late is recorded and the shop is told to refund it.
  if (!['pending_payment', 'cancelled', 'expired'].includes(o.status)) return json(200, { ok: true, orderId, status: o.status });
  if (o.status !== 'pending_payment' && o.payment?.late) return json(200, { ok: false, orderId, status: o.status });

  let st;
  if (mockPayments && o.payment?.mock) st = b.mockPaid ? { paid: true, amount: o.amounts.total, paymentId: 'mock_' + Date.now(), method: 'mock' } : { paid: false, status: 'ACTIVE' };
  else {
    try { st = await paymentStatus(orderId); }
    catch (e) { console.error(e); return fail(502, 'Couldn’t confirm the payment yet. If money was taken, your order will update within a few minutes.'); }
  }
  if (!st.paid) return json(200, { ok: false, orderId, status: o.status === 'pending_payment' ? 'unpaid' : o.status, attempting: !!st.attempting });
  if (Math.round(st.amount) !== o.amounts.total) { console.error('amount mismatch', orderId, st.amount, o.amounts.total); return fail(409, 'Payment amount doesn’t match the order. We’ll look into it.'); }
  const payment = { paymentId: st.paymentId, method: st.method, via: 'checkout' };
  const r = await markPaid(orderId, payment);
  await later(context, afterPaid(orderId, r, payment)); // emails go out after we've answered the browser
  if (r.late) return json(200, { ok: false, orderId, status: r.status, late: true });
  if (r.status === 'paid' || r.already) return json(200, { ok: true, orderId, status: r.status === 'paid' ? 'paid' : r.status });
  return fail(409, 'Order is ' + r.status);
};
