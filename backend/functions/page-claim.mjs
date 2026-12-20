// POST /.netlify/functions/page-claim   { name, check? }
// Claims ip.3ambuilds.com/<name> for the signed-in account (one page per account; the address never changes).
// With check: true it only says whether the name is free.
import { db, userFrom, FieldValue } from './lib/firebase.mjs';
import { json, fail, readJson, allow, clientIp } from './lib/http.mjs';
import { slugProblem, newBlock } from '../../landing/js/page-render.js';

export default async (req, context) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const user = await userFrom(req);
  if (!user || user.firebase?.sign_in_provider === 'anonymous') return fail(401, 'Sign in to create your page.');
  const { name, check } = (await readJson(req)) || {};
  const slug = String(name || '').trim().toLowerCase();
  const problem = slugProblem(slug);
  if (problem) return json(200, { ok: false, error: problem });
  if (!(await allow('page-claim|' + (check ? 'c|' : '') + user.uid + '|' + clientIp(req, context), check ? 120 : 10, 600))) return fail(429, 'Too many tries. Please wait a few minutes.');

  const pages = db().collection('pages'), owners = db().collection('pageOwners');
  if (check) {
    const [p, mine] = await Promise.all([pages.doc(slug).get(), owners.doc(user.uid).get()]);
    return json(200, { ok: !p.exists, error: p.exists ? 'That name is taken.' : '', hasPage: mine.exists ? mine.data().slug : null });
  }
  try {
    await db().runTransaction(async (tx) => {
      const [p, mine] = await Promise.all([tx.get(pages.doc(slug)), tx.get(owners.doc(user.uid))]);
      if (mine.exists) throw Object.assign(new Error('You already have a page: ip.3ambuilds.com/' + mine.data().slug), { code: 409 });
      if (p.exists) throw Object.assign(new Error('That name is taken.'), { code: 409 });
      const profile = newBlock('profile'); profile.name = String(user.name || '').slice(0, 80);
      const now = FieldValue.serverTimestamp();
      tx.create(pages.doc(slug), { uid: user.uid, slug, published: false, theme: { bg: '#000000', accent: '', btn: 'fill', radius: 'round', font: 'modern', align: 'center' },
        blocks: [profile, newBlock('link')], createdAt: now, updatedAt: now });
      tx.create(owners.doc(user.uid), { slug, createdAt: now });
    });
  } catch (e) {
    if (e.code === 409) return json(200, { ok: false, error: e.message });
    throw e;
  }
  return json(200, { ok: true, slug });
};
