// POST /.netlify/functions/order-view   { orderId, key }
// Opens one order from a private link (emails, "Find my order"). No sign-in needed; the key is the permission.
import { db, bucket, usingEmulators } from './lib/firebase.mjs';
import { json, fail, readJson } from './lib/http.mjs';
import { keyOk } from './lib/order-link.mjs';
import { randomUUID } from 'node:crypto';

const iso = (ts) => (ts?.toDate ? ts.toDate().toISOString() : ts || null);

// A Firebase-style download URL for one preview image (the same kind the browser SDK makes).
async function previewUrl(path) {
  if (!path) return null;
  try {
    const f = bucket().file(path);
    const [meta] = await f.getMetadata();
    let token = String(meta.metadata?.firebaseStorageDownloadTokens || '').split(',')[0];
    if (!token) { token = randomUUID(); await f.setMetadata({ metadata: { firebaseStorageDownloadTokens: token } }); }
    const host = usingEmulators ? `http://${process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199'}` : 'https://firebasestorage.googleapis.com';
    return `${host}/v0/b/${f.bucket.name}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
  } catch { return null; }
}

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const { orderId, key } = (await readJson(req)) || {};
  if (!keyOk(orderId, key)) return fail(404, 'Order not found');
  const snap = await db().collection('orders').doc(orderId).get();
  const o = snap.exists ? snap.data() : null;
  if (!o || ['pending_payment', 'expired'].includes(o.status)) return fail(404, 'Order not found');

  const items = await Promise.all(o.items.map(async (it) => {
    const files = {};
    for (const [k, f] of Object.entries(it.files || {})) {
      files[k] = { info: f.info || '', size: f.size || 0, previewUrl: await previewUrl(f.previewPath) };
    }
    return { design: it.design, qty: it.qty, files };
  }));
  return json(200, {
    order: {
      status: o.status, createdAt: iso(o.createdAt), paidAt: iso(o.paidAt),
      tracking: o.tracking || null, items, amounts: o.amounts, address: o.address,
      contact: { name: o.contact?.name || '', phone: o.contact?.phone || '' },
    },
  });
};
