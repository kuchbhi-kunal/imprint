// POST /.netlify/functions/verify-payment
// Called by the browser right after Razorpay Checkout succeeds. Verifies the signature, then marks the order paid.
import { db, userFrom } from './lib/firebase.mjs';
import { json, fail, readJson } from './lib/http.mjs';
import { markPaid } from './lib/order.mjs';
import { paymentSignatureOk } from './lib/razorpay.mjs';

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const user = await userFrom(req);
  if (!user) return fail(401, 'Not signed in');
  const b = (await readJson(req)) || {};
  const orderId = String(b.orderId || '');
  const snap = await db().collection('orders').doc(orderId).get();
  if (!snap.exists || snap.data().uid !== user.uid) return fail(404, 'Order not found');
  const o = snap.data();
  if (b.razorpay_order_id !== o.payment.razorpayOrderId) return fail(400, 'Payment does not match this order');
  if (!paymentSignatureOk(b.razorpay_order_id, b.razorpay_payment_id, b.razorpay_signature)) return fail(400, 'Payment could not be verified');
  const r = await markPaid(orderId, {
    razorpayOrderId: b.razorpay_order_id, razorpayPaymentId: b.razorpay_payment_id, via: 'checkout',
  });
  if (r.status === 'paid' || r.already) return json(200, { ok: true, orderId });
  return fail(409, 'Order is ' + r.status);
};
