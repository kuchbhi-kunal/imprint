// POST /.netlify/functions/track  { e: 'visit' | 'cart_add' | 'checkout' }
// Adds one to today's counter for the dashboard. No cookies, no personal data.
import { db, FieldValue, today } from './lib/firebase.mjs';

const KEYS = { visit: 'visits', cart_add: 'cart_adds', checkout: 'checkouts' };
export default async (req) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  let e; try { e = (await req.json()).e; } catch { /* ignore */ }
  const key = KEYS[e];
  if (!process.env.FIREBASE_PROJECT_ID) return new Response(null, { status: 204 }); // not connected to Firebase yet
  if (key && !/bot|crawl|spider|preview/i.test(req.headers.get('user-agent') || '')) {
    await db().collection('stats').doc(today()).set({ [key]: FieldValue.increment(1) }, { merge: true });
  }
  return new Response(null, { status: 204 });
};
