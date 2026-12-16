// POST /.netlify/functions/notify-status  { orderId }
// Called by the admin page after saving an order. Emails the customer once when it becomes Shipped (only once a
// tracking number is filled in), again if the tracking number changes after that, and once when it becomes Delivered.
// Admins can trigger it, and members for orders they can see.
import { db, userFrom } from './lib/firebase.mjs';
import { json, fail, readJson, ORDER_ID_RE } from './lib/http.mjs';
import { emailCustomer } from './lib/notify.mjs';

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const user = await userFrom(req);
  if (!user) return fail(401, 'Not signed in');
  const orderId = String(((await readJson(req)) || {}).orderId || '');
  if (!ORDER_ID_RE.test(orderId)) return fail(404, 'Order not found');
  const ref = db().collection('orders').doc(orderId);
  const snap = await ref.get();
  if (!snap.exists) return fail(404, 'Order not found');
  const o = snap.data();
  const admin = (await db().collection('admins').doc(user.uid).get()).exists;
  if (!admin) { // members: only orders they can see (shared, or all while "Members see all orders" is on)
    const team = (await db().collection('members').doc(user.uid).get()).exists;
    const all = team && o.shared !== true && (await db().collection('settings').doc('team').get()).data()?.allOrders === true;
    if (!team || !(o.shared === true || all)) return fail(404, 'Order not found');
  }
  if (!['shipped', 'delivered'].includes(o.status)) return json(200, { sent: false, reason: 'no email for ' + o.status });
  const number = String(o.tracking?.number || '').trim();
  if (o.status === 'shipped') {
    if (!number) return json(200, { sent: false, reason: 'add a tracking number' });
    // Already told them it shipped, but the tracking number has changed since: send the new one.
    if (o.emails?.shipped) {
      if (o.emails.shippedTracking === number) return json(200, { sent: false, reason: 'already emailed' });
      const sent = await emailCustomer('tracking', orderId, o);
      if (sent) await ref.update({ 'emails.tracking': new Date().toISOString(), 'emails.shippedTracking': number });
      return json(200, { sent, kind: 'tracking' });
    }
  } else if (o.emails?.[o.status]) return json(200, { sent: false, reason: 'already emailed' });
  const sent = await emailCustomer(o.status, orderId, o);
  if (sent) await ref.update({ ['emails.' + o.status]: new Date().toISOString(), ...(o.status === 'shipped' ? { 'emails.shippedTracking': number } : {}) });
  return json(200, { sent, kind: o.status });
};
