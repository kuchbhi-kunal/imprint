// POST /.netlify/functions/lead  { product: 'order'|'member', name, business, city, phone, email?, message?, website? }
// The "want this for your restaurant or café?" form under the sign-in on tappy.fyi/order and tappy.fyi/member.
// Saved to leads/ (imprint admins see them on the admin pages) and emailed to ADMIN_EMAIL.
// `website` is a hidden field people never see: bots fill it in, so those requests are quietly dropped.
import { db, FieldValue } from './lib/firebase.mjs';
import { json, fail, readJson, allow, clientIp, later } from './lib/http.mjs';
import { emailLead } from './lib/notify.mjs';

const clip = (v, n) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, n);

export default async (req, context) => {
  if (req.method !== 'POST') return fail(405, 'POST only');
  const b = (await readJson(req)) || {};
  if (b.website) return json(200, { ok: true });
  const l = {
    product: b.product === 'member' ? 'member' : 'order',
    name: clip(b.name, 80), business: clip(b.business, 100), city: clip(b.city, 60),
    phone: clip(b.phone, 20).replace(/[^\d+]/g, ''), email: clip(b.email, 120).toLowerCase(),
    message: String(b.message ?? '').trim().slice(0, 1000),
  };
  if (!l.name) return fail(400, 'Enter your name.');
  if (!l.business) return fail(400, 'Enter your restaurant or café’s name.');
  if (!/^\+?\d{10,13}$/.test(l.phone)) return fail(400, 'Enter a phone number we can call, like 98765 43210.');
  if (l.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(l.email)) return fail(400, 'That email doesn’t look right.');
  if (!(await allow('lead|' + clientIp(req, context), 5, 3600))) return fail(429, 'Too many requests. Please try again in a while.');
  await db().collection('leads').add({ ...l, at: FieldValue.serverTimestamp(), status: 'new' });
  await later(context, emailLead(l));
  return json(200, { ok: true });
};
