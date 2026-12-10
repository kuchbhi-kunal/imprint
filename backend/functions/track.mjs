// POST /.netlify/functions/track  { e: 'visit' | 'cart_add' | 'checkout' }
// Adds one to today's counter for the dashboard. No cookies, no personal data.
import { db, FieldValue, today } from './lib/firebase.mjs';
import { allow, clientIp } from './lib/http.mjs';

const KEYS = { visit: 'visits', cart_add: 'cart_adds', checkout: 'checkouts' };
export default async (req, context) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  let e; try { e = (await req.json()).e; } catch { /* ignore */ }
  const key = KEYS[e];
  if (!process.env.FIREBASE_PROJECT_ID) return new Response(null, { status: 204 }); // not connected to Firebase yet
  // Counts at most a few of each event per visitor per day, so the numbers can't be pumped up by a script.
  if (key && !/bot|crawl|spider|preview/i.test(req.headers.get('user-agent') || '') && (await allow('t:' + e + ':' + clientIp(req, context), 5, 86400))) {
    await db().collection('stats').doc(today()).set({ [key]: FieldValue.increment(1) }, { merge: true });
  }
  return new Response(null, { status: 204 });
};
