// POST /.netlify/functions/check-promo   { code }
// Checks a promo code for the cart page. create-order checks it again before charging.
import { db, userFrom } from './lib/firebase.mjs';
import { json, fail, readJson } from './lib/http.mjs';
import { findPromo, promoLabel } from './lib/promo.mjs';

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const body = (await readJson(req)) || {};
  // Sent when the promo box opens: starts the function and its database login early,
  // so pressing Apply only waits for one quick read.
  if (body.warm) { await db().collection('promos').doc('_warm').get().catch(() => {}); return new Response(null, { status: 204 }); }
  const user = await userFrom(req);
  try {
    const promo = await findPromo(body.code, user);
    return json(200, { promo, label: promoLabel(promo) });
  } catch (e) { return fail(400, e.message); }
};
