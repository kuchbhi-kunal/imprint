// POST /.netlify/functions/admin-pages
// Admins only. Lists every imprint page (ip.3ambuilds.com/<name>) with its owner's sign-in email, for the
// Pages tab on /admin. Read only: nothing here changes a page.
import { auth, db, userFrom } from './lib/firebase.mjs';
import { json, fail } from './lib/http.mjs';

const iso = (t) => (t && t.toDate ? t.toDate().toISOString() : null);

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const user = await userFrom(req);
  if (!user || user.firebase?.sign_in_provider === 'anonymous') return fail(401, 'Not signed in');
  if (!(await db().collection('admins').doc(user.uid).get()).exists) return fail(403, 'Admins only');

  const snap = await db().collection('pages').get();
  const pages = snap.docs.map((d) => {
    const p = d.data();
    return { slug: d.id, uid: p.uid || '', published: p.published === true, blocks: Array.isArray(p.blocks) ? p.blocks.length : 0,
      createdAt: iso(p.createdAt), updatedAt: iso(p.updatedAt) };
  });
  // Owner emails from sign-in accounts (getUsers takes at most 100 at a time).
  const uids = [...new Set(pages.map((p) => p.uid).filter(Boolean))], emails = {};
  for (let i = 0; i < uids.length; i += 100) {
    const r = await auth().getUsers(uids.slice(i, i + 100).map((uid) => ({ uid })));
    r.users.forEach((u) => (emails[u.uid] = u.email || u.phoneNumber || ''));
  }
  return json(200, { pages: pages.map(({ uid, ...p }) => ({ ...p, owner: emails[uid] || '' })) });
};
