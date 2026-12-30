// Emails through Resend's free plan (3,000 a month):
//   to you:       a new paid order                       (ADMIN_EMAIL)
//   to customers: order confirmed, shipped (with tracking), delivered, and "Find my order" links.
//   Every customer email links to the order's private page (lib/order-link.mjs), which works without signing in.
// Netlify env: RESEND_API_KEY, ADMIN_EMAIL, EMAIL_FROM (e.g. "imprint <orders@3ambuilds.com>", needs the domain
// verified in Resend), SUPPORT_EMAIL (where customer replies go). Without RESEND_API_KEY nothing is sent, nothing breaks.
import { privateOrderLink as orderLink } from './order-link.mjs';
import { promoSummary } from '../../../landing/js/pricing.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const site = () => process.env.URL || 'https://imprint.3ambuilds.com';
const inr = (n) => '₹' + Number(n).toLocaleString('en-IN');
const TEMPLATE = { mono: 'Business', ridge: 'Portfolio', paper: 'Menu', line: 'Creator' };
const itemTitle = (it) => (it.design?.mode === 'template' ? (TEMPLATE[it.design.template] || 'Template') + ' template' : 'Custom design');
// Expected delivery, same rule as landing/js/delivery.js: 7 working days (Mon–Sat) to print + 7 days to deliver.
function deliveryBy(from) {
  const d = new Date((from?.toDate ? from.toDate() : from ? new Date(from) : new Date()).getTime() + 5.5 * 3600e3); // India time
  d.setUTCHours(12, 0, 0, 0);
  for (let n = 0; n < 7;) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() !== 0) n++; }
  d.setUTCDate(d.getUTCDate() + 7);
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}
const phone = (p) => { const m = /^(?:\+?91)?(\d{5})(\d{5})$/.exec(String(p || '').replace(/\s/g, '')); return m ? '+91 ' + m[1] + ' ' + m[2] : p || ''; };

async function send({ to, subject, html, replyTo }) {
  const key = process.env.RESEND_API_KEY;
  if (!key || !to) { console.log('[notify] not sent (set RESEND_API_KEY):', subject); return false; }
  let res;
  try { res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
    signal: AbortSignal.timeout(6000), // never let a slow email hold up a payment confirmation
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || 'imprint <onboarding@resend.dev>',
      to: [to], subject, html,
      ...(replyTo ? { reply_to: replyTo } : {}),
    }),
  });
  } catch (e) { console.error('[notify] email failed', e.message); return false; }
  if (!res.ok) { console.error('[notify] email failed', res.status, await res.text()); return false; }
  return true;
}

// A plain, light email that reads well in Gmail on a phone.
const shell = (title, inner, footer = true) => `<!doctype html><html><body style="margin:0;background:#f4f4f5">
  <div style="max-width:520px;margin:0 auto;padding:28px 20px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55;color:#111">
    <p style="margin:0 0 20px;font-weight:600;font-size:17px;letter-spacing:-0.01em">imprint</p>
    <div style="background:#fff;border-radius:16px;padding:24px">
      <h1 style="margin:0 0 6px;font-size:22px;letter-spacing:-0.02em">${title}</h1>
      ${inner}
    </div>
    ${!footer ? '' : `<p style="margin:18px 4px 0;font-size:12px;color:#888">${process.env.SUPPORT_EMAIL ? `Questions? Just reply to this email or write to ${esc(process.env.SUPPORT_EMAIL)}.` : 'Questions? Just reply to this email.'}</p>`}
  </div></body></html>`;

