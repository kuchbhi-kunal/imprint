// POST /.netlify/functions/page-delete
// Deletes the signed-in account's imprint page, with its pictures and visit counts. The name becomes free
// again, and the account can create a new page.
import { userFrom } from './lib/firebase.mjs';
import { json, fail } from './lib/http.mjs';
import { deletePageFor } from './lib/pages.mjs';

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const user = await userFrom(req);
  if (!user || user.firebase?.sign_in_provider === 'anonymous') return fail(401, 'Sign in first.');
  const slug = await deletePageFor(user.uid);
  return json(200, { ok: true, slug });
};
