// Firebase in the browser: sign-in, database, file storage, and calls to our Netlify Functions.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {
  getAuth, connectAuthEmulator, onAuthStateChanged, signInAnonymously, signOut as fbSignOut,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, linkWithCredential, EmailAuthProvider,
  GoogleAuthProvider, signInWithPopup, linkWithPopup, signInWithCredential, updateProfile, updatePassword,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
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

// A saved sign-in that can't be renewed any more (password changed elsewhere, account removed, or a
// reset local test database). Firebase keeps showing it as signed in, so we sign it out ourselves.
const DEAD = ['auth/invalid-refresh-token', 'auth/user-token-expired', 'auth/user-not-found', 'auth/user-disabled', 'auth/invalid-user-token'];
const dead = (e) => DEAD.includes(e && e.code);
async function token(u) {
  try { return await u.getIdToken(); } catch (e) {
    if (dead(e)) { await fbSignOut(auth).catch(() => {}); throw new Error('Your sign-in has expired. Please sign in again.'); }
    throw e;
  }
}

// Resolves once Firebase knows who's here (signed in, guest, or nobody).
export const ready = new Promise((ok) => { const off = onAuthStateChanged(auth, (u) => {
  off(); ok(u);
  if (u) u.getIdToken().catch((e) => { if (dead(e)) fbSignOut(auth).catch(() => {}); }); // pages then see "signed out"
}); });
export const onUser = (cb) => onAuthStateChanged(auth, cb);
export const isMember = (u) => !!u && !u.isAnonymous;
// A hint for pages that don't load Firebase (nav.js): signed in → "Pages" goes straight to the editor.
onAuthStateChanged(auth, (u) => { try { if (isMember(u)) localStorage.setItem('imprint-member', '1'); else { localStorage.removeItem('imprint-member'); localStorage.removeItem('imprint-page'); } } catch (_) {} });

// Guests check out under a hidden anonymous account, so their order and files stay theirs.
export async function ensureUser() {
  await ready;
  return auth.currentUser || (await signInAnonymously(auth)).user;
}

export async function api(name, body) {
  const u = auth.currentUser;
  const res = await fetch('/.netlify/functions/' + name, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(u ? { authorization: 'Bearer ' + (await token(u)) } : {}) },
    body: JSON.stringify(body || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

/* ---------- email + password, with a mobile number on the profile ----------
   The login is the email (so "forgot password" can send a reset link for free). The mobile number lives on
   users/{uid} and fills in checkout. Google sign-ins add their number once, on the account page. */
export const cleanPhone = (p) => String(p || '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
export const validPhone = (p) => /^[6-9]\d{9}$/.test(cleanPhone(p));
export const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || '').trim());
export const hasPassword = (u) => !!u && u.providerData.some((p) => p.providerId === 'password');

// Saved profile (name, phone, email, address). Empty object if none yet.
export async function profileOf(u) {
  if (!u) return {};
  try { const s = await getDoc(doc(db, 'users', u.uid)); return s.exists() ? s.data() : {}; } catch (_) { return {}; }
}
export async function savePhone(phone) {
  if (!validPhone(phone)) throw new Error('Enter a 10-digit mobile number.');
  const u = auth.currentUser;
  await setDoc(doc(db, 'users', u.uid), { phone: cleanPhone(phone), name: u.displayName || '', email: u.email || '', updatedAt: serverTimestamp() }, { merge: true });
}

const authError = (e) => {
  const c = e && e.code;
  const m = {
    'auth/email-already-in-use': 'An account with this email already exists. Sign in instead.',
    'auth/credential-already-in-use': 'An account with this email already exists. Sign in instead.',
    'auth/invalid-credential': 'That email and password don’t match.',
    'auth/wrong-password': 'That email and password don’t match.',
    'auth/user-not-found': 'That email and password don’t match.',
    'auth/invalid-email': 'Enter a valid email address.',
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
// Retried a few times; if it still fails the account page says so (the orders stay reachable from their email links).
async function claimGuestOrders(guestToken) {
  if (!guestToken) return;
  for (let i = 0; i < 3; i++) {
    try { await api('claim-orders', { guestToken }); localStorage.removeItem('imprint-claim-failed'); return; }
    catch (e) { if (/expired/i.test(e.message)) break; await new Promise((ok) => setTimeout(ok, 800 * (i + 1))); }
  }
  localStorage.setItem('imprint-claim-failed', '1');
}
const guestTokenNow = async () => (auth.currentUser && auth.currentUser.isAnonymous ? auth.currentUser.getIdToken() : null);

export async function signUp(name, email, phone, password) {
  if (String(name).trim().length < 2) throw new Error('Enter your name.');
  if (!validEmail(email)) throw new Error('Enter a valid email address.');
  if (!validPhone(phone)) throw new Error('Enter a 10-digit mobile number.');
  if (String(password).length < 8) throw new Error('Use at least 8 characters for your password.');
  email = String(email).trim().toLowerCase();
  await ready;
  try {
    const u = auth.currentUser;
    const cred = u && u.isAnonymous // keep the guest's orders by upgrading the same account
      ? await linkWithCredential(u, EmailAuthProvider.credential(email, password))
      : await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(cred.user, { displayName: String(name).trim().slice(0, 80) });
    await cred.user.getIdToken(true);
    await savePhone(phone);
    return cred.user;
  } catch (e) { throw e.code ? authError(e) : e; }
}

export async function signIn(email, password) {
  if (!validEmail(email)) throw new Error('Enter a valid email address.');
  // Dashboard member logins (usernames) only work on /admin, not on the shop.
  if (/@members\.3ambuilds\.com$/i.test(String(email).trim()) && !location.pathname.startsWith('/admin')) throw authError({ code: 'auth/invalid-credential' });
  // Restaurant owner logins the admin made (tappy.fyi/order/admin) only work on the tappy dashboards (order and member).
  if (/@owners\.tappy\.fyi$/i.test(String(email).trim()) && !/^\/(order|tappy-order|member|tappy-member)(\/|$)/.test(location.pathname)) throw authError({ code: 'auth/invalid-credential' });
  await ready;
  const guest = await guestTokenNow();
  try {
    const cred = await signInWithEmailAndPassword(auth, String(email).trim().toLowerCase(), password);
    await claimGuestOrders(guest);
    return cred.user;
  } catch (e) { throw authError(e); }
}

// Always says the same thing, so nobody can probe which emails have accounts.
export async function resetPassword(email) {
  if (!validEmail(email)) throw new Error('Enter your email address first.');
  await api('reset-password', { email: String(email).trim().toLowerCase() }); // sent by us from 3ambuilds.com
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
