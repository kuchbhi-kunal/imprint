export const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export const fail = (status, message) => json(status, { error: message });

export async function readJson(req) {
  try { return await req.json(); } catch { return null; }
}

// The caller's IP (Netlify sets context.ip; the header is a fallback for local dev).
export const clientIp = (req, context) =>
  context?.ip || req.headers.get('x-nf-client-connection-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';

// Runs work after the response has gone out when the platform allows it, so callers aren't kept waiting
// (and response timing doesn't reveal what happened). Falls back to waiting.
export const later = (context, promise) => {
  const p = Promise.resolve(promise).catch((e) => console.error('[later]', e));
  if (context && typeof context.waitUntil === 'function') { context.waitUntil(p); return Promise.resolve(); }
  return p;
};

// A simple fixed-window counter in Firestore: true while `key` has made fewer than `max` calls this window.
export async function allow(key, max, windowSec) {
  const { db, FieldValue } = await import('./firebase.mjs');
  const { createHash } = await import('node:crypto');
  const win = Math.floor(Date.now() / 1000 / windowSec);
  const id = createHash('sha256').update(key + '|' + windowSec + '|' + win).digest('hex').slice(0, 40);
  const ref = db().collection('ratelimits').doc(id);
  try {
    const n = await db().runTransaction(async (tx) => {
      const s = await tx.get(ref);
      const c = (s.exists ? s.data().n : 0) + 1;
      tx.set(ref, { n: c, until: new Date((win + 1) * windowSec * 1000) });
      return c;
    });
    return n <= max;
  } catch (e) { console.error('[ratelimit]', e.message); return true; } // never block real customers because of this
}

// Order numbers look like IMP-7KQ2-9XHD.
export const ORDER_ID_RE = /^IMP-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
