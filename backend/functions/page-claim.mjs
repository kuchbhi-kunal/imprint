// POST /.netlify/functions/page-claim   { name, check? }
// Claims tappy.fyi/<name> for the signed-in account (one page per account; the address never changes).
// With check: true it only says whether the name is free. That works signed out too (the tappy.fyi landing page),
// limited per IP address.
import { db, userFrom, FieldValue } from './lib/firebase.mjs';
import { json, fail, readJson, allowHere, clientIp } from './lib/http.mjs';
import { slugProblem, newBlock } from '../../landing/js/page-render.js';

export default async (req, context) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const body = (await readJson(req)) || {};
  // Sent when the claim screen opens: starts the function and its database connection early.
  if (body.warm) { await db().collection('pages').doc('_warm').get().catch(() => {}); return new Response(null, { status: 204 }); }
  const { name, check } = body;
  const user = await userFrom(req);
  const signedIn = user && user.firebase?.sign_in_provider !== 'anonymous';
  if (!signedIn && !check) return fail(401, 'Sign in to create your page.');
  const slug = String(name || '').trim().toLowerCase();
  const problem = slugProblem(slug);
  if (problem) return json(200, { ok: false, error: problem });
  // In-memory limit: a database-backed one would add three slow round trips to every keystroke check.
  if (!allowHere('page-claim|' + (check ? 'c|' : '') + (signedIn ? user.uid : 'anon') + '|' + clientIp(req, context), check ? (signedIn ? 120 : 40) : 10, 600)) return fail(429, 'Too many tries. Please wait a few minutes.');

  const pages = db().collection('pages'), owners = db().collection('pageOwners');
  if (check) {
    const p = await pages.doc(slug).get();
    return json(200, { ok: !p.exists, error: p.exists ? 'That name is taken.' : '' });
  }
  // One batch with two creates: it fails as a whole if either document already exists, so it's as safe
  // as a transaction but takes one round trip instead of three.
  const profile = newBlock('profile'); profile.name = String(user.name || '').slice(0, 80);
  const now = FieldValue.serverTimestamp();
  const batch = db().batch();
  batch.create(pages.doc(slug), { uid: user.uid, slug, published: false, theme: { bg: '#000000', accent: '', btn: 'fill', radius: 'round', font: 'modern', align: 'center' },
    blocks: [profile, newBlock('link')], createdAt: now, updatedAt: now });
  batch.create(owners.doc(user.uid), { slug, createdAt: now });
  try { await batch.commit(); } catch (e) {
    if (e.code !== 6 && !/ALREADY_EXISTS|already exists/i.test(e.message || '')) throw e;
    // Something already exists: say which (only on this rare path).
    const mine = await owners.doc(user.uid).get();
    return json(200, { ok: false, error: mine.exists ? 'You already have a page: tappy.fyi/' + mine.data().slug : 'That name is taken.' });
  }
  return json(200, { ok: true, slug });
};