const summary = (o) => {
  const a = o.address || {};
  const rows = o.items.map((it) => `<tr><td style="padding:6px 0">${esc(itemTitle(it))}</td><td style="padding:6px 0;text-align:right;color:#555">× ${it.qty}</td></tr>`).join('');
  return `
    <table style="width:100%;border-collapse:collapse;margin:18px 0 8px;border-top:1px solid #eee">${rows}
      <tr><td style="padding:6px 0;color:#555">Shipping</td><td style="padding:6px 0;text-align:right;color:#555">${promoSummary(o.amounts).shipping ? inr(promoSummary(o.amounts).shipping) : 'Free'}</td></tr>
      ${o.amounts.promo ? `<tr><td style="padding:6px 0;color:#555">Promo · ${esc(o.amounts.promo)}</td><td style="padding:6px 0;text-align:right;color:#555">${esc(promoSummary(o.amounts).promo)}</td></tr>` : ''}
      <tr><td style="padding:8px 0;border-top:1px solid #eee;font-weight:600">Total paid</td><td style="padding:8px 0;border-top:1px solid #eee;text-align:right;font-weight:600">${inr(o.amounts.total)}</td></tr>
    </table>
    <p style="margin:14px 0 0;color:#555;font-size:14px"><b style="color:#111">Delivering to</b><br>${esc(o.contact.name)}<br>${esc([a.line1, a.line2].filter(Boolean).join(', '))}<br>${esc([a.city, a.state, a.pincode].filter(Boolean).join(', '))}<br>${esc(phone(o.contact.phone))}</p>`;
};
const button = (href, text) => `<p style="margin:22px 0 4px"><a href="${href}" style="display:inline-block;background:#111;color:#fff;padding:11px 20px;border-radius:22px;text-decoration:none;font-weight:600">${text}</a></p>`;

