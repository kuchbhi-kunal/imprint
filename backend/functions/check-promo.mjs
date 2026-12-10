// POST /.netlify/functions/check-promo   { code }
// Checks a promo code for the cart page. create-order checks it again before charging.
import { userFrom } from './lib/firebase.mjs';
import { json, fail, readJson } from './lib/http.mjs';
import { findPromo, promoLabel } from './lib/promo.mjs';

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const user = await userFrom(req);
  try {
    const promo = await findPromo(((await readJson(req)) || {}).code, user);
    return json(200, { promo, label: promoLabel(promo) });
  } catch (e) { return fail(400, e.message); }
};
