// POST /.netlify/functions/cashfree-webhook
// Cashfree calls this when a payment succeeds, even if the buyer closed the tab first.
// The order sets this URL itself (order_meta.notify_url); it can also be added in Cashfree → Developers → Webhooks.
import { json, fail, later, ORDER_ID_RE } from './lib/http.mjs';
import { db } from './lib/firebase.mjs';
import { markPaid, afterPaid, sendConfirmation } from './lib/order.mjs';
import { webhookSignatureOk, webhookFresh } from './lib/cashfree.mjs';

export default async (req, context) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const raw = await req.text(); // verify the exact bytes Cashfree signed
  const ts = req.headers.get('x-webhook-timestamp');
  if (!webhookSignatureOk(raw, ts, req.headers.get('x-webhook-signature'))) return fail(401, 'Bad signature');
  if (!webhookFresh(ts)) { console.error('webhook too old or from the future', ts); return fail(401, 'Stale webhook'); }
  const evt = JSON.parse(raw);
  const pay = evt.data?.payment || {}, ord = evt.data?.order || {};
  if (!String(evt.type || '').startsWith('PAYMENT_SUCCESS') || pay.payment_status !== 'SUCCESS') return json(200, { ignored: evt.type });
  const orderId = String(ord.order_id || '');
  if (!ORDER_ID_RE.test(orderId)) return json(200, { ignored: 'unknown order' });
  const snap = await db().collection('orders').doc(orderId).get();
  if (!snap.exists) return json(200, { ignored: 'unknown order' });
  const o = snap.data();
  if (Math.round(Number(pay.payment_amount)) !== o.amounts.total) { console.error('webhook amount mismatch', orderId, pay.payment_amount); return json(200, { ignored: 'amount mismatch' }); }
  const payment = { paymentId: pay.cf_payment_id ? String(pay.cf_payment_id) : null, method: pay.payment_group || null, via: 'webhook' };
  const r = await markPaid(orderId, payment);
  if (r.fresh || r.late) await later(context, afterPaid(orderId, r, payment));
  // Paid earlier but the confirmation email never went out (e.g. the email service was down): Cashfree retries
  // its webhook, so send it now — but only once the order has been paid for a couple of minutes.
  else if (r.status === 'paid' && !o.emails?.confirmed && o.paidAt?.toMillis && Date.now() - o.paidAt.toMillis() > 120e3) {
    await later(context, sendConfirmation(orderId, o));
  }
  return json(200, { status: r.status });
};
