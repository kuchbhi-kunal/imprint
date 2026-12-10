// POST /.netlify/functions/notify-status  { orderId }
// Called by the admin page after saving an order. Emails the customer once when it becomes Shipped,
// and once when it becomes Delivered. Only admins can trigger it.
import { db, userFrom } from './lib/firebase.mjs';
import { json, fail, readJson } from './lib/http.mjs';
import { emailCustomer } from './lib/notify.mjs';

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const user = await userFrom(req);
  if (!user) return fail(401, 'Not signed in');
  if (!(await db().collection('admins').doc(user.uid).get()).exists) return fail(403, 'Admins only');
  const orderId = String(((await readJson(req)) || {}).orderId || '');
  const ref = db().collection('orders').doc(orderId);
  const snap = await ref.get();
  if (!snap.exists) return fail(404, 'Order not found');
  const o = snap.data();
  if (!['shipped', 'delivered'].includes(o.status)) return json(200, { sent: false, reason: 'no email for ' + o.status });
  if (o.emails?.[o.status]) return json(200, { sent: false, reason: 'already emailed' });
  const sent = await emailCustomer(o.status, orderId, o);
  if (sent) await ref.update({ ['emails.' + o.status]: new Date().toISOString() });
  return json(200, { sent });
};
