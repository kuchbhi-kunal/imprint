import crypto from 'node:crypto';
import { usingEmulators } from './firebase.mjs';

// Mock payments exist only for local testing: they need PAYMENTS_MODE=mock AND the Firebase emulators.
// On the live site (no emulators) this is always false, so payments are always real and verified.
export const mockPayments = process.env.PAYMENTS_MODE === 'mock' && usingEmulators;

const keyId = () => process.env.RAZORPAY_KEY_ID;
const keySecret = () => process.env.RAZORPAY_KEY_SECRET;

export async function createRazorpayOrder({ amountPaise, receipt, notes }) {
  if (mockPayments) return { id: 'order_mock_' + crypto.randomBytes(6).toString('hex'), amount: amountPaise, currency: 'INR', mock: true };
  if (!keyId() || !keySecret()) throw new Error('Razorpay keys are not set');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Basic ' + Buffer.from(keyId() + ':' + keySecret()).toString('base64') },
    body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt, notes }),
  });
  if (!res.ok) throw new Error('Razorpay order failed: ' + res.status + ' ' + (await res.text()).slice(0, 200));
  return res.json();
}

const safeEqual = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// Checkout's success callback: signature = HMAC_SHA256(order_id + "|" + payment_id, key_secret)
export function paymentSignatureOk(orderId, paymentId, signature) {
  if (mockPayments) return true;
  const expected = crypto.createHmac('sha256', keySecret()).update(orderId + '|' + paymentId).digest('hex');
  return safeEqual(expected, signature);
}

// Webhooks: signature = HMAC_SHA256(raw body, webhook secret)
export function webhookSignatureOk(rawBody, signature) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return safeEqual(expected, signature);
}

export const publicKeyId = () => (mockPayments ? 'mock' : keyId());
