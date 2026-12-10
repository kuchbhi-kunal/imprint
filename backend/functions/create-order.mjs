// POST /.netlify/functions/create-order
// Checks the cart, prices it on the server, saves the order as "pending_payment",
// opens a Cashfree payment for it, and says where each design file should be uploaded.
import { db, userFrom, FieldValue, today } from './lib/firebase.mjs';
import { json, fail, readJson } from './lib/http.mjs';
import { cleanOrder, newOrderId, uploadPlan, Bad } from './lib/order.mjs';
import { createPayment, cfMode, mockPayments } from './lib/cashfree.mjs';
import { quote } from '../../landing/js/pricing.js';
import { findPromo } from './lib/promo.mjs';

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const user = await userFrom(req);
  if (!user) return fail(401, 'Please refresh the page and try again.');

  // With test (sandbox) keys, only admins can check out, so nobody can place a free order with a test card.
  if (cfMode() === 'sandbox' && !mockPayments) {
    const admin = await db().collection('admins').doc(user.uid).get();
    if (!admin.exists) return fail(403, 'Ordering opens soon. Your cart is saved on this device.');
  }

  const body = await readJson(req);
  let order;
  try { order = cleanOrder(body); }
  catch (e) { if (e instanceof Bad) return fail(400, e.message); throw e; }

  // Promo code: checked again here, so the price can't be changed from the browser.
  let promo = null;
  if (body?.promoCode) {
    try { promo = await findPromo(body.promoCode, user); }
    catch (e) { return fail(400, e.message + ' Remove it to continue.'); }
  }

  const cards = order.items.reduce((n, i) => n + i.qty, 0);
  const amounts = quote(cards, promo);
  const id = newOrderId();
  const uploads = uploadPlan(id, order.items);

  let pay;
  try {
    pay = await createPayment({ orderId: id, amount: amounts.total, uid: user.uid, contact: order.contact });
  } catch (e) {
    console.error(e);
    return fail(502, 'Payments are unavailable right now. Please try again in a minute.');
  }

  const writes = [db().collection('orders').doc(id).set({
    uid: user.uid,
    guest: user.firebase?.sign_in_provider === 'anonymous',
    status: 'pending_payment',
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    day: today(),
    ...order,
    amounts,
    payment: { provider: 'cashfree', cfOrderId: pay.cfOrderId, mode: pay.mock ? 'mock' : cfMode(), mock: !!pay.mock },
    statusHistory: [{ status: 'pending_payment', at: new Date().toISOString() }],
  })];

  // Remember contact + address for next time (signed-in, non-guest accounts).
  if (user.firebase?.sign_in_provider !== 'anonymous') {
    writes.push(db().collection('users').doc(user.uid).set({
      name: order.contact.name, phone: order.contact.phone, email: order.contact.email,
      address: order.address, updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true }));
  }
  await Promise.all(writes); // order + saved profile at the same time

  return json(200, {
    orderId: id,
    amounts,
    uploads,
    payment: { sessionId: pay.sessionId, mode: cfMode(), mock: !!pay.mock },
  });
};
