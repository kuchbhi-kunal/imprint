// POST /.netlify/functions/find-order   { orderId, email }
// "Find my order": if the number and email match a paid order, email that order's private link to that address.
// The answer is the same either way, so it can't be used to check who ordered what.
import { db, FieldValue } from './lib/firebase.mjs';
import { json, fail, readJson, allow, clientIp, later } from './lib/http.mjs';
import { ORDER_ID } from './lib/order-link.mjs';
import { emailCustomer } from './lib/notify.mjs';

const SAME = { ok: true, message: 'If that matches an order, we’ve emailed you a link to it. Check your inbox (and spam).' };

export default async (req, context) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const body = (await readJson(req)) || {};
  const orderId = String(body.orderId || '').trim().toUpperCase().replace(/\s+/g, '');
  const email = String(body.email || '').trim().toLowerCase();
  if (!ORDER_ID.test(orderId) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(400, 'Enter your order number (like IMP-AB12-CD34) and email.');

  if (!(await allow('find:' + clientIp(req, context), 10, 600))) return fail(429, 'Too many tries. Please wait a few minutes.');
  // The lookup and email run after we answer, so the reply looks the same (and takes as long) either way.
  await later(context, lookup(orderId, email));
  return json(200, SAME);
};

async function lookup(orderId, email) {
  const ref = db().collection('orders').doc(orderId);
  const snap = await ref.get();
  const o = snap.exists ? snap.data() : null;
  const match = o && !['pending_payment', 'expired'].includes(o.status) && String(o.contact?.email || '').trim().toLowerCase() === email;
  const last = o?.linkSentAt?.toMillis?.() || 0;
  if (match && Date.now() - last > 60_000) { // at most one email a minute per order
    await ref.update({ linkSentAt: FieldValue.serverTimestamp() });
    const sent = await emailCustomer('link', orderId, o).catch((e) => { console.error('[find-order]', e.message); return false; });
    if (sent) await ref.update({ 'emails.link': new Date().toISOString() }).catch(() => {}); // shown in the dashboard
  }
}
