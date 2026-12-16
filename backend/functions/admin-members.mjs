// POST /.netlify/functions/admin-members
// Admins only. Members can open /admin and see only the orders the admin shares with them.
//   { action: 'add', email, password, name }  creates their login (or reuses an existing account with that email)
//   { action: 'password', uid, password }     sets a new password for a member
//   { action: 'remove', uid }                 takes away their access (their login stays, and signs them out)
import { auth, db, userFrom } from './lib/firebase.mjs';
import { json, fail, readJson } from './lib/http.mjs';

const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const user = await userFrom(req);
  if (!user || user.firebase?.sign_in_provider === 'anonymous') return fail(401, 'Not signed in');
  if (!(await db().collection('admins').doc(user.uid).get()).exists) return fail(403, 'Admins only');
  const body = (await readJson(req)) || {};
  const members = db().collection('members');

  if (body.action === 'add') {
    const email = String(body.email || '').trim().toLowerCase();
    const name = String(body.name || '').trim().slice(0, 60);
    const password = String(body.password || '');
    if (!validEmail(email)) return fail(400, 'Enter a valid email address.');
    let u = await auth().getUserByEmail(email).catch(() => null);
    let existing = !!u;
    if (!u) {
      if (password.length < 8) return fail(400, 'Use a password of at least 8 characters.');
      u = await auth().createUser({ email, password, displayName: name || undefined, emailVerified: true });
    }
    if (u.uid === user.uid) return fail(400, 'That’s your own account.');
    if ((await db().collection('admins').doc(u.uid).get()).exists) return fail(400, 'That account is already an admin.');
    await members.doc(u.uid).set({ email, name: name || u.displayName || '', addedAt: new Date().toISOString() });
    return json(200, { uid: u.uid, existing });
  }

  const uid = String(body.uid || '');
  if (!uid || !(await members.doc(uid).get()).exists) return fail(404, 'Member not found.');
  if (body.action === 'password') {
    const password = String(body.password || '');
    if (password.length < 8) return fail(400, 'Use a password of at least 8 characters.');
    await auth().updateUser(uid, { password });
    return json(200, { ok: true });
  }
  if (body.action === 'remove') {
    await members.doc(uid).delete();
    await auth().revokeRefreshTokens(uid).catch(() => {});
    return json(200, { ok: true });
  }
  return fail(400, 'Unknown action');
};
