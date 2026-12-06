// POST /.netlify/functions/create-order
// Checks the cart, prices it on the server, saves the order as "pending_payment",
// opens a Razorpay order, and says where each design file should be uploaded.
import { db, userFrom, FieldValue, today } from './lib/firebase.mjs';
import { json, fail, readJson } from './lib/http.mjs';
import { cleanOrder, newOrderId, uploadPlan, Bad } from './lib/order.mjs';
import { createRazorpayOrder, publicKeyId, mockPayments } from './lib/razorpay.mjs';
import { quote } from '../../landing/js/pricing.js';

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const user = await userFrom(req);
  if (!user) return fail(401, 'Please refresh the page and try again.');

  let order;
  try { order = cleanOrder(await readJson(req)); }
  catch (e) { if (e instanceof Bad) return fail(400, e.message); throw e; }

  const cards = order.items.reduce((n, i) => n + i.qty, 0);
  const amounts = quote(cards);
  const id = newOrderId();
  const uploads = uploadPlan(id, order.items);

  let rp;
  try {
    rp = await createRazorpayOrder({ amountPaise: amounts.total * 100, receipt: id, notes: { orderId: id } });
  } catch (e) {
    console.error(e);
    return fail(502, 'Payments are unavailable right now. Please try again in a minute.');
  }

  await db().collection('orders').doc(id).set({
    uid: user.uid,
    guest: user.firebase?.sign_in_provider === 'anonymous',
    status: 'pending_payment',
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    day: today(),
    ...order,
    amounts,
    payment: { provider: 'razorpay', razorpayOrderId: rp.id, mock: !!rp.mock },
    statusHistory: [{ status: 'pending_payment', at: new Date().toISOString() }],
  });

  // Remember contact + address for next time (signed-in, non-guest accounts).
  if (user.firebase?.sign_in_provider !== 'anonymous') {
    await db().collection('users').doc(user.uid).set({
      name: order.contact.name, phone: order.contact.phone, email: order.contact.email,
      address: order.address, updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  }

  return json(200, {
    orderId: id,
    amounts,
    uploads,
    payment: { keyId: publicKeyId(), razorpayOrderId: rp.id, amountPaise: amounts.total * 100, mock: mockPayments },
  });
};
