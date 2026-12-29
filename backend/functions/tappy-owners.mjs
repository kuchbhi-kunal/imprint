// POST /.netlify/functions/tappy-owners
// imprint admins only (admins/{uid}). For tappy.fyi/order/admin: set up a restaurant for someone, with a username
// and password the admin shares with the owner, so the owner never has to sign up.
//   { action: 'create', name, slug, username, password }  makes the owner's login and their restaurant (it's theirs)
//   { action: 'password', slug, password }                 sets a new password for a restaurant's username login
// A username is stored as an internal address, <username>@owners.tappy.fyi. Nothing is ever emailed there,
// so owners can't reset it themselves: the admin sets a new one here.
import { auth, db, userFrom, FieldValue } from './lib/firebase.mjs';
import { json, fail, readJson } from './lib/http.mjs';

export const OWNER_DOMAIN = 'owners.tappy.fyi';
const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,29}$/;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;
const TAKEN = new Set(['edit', 'admin']); // tappy.fyi/order/edit and /admin

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const user = await userFrom(req);
  if (!user || user.firebase?.sign_in_provider === 'anonymous') return fail(401, 'Not signed in');
  if (!(await db().collection('admins').doc(user.uid).get()).exists) return fail(403, 'Admins only');
  const body = (await readJson(req)) || {};
  const password = String(body.password || '');
  if (password.length < 8 || password.length > 100) return fail(400, 'Use a password of 8 to 100 characters.');
  // A line in the restaurant's History, shown as Admin (the uid isn't the owner's).
  const log = (slug, text) => db().collection('restaurants').doc(slug).collection('logs')
    .add({ at: FieldValue.serverTimestamp(), kind: 'admin', text, table: '', uid: user.uid });

  if (body.action === 'create') {
    const name = String(body.name || '').trim().slice(0, 80);
    const slug = String(body.slug || '').trim().toLowerCase();
    const username = String(body.username || '').trim().toLowerCase();
    if (!name) return fail(400, 'Enter the restaurant’s name.');
    if (!SLUG_RE.test(slug) || TAKEN.has(slug)) return fail(400, 'The address needs 3 to 30 letters, numbers or dashes, and can’t start or end with a dash.');
    if (!USERNAME_RE.test(username)) return fail(400, 'Username: 3 to 30 letters or numbers (dots, dashes and underscores are fine).');
    const ref = db().collection('restaurants').doc(slug);
    const alias = db().collection('restaurantSlugs').doc(slug); // an old address of another restaurant
    if ((await ref.get()).exists || (await alias.get()).exists) return fail(400, 'tappy.fyi/order/' + slug + ' is taken. Try another address.');
    const email = `${username}@${OWNER_DOMAIN}`;
    if (await auth().getUserByEmail(email).catch(() => null)) return fail(400, 'That username is taken.');
    const u = await auth().createUser({ email, password, displayName: name, emailVerified: true });
    try {
      // Same shape as a restaurant the owner creates themselves (see the create rule in firestore.rules).
      await db().runTransaction(async (tx) => {
        if ((await tx.get(ref)).exists || (await tx.get(alias)).exists) throw new Error('taken');
        const now = FieldValue.serverTimestamp();
        tx.set(ref, { uid: u.uid, slug, name, email, open: false, menu: [], charges: [], gstin: '', createdAt: now, updatedAt: now });
        tx.set(db().collection('restaurantOwners').doc(u.uid), { slug });
      });
    } catch (e) {
      await auth().deleteUser(u.uid).catch(() => {}); // don't leave a login with no restaurant
      return fail(400, e.message === 'taken' ? 'tappy.fyi/order/' + slug + ' was just taken. Try another address.' : 'Couldn’t create it. Please try again.');
    }
    await log(slug, `Restaurant set up by imprint admin, with the username ${username}`).catch(() => {});
    return json(200, { slug, username });
  }

  if (body.action === 'password') {
    const slug = String(body.slug || '').trim().toLowerCase();
    const r = SLUG_RE.test(slug) ? await db().collection('restaurants').doc(slug).get() : null;
    if (!r?.exists) return fail(404, 'Restaurant not found.');
    const owner = await auth().getUser(r.data().uid).catch(() => null);
    if (!owner) return fail(404, 'The owner’s login no longer exists.');
    // Only username logins: owners who signed up with their own email reset it themselves ("Forgot password").
    if (!owner.email?.endsWith('@' + OWNER_DOMAIN)) return fail(400, 'This owner signs in with their own email. They can use “Forgot password?” on the sign-in page.');
    await auth().updateUser(owner.uid, { password });
    await auth().revokeRefreshTokens(owner.uid).catch(() => {}); // signs them out everywhere
    await log(slug, 'Set a new password for the owner’s login').catch(() => {});
    return json(200, { ok: true });
  }
  return fail(400, 'Unknown action');
};
