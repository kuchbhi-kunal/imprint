// Owner logins the admin made (tappy.fyi/order and /member), kept so the admin can look them up again later.
// ownerLogins/{uid} = { username, iv, tag, enc, setAt }. The password is encrypted (AES-256-GCM) with a key
// derived from the server's own Firebase key, so the stored value is useless without the server. No browser can
// read the collection (no rule allows it): only the admin-only functions decrypt it, for imprint admins.
// If the server key ever changes, old entries can't be read: the admin then sets a new password.
import crypto from 'crypto';
import { db, usingEmulators, FieldValue } from './firebase.mjs';

const secretKey = () => {
  const base = usingEmulators ? 'local-dev-only' : process.env.FIREBASE_PRIVATE_KEY || '';
  if (!base) throw new Error('No server key');
  return crypto.createHash('sha256').update('tappy-owner-logins/v1\n' + base).digest();
};
const ref = (uid) => db().collection('ownerLogins').doc(uid);

export async function saveLogin(uid, username, password) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', secretKey(), iv);
  const enc = Buffer.concat([c.update(password, 'utf8'), c.final()]);
  await ref(uid).set({ username, iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), enc: enc.toString('base64'), setAt: FieldValue.serverTimestamp() });
}

// -> { username, password, setAt } | { username, password: null } when it wasn't saved (made before this) or can't be read.
export async function readLogin(uid, username) {
  const s = await ref(uid).get();
  if (!s.exists) return { username, password: null };
  const d = s.data();
  try {
    const dc = crypto.createDecipheriv('aes-256-gcm', secretKey(), Buffer.from(d.iv, 'base64'));
    dc.setAuthTag(Buffer.from(d.tag, 'base64'));
    const password = Buffer.concat([dc.update(Buffer.from(d.enc, 'base64')), dc.final()]).toString('utf8');
    return { username: d.username || username, password, setAt: d.setAt?.toMillis?.() || 0 };
  } catch (e) {
    console.error('[creds] unreadable', uid);
    return { username, password: null };
  }
}

export const forgetLogin = (uid) => ref(uid).delete().catch(() => {});
