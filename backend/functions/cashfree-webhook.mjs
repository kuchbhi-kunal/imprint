// POST /.netlify/functions/cashfree-webhook
// Cashfree calls this when a payment succeeds, even if the buyer closed the tab first.
// The order sets this URL itself (order_meta.notify_url); it can also be added in Cashfree → Developers → Webhooks.
import { json, fail } from './lib/http.mjs';
import { db } from './lib/firebase.mjs';
import { markPaid } from './lib/order.mjs';
import { webhookSignatureOk } from './lib/cashfree.mjs';

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const raw = await req.text(); // verify the exact bytes Cashfree signed
  if (!webhookSignatureOk(raw, req.headers.get('x-webhook-timestamp'), req.headers.get('x-webhook-signature'))) return fail(401, 'Bad signature');
  const evt = JSON.parse(raw);
  const pay = evt.data?.payment || {}, ord = evt.data?.order || {};
  if (!String(evt.type || '').startsWith('PAYMENT_SUCCESS') || pay.payment_status !== 'SUCCESS') return json(200, { ignored: evt.type });
  const orderId = String(ord.order_id || '');
  const snap = orderId && (await db().collection('orders').doc(orderId).get());
  if (!snap || !snap.exists) return json(200, { ignored: 'unknown order' });
  if (Math.round(Number(pay.payment_amount)) !== snap.data().amounts.total) { console.error('webhook amount mismatch', orderId, pay.payment_amount); return json(200, { ignored: 'amount mismatch' }); }
  const r = await markPaid(orderId, { paymentId: pay.cf_payment_id ? String(pay.cf_payment_id) : null, method: pay.payment_group || null, via: 'webhook' });
  return json(200, { status: r.status });
};