/* ---------- to you ---------- */
export async function emailNewOrder(id, o) {
  const cards = o.items.reduce((n, i) => n + i.qty, 0);
  return send({
    to: process.env.ADMIN_EMAIL,
    subject: `New order ${inr(o.amounts.total)} · ${o.contact.name}`,
    html: shell(`New order · ${inr(o.amounts.total)}`, `
      <p style="margin:0;color:#555">${esc(id)} · ${cards} card${cards > 1 ? 's' : ''}</p>
      <p style="margin:14px 0 0"><b>${esc(o.contact.name)}</b> · ${esc(phone(o.contact.phone))} · ${esc(o.contact.email)}</p>
      ${summary(o)}
      ${button(`${site()}/admin/#order=${encodeURIComponent(id)}`, 'Open in dashboard')}`, false),
  });
}

// Money arrived for an order that was already cancelled or expired: refund it or restore the order.
export async function emailLatePayment(id, o, payment) {
  return send({
    to: process.env.ADMIN_EMAIL,
    subject: `Payment for ${o.status === "expired" ? "an expired" : "a cancelled"} order · ${id} · ${inr(o.amounts.total)}`,
    html: shell('Payment on a closed order', `
      <p style="margin:0;color:#555">Cashfree took <b style="color:#111">${inr(o.amounts.total)}</b> for order <b style="color:#111">${esc(id)}</b>, but the order is <b style="color:#111">${esc(o.status)}</b>. Refund it in Cashfree, or set the order back to Order placed in the dashboard.</p>
      <p style="margin:14px 0 0;color:#555">Payment id: ${esc(payment.paymentId || '—')} · ${esc(o.contact.name)} · ${esc(phone(o.contact.phone))}</p>
      ${button(`${site()}/admin/#order=${encodeURIComponent(id)}`, 'Open in dashboard')}`, false),
  });
}

/* ---------- to the customer ---------- */
export async function emailCustomer(kind, id, o) {
  const first = String(o.contact.name || '').trim().split(/\s+/)[0] || 'there';
  const t = o.tracking || {};
  const url = t.url && /^https:\/\//.test(t.url) ? t.url : '';
  const msg = {
    confirmed: {
      subject: `Order confirmed · ${id}`,
      title: 'Thanks, your order is in',
      body: `<p style="margin:0;color:#555">Hi ${esc(first)}, we’ve received your payment for order <b style="color:#111">${esc(id)}</b>. We’ll print your cards and email you again when they ship.</p>
        <p style="margin:14px 0 0;padding:12px 16px;background:#f4f4f5;border-radius:12px">Expected delivery: <b>by ${esc(deliveryBy(o.paidAt || o.createdAt))}</b></p>${summary(o)}${button(orderLink(id), 'View your order')}`,
    },
    shipped: {
      subject: `Your imprint cards have shipped · ${id}`,
      title: 'Your cards are on the way',
      body: `<p style="margin:0;color:#555">Hi ${esc(first)}, order <b style="color:#111">${esc(id)}</b> has shipped.</p>
        ${t.carrier || t.number ? `<p style="margin:16px 0 0;padding:14px 16px;background:#f4f4f5;border-radius:12px">${t.carrier ? `Courier: <b>${esc(t.carrier)}</b><br>` : ''}${t.number ? `Tracking number: <b>${esc(t.number)}</b>` : ''}</p>` : ''}
        ${url ? button(esc(url), 'Track your parcel') + `<p style="margin:10px 0 0;font-size:14px"><a href="${orderLink(id)}" style="color:#111">View your order</a></p>` : button(orderLink(id), 'View your order')}${summary(o)}`,
    },
    tracking: {
      subject: `Tracking for your imprint order · ${id}`,
      title: 'Your tracking details',
      body: `<p style="margin:0;color:#555">Hi ${esc(first)}, here are the tracking details for order <b style="color:#111">${esc(id)}</b>.</p>
        ${t.carrier || t.number ? `<p style="margin:16px 0 0;padding:14px 16px;background:#f4f4f5;border-radius:12px">${t.carrier ? `Courier: <b>${esc(t.carrier)}</b><br>` : ''}${t.number ? `Tracking number: <b>${esc(t.number)}</b>` : ''}</p>` : ''}
        ${url ? button(esc(url), 'Track your parcel') : button(orderLink(id), 'View your order')}`,
    },
    link: {
      subject: `Your order link · ${id}`,
      title: 'Here’s your order',
      body: `<p style="margin:0;color:#555">Hi ${esc(first)}, use this link to see order <b style="color:#111">${esc(id)}</b> on any device. Keep it to yourself, it shows your delivery address.</p>${button(orderLink(id), 'View your order')}
        <p style="margin:14px 0 0;color:#888;font-size:13px">Didn’t ask for this? You can ignore this email.</p>`,
    },
    delivered: {
      subject: `Delivered · ${id}`,
      title: 'Your cards have arrived',
      body: `<p style="margin:0;color:#555">Hi ${esc(first)}, order <b style="color:#111">${esc(id)}</b> has been delivered. Every card arrives activated, so you can write it with the imprint app: <a href="${site()}/app/" style="color:#111">${site().replace(/^https:\/\//, '')}/app</a>.</p>
        <p style="margin:14px 0 0;color:#555">If anything isn’t right, just reply to this email.</p>`,
    },
  }[kind];
  if (!msg) return false;
  return send({ to: o.contact.email, subject: msg.subject, html: shell(msg.title, msg.body), replyTo: process.env.SUPPORT_EMAIL || undefined });
}

/* ---------- password reset (sent by us, from the verified domain, so it doesn't land in spam) ---------- */
export async function emailPasswordReset(to, link) {
  return send({
    to, replyTo: process.env.SUPPORT_EMAIL, subject: 'Reset your imprint password',
    html: shell('Reset your password', `
      <p style="margin:0;color:#555">Someone (hopefully you) asked to reset the password for your imprint account, ${esc(to)}.</p>
      ${button(esc(link), 'Choose a new password')}
      <p style="margin:16px 0 0;color:#888;font-size:13px">The link works once and expires in an hour. If you didn't ask for this, you can ignore this email; your password stays the same.</p>`),
  });
}

// A restaurant or café asked for tappy (the form under the sign-in on tappy.fyi/order and tappy.fyi/member).
export async function emailLead(l) {
  const row = (k, v) => v ? `<tr><td style="padding:4px 12px 4px 0;color:#888">${k}</td><td style="padding:4px 0">${esc(v)}</td></tr>` : '';
  return send({
    to: process.env.ADMIN_EMAIL, replyTo: l.email || undefined,
    subject: `tappy ${l.product === 'member' ? 'membership' : 'table ordering'} request: ${l.business}`,
    html: shell('New tappy request', `<table style="border-collapse:collapse;font-size:15px">
      ${row('For', l.product === 'member' ? 'Membership cards (tappy member)' : 'Table ordering (tappy order)')}
      ${row('Name', l.name)}${row('Restaurant / café', l.business)}${row('City', l.city)}
      ${row('Phone', phone(l.phone))}${row('Email', l.email)}${row('Message', l.message)}</table>`),
  });
}
