// POST /.netlify/functions/account-delete
// Deletes the signed-in shopper's account: their imprint page (with its pictures and visit counts), their
// saved delivery details and their sign-in. Past orders are kept for the shop's records (tax, refunds,
// deliveries still on the way) but no longer point to any account.
// Dashboard logins (admins and members) can't be deleted this way.
import { auth, db, userFrom, FieldValue } from './lib/firebase.mjs';
import { json, fail } from './lib/http.mjs';
import { deletePageFor } from './lib/pages.mjs';

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const user = await userFrom(req);
  if (!user || user.firebase?.sign_in_provider === 'anonymous') return fail(401, 'Sign in first.');
  const uid = user.uid;
  const [adm, mem] = await Promise.all([db().collection('admins').doc(uid).get(), db().collection('members').doc(uid).get()]);
  if (adm.exists || mem.exists) return fail(403, 'This is a dashboard account, so it can’t be deleted here.');

  await deletePageFor(uid);
  const orders = await db().collection('orders').where('uid', '==', uid).get();
  const refs = orders.docs.map((d) => d.ref);
  for (let i = 0; i < refs.length; i += 400) {
    const b = db().batch();
    refs.slice(i, i + 400).forEach((r) => b.update(r, { uid: FieldValue.delete(), accountDeleted: true }));
    await b.commit();
  }
  await db().collection('users').doc(uid).delete();
  await auth().deleteUser(uid);
  return json(200, { ok: true });
};
