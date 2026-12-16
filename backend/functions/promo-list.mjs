// GET /.netlify/functions/promo-list
// The promo codes the admin has made visible (Settings → Promo codes), for the list in the cart.
// Only codes anyone could use right now: active, not admin-only, not expired, not used up.
import { json, fail } from './lib/http.mjs';
import { visiblePromos } from './lib/promo.mjs';

export default async (req) => {
  if (req.method !== 'GET') return fail(405, 'GET only');
  try { return json(200, { promos: await visiblePromos() }); }
  catch (e) { console.error(e); return json(200, { promos: [] }); } // the cart falls back to typing a code
};
