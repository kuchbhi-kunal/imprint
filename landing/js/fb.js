// Firebase in the browser: sign-in, database, file storage, and calls to our Netlify Functions.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {
  getAuth, connectAuthEmulator, onAuthStateChanged, signInAnonymously, signOut as fbSignOut,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, linkWithCredential, EmailAuthProvider,
  GoogleAuthProvider, signInWithPopup, linkWithPopup, signInWithCredential, updateProfile, updatePassword,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getFirestore, connectFirestoreEmulator } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { getStorage, connectStorageEmulator } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-storage.js';
import { FIREBASE, LOCAL, SHOP_OPEN } from './config.js';

export { SHOP_OPEN };
const app = initializeApp(SHOP_OPEN ? FIREBASE : { apiKey: 'unset', projectId: 'unset', appId: 'unset' });
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
if (LOCAL) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
}

// Resolves once Firebase knows who's here (signed in, guest, or nobody).
export const ready = new Promise((ok) => { const off = onAuthStateChanged(auth, (u) => { off(); ok(u); }); });
export const onUser = (cb) => onAuthStateChanged(auth, cb);
export const isMember = (u) => !!u && !u.isAnonymous;

// Guests check out under a hidden anonymous account, so their order and files stay theirs.
export async function ensureUser() {
  await ready;
  return auth.currentUser || (await signInAnonymously(auth)).user;
}

export async function api(name, body) {
  const u = auth.currentUser;
  const res = await fetch('/.netlify/functions/' + name, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(u ? { authorization: 'Bearer ' + (await u.getIdToken()) } : {}) },
    body: JSON.stringify(body || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

/* ---------- phone + password ----------
   Firebase has no phone + password sign-in, so the phone number becomes the login behind the scenes
   (91XXXXXXXXXX@phone.imprint.3ambuilds.com). No email is ever sent there. */
export const cleanPhone = (p) => String(p || '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
export const validPhone = (p) => /^[6-9]\d{9}$/.test(cleanPhone(p));
const phoneLogin = (p) => '91' + cleanPhone(p) + '@phone.imprint.3ambuilds.com';
export const phoneOf = (u) => (u && u.email && u.email.endsWith('@phone.imprint.3ambuilds.com') ? '+' + u.email.split('@')[0] : '');

const authError = (e) => {
  const c = e && e.code;
  const m = {
    'auth/email-already-in-use': 'An account with this number already exists. Sign in instead.',
    'auth/credential-already-in-use': 'An account with this number already exists. Sign in instead.',
    'auth/invalid-credential': 'That number and password don’t match.',
    'auth/wrong-password': 'That number and password don’t match.',
    'auth/user-not-found': 'No account with this number yet. Create one instead.',
    'auth/weak-password': 'Use at least 8 characters for your password.',
    'auth/too-many-requests': 'Too many tries. Please wait a minute and try again.',
    'auth/popup-closed-by-user': '',
    'auth/cancelled-popup-request': '',
    'auth/network-request-failed': 'No connection. Check your internet and try again.',
  }[c];
  const err = new Error(m === undefined ? 'Something went wrong. Please try again.' : m);
  err.code = c; return err;
};

// A guest who signs in to an existing account keeps their earlier orders.
async function claimGuestOrders(guestToken) {
  if (guestToken) await api('claim-orders', { guestToken }).catch(() => {});
}
const guestTokenNow = async () => (auth.currentUser && auth.currentUser.isAnonymous ? auth.currentUser.getIdToken() : null);

export async function signUpWithPhone(name, phone, password) {
  if (!validPhone(phone)) throw new Error('Enter a 10-digit mobile number.');
  if (String(password).length < 8) throw new Error('Use at least 8 characters for your password.');
  await ready;
  try {
    const u = auth.currentUser;
    const cred = u && u.isAnonymous // keep the guest's orders by upgrading the same account
      ? await linkWithCredential(u, EmailAuthProvider.credential(phoneLogin(phone), password))
      : await createUserWithEmailAndPassword(auth, phoneLogin(phone), password);
    await updateProfile(cred.user, { displayName: String(name).trim().slice(0, 80) });
    await cred.user.getIdToken(true);
    return cred.user;
  } catch (e) { throw authError(e); }
}

export async function signInWithPhone(phone, password) {
  if (!validPhone(phone)) throw new Error('Enter a 10-digit mobile number.');
  await ready;
  const guest = await guestTokenNow();
  try {
    const cred = await signInWithEmailAndPassword(auth, phoneLogin(phone), password);
    await claimGuestOrders(guest);
    return cred.user;
  } catch (e) { throw authError(e); }
}

export async function signInWithGoogle() {
  await ready;
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const u = auth.currentUser;
  try {
    if (u && u.isAnonymous) {
      const guest = await u.getIdToken();
      try { return (await linkWithPopup(u, provider)).user; }
      catch (e) {
        if (e.code !== 'auth/credential-already-in-use') throw e;
        const cred = GoogleAuthProvider.credentialFromError(e); // this Google account already has an imprint account
        const res = await signInWithCredential(auth, cred);
        await claimGuestOrders(guest);
        return res.user;
      }
    }
    return (await signInWithPopup(auth, provider)).user;
  } catch (e) { throw authError(e); }
}

export async function changePassword(pw) {
  if (String(pw).length < 8) throw new Error('Use at least 8 characters for your password.');
  try { await updatePassword(auth.currentUser, pw); } catch (e) {
    if (e.code === 'auth/requires-recent-login') throw new Error('For safety, sign out and back in, then change your password.');
    throw authError(e);
  }
}

export const signOut = () => fbSignOut(auth);
