// POST /.netlify/functions/razorpay-webhook
// Razorpay calls this when a payment is captured, even if the buyer closed the tab first.
// Set it up in Razorpay → Settings → Webhooks with events: payment.captured, order.paid.
import { json, fail } from './lib/http.mjs';
import { markPaid } from './lib/order.mjs';
import { webhookSignatureOk } from './lib/razorpay.mjs';

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const raw = await req.text();
  if (!webhookSignatureOk(raw, req.headers.get('x-razorpay-signature'))) return fail(401, 'Bad signature');
  const evt = JSON.parse(raw);
  if (!['payment.captured', 'order.paid'].includes(evt.event)) return json(200, { ignored: evt.event });
  const p = evt.payload?.payment?.entity || {};
  const orderId = p.notes?.orderId || evt.payload?.order?.entity?.receipt;
  if (!orderId) return json(200, { ignored: 'no order id' });
  const r = await markPaid(orderId, { razorpayOrderId: p.order_id, razorpayPaymentId: p.id, method: p.method, via: 'webhook' });
  return json(200, { status: r.status });
};
