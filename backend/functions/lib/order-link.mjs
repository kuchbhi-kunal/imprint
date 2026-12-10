// Private order links: /order/?id=IMP-XXXX-XXXX&key=…  open an order on any device, no account needed.
// The key is an HMAC of the order number, so nothing is stored and a key can't be guessed from the number.
// Secret: ORDER_LINK_SECRET if set, otherwise derived from the service-account key that's already on Netlify.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { usingEmulators } from './firebase.mjs';

function secret() {
  const s = process.env.ORDER_LINK_SECRET || process.env.FIREBASE_PRIVATE_KEY || (usingEmulators ? 'local-dev-only' : '');
  if (!s) throw new Error('No secret for order links');
  return s;
}

export const ORDER_ID = /^IMP-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
export const orderKey = (id) => createHmac('sha256', secret()).update('order-link:' + id).digest('base64url').slice(0, 24);

export function keyOk(id, key) {
  if (!ORDER_ID.test(id || '') || typeof key !== 'string' || key.length !== 24) return false;
  const a = Buffer.from(orderKey(id)), b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

const site = () => process.env.URL || 'https://imprint.3ambuilds.com';
export const privateOrderLink = (id) => `${site()}/order/?id=${encodeURIComponent(id)}&key=${orderKey(id)}`;
