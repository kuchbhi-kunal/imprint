// POST /.netlify/functions/tappy-owners
// imprint admins only (admins/{uid}). For tappy.fyi/order/admin: set up a restaurant for someone, with a username
// and password the admin shares with the owner, so the owner never has to sign up.
//   { action: 'create', name, slug, username, password }  makes the owner's login and their restaurant (it's theirs)
//   { action: 'password', slug, password }                 sets a new password for a restaurant's username login
//   { action: 'login', slug }                              -> { username, password } the admin can look up any time
//   { action: 'delete', slug, confirm }                    deletes a restaurant and everything in it (confirm = its address)
// A username is stored as an internal address, <username>@owners.tappy.fyi. Nothing is ever emailed there,
// so owners can't reset it themselves: the admin sets a new one here.
import { auth, db, bucket, userFrom, FieldValue } from './lib/firebase.mjs';
import { json, fail, readJson } from './lib/http.mjs';
import { saveLogin, readLogin, forgetLogin } from './lib/creds.mjs';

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
  if (body.action === 'delete') return remove(body);
  if (body.action === 'login') {
    const slug = String(body.slug || '').trim().toLowerCase();
    const r = SLUG_RE.test(slug) ? await db().collection('restaurants').doc(slug).get() : null;
    if (!r?.exists) return fail(404, 'Restaurant not found.');
    const owner = await auth().getUser(r.data().uid).catch(() => null);
    if (!owner?.email?.endsWith('@' + OWNER_DOMAIN)) return fail(400, 'This owner signs in with their own email.');
    return json(200, await readLogin(owner.uid, owner.email.split('@')[0]));
  }
  const password = String(body.password || '');
  if (password.length < 8 || password.length > 100) return fail(400, 'Use a password of 8 to 100 characters.');
  // Nothing an admin does here goes in the restaurant's History: restaurants never see admin activity.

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
    await saveLogin(u.uid, username, password);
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
    await saveLogin(owner.uid, owner.email.split('@')[0], password);
    await auth().revokeRefreshTokens(owner.uid).catch(() => {}); // signs them out everywhere
    return json(200, { ok: true });
  }
  return fail(400, 'Unknown action');
};

// Deletes a restaurant: its menu, page, tables, bills, orders and history, and every address it has had (they become
// free, and old table cards stop working). A username login made for it (and its uploaded pictures) goes too;
// an owner who signed up with their own email keeps their account, which may have other imprint things.
async function remove(body) {
  const id = String(body.slug || '').trim().toLowerCase();
  const ref = SLUG_RE.test(id) ? db().collection('restaurants').doc(id) : null;
  const snap = ref && await ref.get();
  if (!snap?.exists) return fail(404, 'Restaurant not found.');
  const r = snap.data(), addr = r.slug || id;
  if (String(body.confirm || '').trim().toLowerCase() !== addr) return fail(400, 'Type the address, ' + addr + ', to delete it.');
  await db().recursiveDelete(ref); // the restaurant and everything under it
  const aliases = await db().collection('restaurantSlugs').where('rid', '==', id).get();
  const own = db().collection('restaurantOwners').doc(r.uid), o = await own.get();
  const b = db().batch();
  aliases.docs.forEach((d) => b.delete(d.ref));
  if (o.exists && o.data().slug === id) b.delete(own);
  await b.commit();
  const owner = await auth().getUser(r.uid).catch(() => null);
  let login = 'kept';
  if (owner?.email?.endsWith('@' + OWNER_DOMAIN)) {
    await bucket().deleteFiles({ prefix: 'pages/' + r.uid + '/' }).catch((e) => console.error('delete pictures', e));
    await auth().deleteUser(r.uid).catch((e) => console.error('delete login', e));
    await forgetLogin(r.uid);
    login = 'deleted';
  }
  return json(200, { ok: true, login });
}
