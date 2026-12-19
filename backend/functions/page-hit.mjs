// POST /.netlify/functions/page-hit   { slug, kind: 'view' | 'click', b? }  (sent with navigator.sendBeacon)
// Counts page visits and button taps per day for the page owner. No visitor details are stored.
import { db, FieldValue, today } from './lib/firebase.mjs';
import { SLUG_RE } from '../../landing/js/page-render.js';

export default async (req) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  let body = null; try { body = JSON.parse(await req.text()); } catch (_) {}
  const slug = String(body?.slug || ''), kind = body?.kind, b = String(body?.b || '');
  if (!SLUG_RE.test(slug) || !['view', 'click'].includes(kind) || (kind === 'click' && !/^[a-z0-9]{1,12}$/i.test(b))) return new Response(null, { status: 204 });
  const p = await db().collection('pages').doc(slug).get();
  if (!p.exists || p.data().published !== true) return new Response(null, { status: 204 });
  const day = today();
  const inc = FieldValue.increment(1);
  const upd = { uid: p.data().uid, slug, day, updatedAt: FieldValue.serverTimestamp() };
  if (kind === 'view') upd.views = inc; else upd.clicks = { [b]: inc };
  const site = kind === 'view' ? { pageViews: inc } : b === 'imprint' ? { pageImprintClicks: inc } : null;
  await Promise.all([
    db().collection('pageStats').doc(slug + '_' + day).set(upd, { merge: true }),
    site && db().collection('stats').doc(day).set(site, { merge: true }), // shop-wide: how much traffic pages bring
  ]);
  return new Response(null, { status: 204 });
};
