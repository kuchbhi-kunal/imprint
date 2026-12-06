// POST /.netlify/functions/claim-orders
// A guest who checked out and later signs in to an existing account keeps their orders:
// orders made under the guest id move to the account. Both ids are verified.
import { auth, db, userFrom } from './lib/firebase.mjs';
import { json, fail, readJson } from './lib/http.mjs';

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const user = await userFrom(req);
  if (!user || user.firebase?.sign_in_provider === 'anonymous') return fail(401, 'Sign in first');
  const { guestToken } = (await readJson(req)) || {};
  let guest;
  try { guest = await auth().verifyIdToken(String(guestToken || '')); } catch { return fail(400, 'Guest session expired'); }
  if (guest.firebase?.sign_in_provider !== 'anonymous' || guest.uid === user.uid) return json(200, { moved: 0 });
  const snap = await db().collection('orders').where('uid', '==', guest.uid).get();
  const batch = db().batch();
  snap.docs.forEach((d) => batch.update(d.ref, { uid: user.uid, guest: false, claimedFrom: guest.uid }));
  await batch.commit();
  await auth().deleteUser(guest.uid).catch(() => {});
  return json(200, { moved: snap.size });
};
