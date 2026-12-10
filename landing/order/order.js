// One order: status, designs, totals and address. Readable by the person who placed it (and admins).
import { ready, db, api } from '/js/fb.js';
import { SUPPORT_EMAIL } from '/js/config.js';
import { money } from '/js/pricing.js';
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { STATUS, FLOW, FILE_LABEL, fmtSize, fmtDate, fmtPhone, itemImages } from '/js/orders-ui.js';

const C = window.ImprintCard;
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const id = params.get('id') || '';

async function main() {
  const u = await ready;
  let o = null;
  if (u && /^IMP-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(id)) {
    try { const s = await getDoc(doc(db, 'orders', id)); if (s.exists()) o = s.data(); } catch (_) { /* not theirs */ }
  }
  // Back from a payment redirect (e.g. inside an in-app browser): confirm with the server, then clear the cart.
  if (o && o.status === 'pending_payment') {
    const v = await api('verify-payment', { orderId: id }).catch(() => null);
    if (v && v.status === 'paid') { try { o = (await getDoc(doc(db, 'orders', id))).data(); } catch (_) {} }
  }
  if (o && o.status !== 'pending_payment' && params.get('new') === '1') import('/js/cart.js').then((c) => c.clear()).catch(() => {});
  $('loading').hidden = true;
  if (!o) { $('nope').hidden = false; return; }
  $('view').hidden = false;
  $('thanks').hidden = params.get('new') !== '1' || o.status === 'pending_payment';
  if (params.get('new') === '1') history.replaceState(null, '', '/order/?id=' + encodeURIComponent(id));

  $('o-id').textContent = id;
  $('o-date').textContent = 'Placed ' + fmtDate(o.paidAt || o.createdAt, true);
  $('o-status').textContent = STATUS[o.status] || o.status;
  $('o-status').className = 'pill ' + o.status;
  const at = FLOW.indexOf(o.status);
  $('steps').innerHTML = o.status === 'cancelled' ? '' : FLOW.map((s, i) => `<div class="step ${i <= at ? 'on' : ''}"><i></i>${STATUS[s]}</div>`).join('');
  const t = o.tracking || {};
  const url = t.url && /^https:\/\//.test(t.url) ? t.url : '';
  if (t.carrier || t.number || url) { // show whatever has been filled in
    const parts = [];
    if (t.carrier) parts.push(`Courier: <b>${C.esc(t.carrier)}</b>`);
    if (t.number) parts.push(`Tracking number: <b>${C.esc(t.number)}</b>`);
    if (url) parts.push(`<a class="link" href="${C.esc(url)}" target="_blank" rel="noopener">Track parcel</a>`);
    $('o-track').hidden = false;
    $('o-track').innerHTML = parts.join(' · ');
  }

  const box = $('o-items');
  for (const it of o.items) {
    const d = C.describe(it.design);
    const files = Object.entries(it.files || {}).map(([k, f]) => `${FILE_LABEL[k]} · ${f.info ? f.info + ' · ' : ''}${fmtSize(f.size)}`);
    if (it.design.mode === 'custom' && !it.files.back) files.push('Back · blank');
    const row = document.createElement('div'); row.className = 'o-item';
    row.innerHTML = `<div class="slot"></div><div><h3>${C.esc(d.title)} × ${it.qty}</h3>${d.lines.concat(files).map((l) => `<p class="note">${C.esc(l)}</p>`).join('')}</div>`;
    itemImages(it).then((imgs) => row.querySelector('.slot').appendChild(C.flipCard(it.design, imgs)));
    box.appendChild(row);
  }

  const a = o.amounts;
  $('o-sum').innerHTML = [
    [a.cards === 1 ? '1 card' : a.cards + ' cards', money(a.subtotal)],
    ['Shipping', a.shipping ? money(a.shipping) : 'Free'],
    ['Total paid', money(a.total), true],
  ].map((r) => `<div class="row${r[2] ? ' total' : ''}"><span>${r[0]}</span><span>${r[1]}</span></div>`).join('');
  const ad = o.address;
  $('o-addr').innerHTML = [o.contact.name, ad.line1, ad.line2, `${ad.city}, ${ad.state} ${ad.pincode}`, fmtPhone(o.contact.phone)].filter(Boolean).map(C.esc).join('<br>');
  $('o-guest').hidden = !u.isAnonymous;
  $('o-help').innerHTML = SUPPORT_EMAIL ? `Questions? Email <a class="link" href="mailto:${C.esc(SUPPORT_EMAIL)}?subject=${encodeURIComponent('Order ' + id)}">${C.esc(SUPPORT_EMAIL)}</a> with your order number.` : '';
}
main();
