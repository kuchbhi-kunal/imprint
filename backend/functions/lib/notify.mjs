// New-order email to you, through Resend's free plan (3,000 emails a month).
// Without RESEND_API_KEY it just logs, so nothing breaks before it's set up.
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export async function emailNewOrder(id, o) {
  const key = process.env.RESEND_API_KEY, to = process.env.ADMIN_EMAIL;
  const site = process.env.URL || 'https://imprint.3ambuilds.com';
  const cards = o.items.reduce((n, i) => n + i.qty, 0);
  const a = o.address || {};
  const html = `
    <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;line-height:1.5;color:#111">
      <h2 style="margin:0 0 8px">New order · ₹${o.amounts.total.toLocaleString('en-IN')}</h2>
      <p style="margin:0 0 16px;color:#555">${cards} card${cards > 1 ? 's' : ''} · ${o.items.length} design${o.items.length > 1 ? 's' : ''}</p>
      <p style="margin:0"><b>${esc(o.contact.name)}</b> · ${esc(o.contact.phone)}${o.contact.email ? ' · ' + esc(o.contact.email) : ''}</p>
      <p style="margin:4px 0 16px;color:#555">${esc([a.line1, a.line2, a.city, a.state, a.pincode].filter(Boolean).join(', '))}</p>
      <p><a href="${site}/admin/#order=${id}" style="display:inline-block;background:#111;color:#fff;padding:10px 18px;border-radius:20px;text-decoration:none">Open in dashboard</a></p>
    </div>`;
  if (!key || !to) { console.log('[notify] new order', id, '(set RESEND_API_KEY and ADMIN_EMAIL to get emails)'); return; }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || 'imprint orders <onboarding@resend.dev>',
      to: [to],
      subject: `New order ₹${o.amounts.total.toLocaleString('en-IN')} · ${o.contact.name}`,
      html,
    }),
  });
  if (!res.ok) console.error('[notify] email failed', res.status, await res.text());
}
