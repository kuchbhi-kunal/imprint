import crypto from 'node:crypto';
import { usingEmulators } from './firebase.mjs';

// Cashfree Payment Gateway (API version 2026-01-01).
// Netlify env: CASHFREE_APP_ID, CASHFREE_SECRET_KEY, CASHFREE_ENV = "sandbox" (test keys) or "production" (live keys).
// Mock payments exist only for local testing: they need PAYMENTS_MODE=mock AND the Firebase emulators,
// so on the live site payments are always real and confirmed with Cashfree.
export const mockPayments = process.env.PAYMENTS_MODE === 'mock' && usingEmulators;

const API_VERSION = '2026-01-01';
export const cfMode = () => (process.env.CASHFREE_ENV === 'production' ? 'production' : 'sandbox');
const base = () => (cfMode() === 'production' ? 'https://api.cashfree.com/pg' : 'https://sandbox.cashfree.com/pg');
const site = () => process.env.URL || 'https://imprint.3ambuilds.com';

async function cf(method, path, body) {
  const id = process.env.CASHFREE_APP_ID, secret = process.env.CASHFREE_SECRET_KEY;
  if (!id || !secret) throw new Error('Cashfree keys are not set');
  const res = await fetch(base() + path, {
    method,
    headers: { 'content-type': 'application/json', 'x-client-id': id, 'x-client-secret': secret, 'x-api-version': API_VERSION },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Cashfree ${method} ${path} failed: ${res.status} ${JSON.stringify(data).slice(0, 300)}`);
  return data;
}

// Opens a Cashfree order for our order id; returns the session the browser checkout needs.
export async function createPayment({ orderId, amount, uid, contact }) {
  if (mockPayments) return { sessionId: 'mock', cfOrderId: 'mock_' + crypto.randomBytes(6).toString('hex'), mock: true };
  const name = String(contact.name).trim();
  const r = await cf('POST', '/orders', {
    order_id: orderId, // IMP-XXXX-XXXX: letters, digits and hyphens, as Cashfree allows
    order_amount: amount,
    order_currency: 'INR',
    customer_details: {
      customer_id: String(uid).replace(/[^a-zA-Z0-9]/g, '').slice(0, 50) || 'guest',
      customer_phone: contact.phone, // 10 digits
      customer_email: contact.email,
      customer_name: name.length >= 3 ? name.slice(0, 100) : name + ' .',
    },
    order_meta: {
      return_url: `${site()}/order/?id=${encodeURIComponent(orderId)}&new=1`, // used when the popup can't open (in-app browsers)
      notify_url: `${site()}/.netlify/functions/cashfree-webhook`,
    },
    order_expiry_time: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    order_note: 'imprint order ' + orderId,
  });
  return { sessionId: r.payment_session_id, cfOrderId: String(r.cf_order_id), mock: false };
}

// Asks Cashfree whether the order is paid, and by which payment. Never trusts the browser.
export async function paymentStatus(orderId) {
  const o = await cf('GET', '/orders/' + encodeURIComponent(orderId));
  const payments = await cf('GET', '/orders/' + encodeURIComponent(orderId) + '/payments').catch(() => []);
  if (o.order_status !== 'PAID') {
    // A UPI payment still waiting for the customer's approval: tell the page not to start a new payment.
    const attempting = (Array.isArray(payments) ? payments : []).some((x) => x.payment_status === 'PENDING');
    return { paid: false, status: o.order_status, attempting };
  }
  const p = (Array.isArray(payments) ? payments : []).find((x) => x.payment_status === 'SUCCESS') || {};
  return { paid: true, amount: Number(p.payment_amount ?? o.order_amount), paymentId: p.cf_payment_id ? String(p.cf_payment_id) : null, method: p.payment_group || null };
}

// Webhook signature: Base64(HMAC_SHA256(timestamp + raw body, secret key)).
export function webhookSignatureOk(rawBody, timestamp, signature) {
  const secret = process.env.CASHFREE_SECRET_KEY;
  if (!secret || !timestamp || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(timestamp + rawBody).digest('base64');
  const x = Buffer.from(expected), y = Buffer.from(String(signature));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
// The signed timestamp must be recent, so a captured webhook can't be replayed much later. Generous on purpose:
// Cashfree retries for hours, and paying twice is already impossible (markPaid only marks a pending order).
// Cashfree sends milliseconds; seconds are accepted too. Up to 5 minutes ahead allows for clock drift.
export const WEBHOOK_MAX_AGE_MS = 3 * 864e5;
export function webhookFresh(timestamp, nowMs = Date.now()) {
  let t = Number(timestamp);
  if (!Number.isFinite(t) || t <= 0) return false;
  if (t < 1e12) t *= 1000;
  return t <= nowMs + 300e3 && nowMs - t <= WEBHOOK_MAX_AGE_MS;
}
