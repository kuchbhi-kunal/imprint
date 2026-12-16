// POST /.netlify/functions/admin-members
// Admins only. Members sign in to /admin with a username and password the admin gives them, and see the orders
// the admin shares with them (or all orders, if that's switched on in Settings).
//   { action: 'add', username, password, name }  creates their login
//   { action: 'password', uid, password }         sets a new password for a member
//   { action: 'remove', uid }                     takes away their access and deletes their login
// A username is stored as an internal address, <username>@members.3ambuilds.com. Nothing is ever emailed there.
import { auth, db, userFrom, FieldValue } from './lib/firebase.mjs';
import { json, fail, readJson } from './lib/http.mjs';

export const MEMBER_DOMAIN = 'members.3ambuilds.com';
const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,29}$/;

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const user = await userFrom(req);
  if (!user || user.firebase?.sign_in_provider === 'anonymous') return fail(401, 'Not signed in');
  if (!(await db().collection('admins').doc(user.uid).get()).exists) return fail(403, 'Admins only');
  const body = (await readJson(req)) || {};
  const members = db().collection('members');
  const log = (action, text) => db().collection('logs').add({ uid: user.uid, who: String(user.name || user.email || 'Admin').slice(0, 60), role: 'admin', action, orderId: null, text, at: FieldValue.serverTimestamp() });

  if (body.action === 'add') {
    const username = String(body.username || '').trim().toLowerCase();
    const name = String(body.name || '').trim().slice(0, 60);
    const password = String(body.password || '');
    if (!USERNAME_RE.test(username)) return fail(400, 'Username: 3 to 30 letters or numbers (dots, dashes and underscores are fine).');
    if (password.length < 8) return fail(400, 'Use a password of at least 8 characters.');
    const email = `${username}@${MEMBER_DOMAIN}`;
    if (await auth().getUserByEmail(email).catch(() => null)) return fail(400, 'That username is taken.');
    const u = await auth().createUser({ email, password, displayName: name || username, emailVerified: true });
    await members.doc(u.uid).set({ username, name: name || '', addedAt: new Date().toISOString() });
    await log('member_added', `Added member ${name ? name + ' (' + username + ')' : username}`);
    return json(200, { uid: u.uid, username });
  }

  const uid = String(body.uid || '');
  const snap = uid ? await members.doc(uid).get() : null;
  if (!snap?.exists) return fail(404, 'Member not found.');
  const m = snap.data(), label = m.name ? `${m.name} (${m.username || m.email})` : m.username || m.email;
  if (body.action === 'password') {
    const password = String(body.password || '');
    if (password.length < 8) return fail(400, 'Use a password of at least 8 characters.');
    await auth().updateUser(uid, { password });
    await auth().revokeRefreshTokens(uid).catch(() => {}); // signs them out everywhere
    await log('member_password', `Set a new password for ${label}`);
    return json(200, { ok: true });
  }
  if (body.action === 'remove') {
    await members.doc(uid).delete();
    // A username login exists only for the dashboard, so it goes too (and the username can be reused).
    const u = await auth().getUser(uid).catch(() => null);
    if (u?.email?.endsWith('@' + MEMBER_DOMAIN)) await auth().deleteUser(uid).catch(() => {});
    else await auth().revokeRefreshTokens(uid).catch(() => {});
    await log('member_removed', `Removed member ${label}`);
    return json(200, { ok: true });
  }
  return fail(400, 'Unknown action');
};
