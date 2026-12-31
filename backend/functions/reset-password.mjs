// POST /.netlify/functions/reset-password   { email }
// Sends the "reset your password" email through Resend from our own domain (Firebase's own sender lands in spam).
// Always gives the same reply, so nobody can use it to find out which emails have accounts.
import { createHash } from 'node:crypto';
import { auth, db, usingEmulators } from './lib/firebase.mjs';
import { json, fail, readJson, allow, clientIp, later } from './lib/http.mjs';
import { emailPasswordReset } from './lib/notify.mjs';

const OK = { ok: true };
const SITE = 'https://imprint.3ambuilds.com';

export default async (req, context) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const email = String(((await readJson(req)) || {}).email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return fail(400, 'Enter a valid email address.');
  // Member usernames are internal addresses with no inbox: the admin sets their password in Settings instead.
  if (email.endsWith('@members.3ambuilds.com') || email.endsWith('@owners.tappy.fyi')) return json(200, OK); // made-up logins: no inbox

  if (!(await allow('reset:' + clientIp(req, context), 5, 600))) return fail(429, 'Too many tries. Please wait a few minutes.');
  // The work runs after we answer, so the reply looks the same (and takes as long) whether or not the account exists.
  await later(context, sendReset(email));
  return json(200, OK);
};

async function sendReset(email) {
  // At most one email a minute per address.
  const ref = db().collection('resets').doc(createHash('sha256').update(email).digest('hex'));
  const last = (await ref.get()).data()?.at || 0;
  if (Date.now() - last < 60e3) return;

  let link;
  try { link = await auth().generatePasswordResetLink(email, { url: SITE + '/account/' }); }
  catch (e) { if (e.code !== 'auth/user-not-found' && e.code !== 'auth/email-not-found') console.error('[reset]', e.code || e.message); return; }
  await ref.set({ at: Date.now() }); // only for real accounts

  // Our own styled page (landing/reset/) handles the code.
  const oob = new URL(link).searchParams.get('oobCode');
  link = (usingEmulators ? 'http://localhost:8888' : SITE) + '/reset/?oobCode=' + encodeURIComponent(oob);
  await emailPasswordReset(email, link);
}
