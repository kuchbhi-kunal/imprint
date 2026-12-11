// One order: status, designs, totals and address. Readable by the person who placed it (and admins).
import { ready, db, api } from '/js/fb.js';
import { spin } from '/js/spin.js';
import { SUPPORT_EMAIL } from '/js/config.js';
import { money } from '/js/pricing.js';
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { STATUS, FLOW, FILE_LABEL, fmtSize, fmtDate, fmtPhone, itemImages, toDate } from '/js/orders-ui.js';

const C = window.ImprintCard;
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const id = params.get('id') || '';
const key = params.get('key') || '';
const ORDER_ID = /^IMP-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

async function main() {
  const u = await ready;
  let o = null, viaLink = false;
  // A private link (from an email) opens the order on any device, signed in or not.
  if (key && ORDER_ID.test(id)) {
    try { o = (await api('order-view', { orderId: id, key })).order; viaLink = true; } catch (_) { /* bad or old link */ }
  }
  if (!o && u && ORDER_ID.test(id)) {
    try { const s = await getDoc(doc(db, 'orders', id)); if (s.exists()) o = s.data(); } catch (_) { /* not theirs */ }
  }
  // Back from a payment redirect (e.g. inside an in-app browser): confirm with the server, then clear the cart.
  if (o && o.status === 'pending_payment') {
    const v = await api('verify-payment', { orderId: id }).catch(() => null);
    if (v && v.status === 'paid') { try { o = (await getDoc(doc(db, 'orders', id))).data(); } catch (_) {} }
  }
  if (o && o.status !== 'pending_payment' && params.get('new') === '1') {
    // Back from paying: remove just the designs in this order (anything added meanwhile stays).
    let p = null; try { p = JSON.parse(localStorage.getItem('imprint-pending') || 'null'); } catch { /* ignore */ }
    if (p && p.orderId === id) {
      import('/js/cart.js').then((c) => c.removeMany(p.itemIds || [])).catch(() => {});
      localStorage.removeItem('imprint-pending'); sessionStorage.removeItem('imprint-promo');
    }
  }
  $('loading').hidden = true;
  if (!o) { showFind(); return; }
  $('view').hidden = false;
  // Back: to wherever they came from on this site, else their orders (or the shop, for private-link visitors).
  const back = $('back');
  const ref = (() => { try { const r = new URL(document.referrer); return r.origin === location.origin ? r : null; } catch { return null; } })();
  if (viaLink && !ref) { back.href = '/'; $('back-label').textContent = 'Shop'; }
  back.addEventListener('click', (e) => { if (ref && !/^\/(cart|reset)\//.test(ref.pathname) && history.length > 1) { e.preventDefault(); history.back(); } });
  $('thanks').hidden = params.get('new') !== '1' || o.status === 'pending_payment';
  if (params.get('new') === '1') history.replaceState(null, '', '/order/?id=' + encodeURIComponent(id) + (viaLink ? '&key=' + encodeURIComponent(key) : ''));

  $('o-id').textContent = id;
  $('o-date').textContent = 'Placed ' + fmtDate(o.paidAt || o.createdAt, true);
  if (['paid', 'printing', 'shipped'].includes(o.status)) { // not yet delivered: when to expect it
    $('o-eta').textContent = 'Expected delivery by ' + window.ImprintDelivery.text(toDate(o.paidAt || o.createdAt));
    $('o-eta').hidden = false;
  }
  $('o-status').textContent = STATUS[o.status] || o.status;
  $('o-status').className = 'pill ' + o.status;
  const at = FLOW.indexOf(o.status);
  $('steps').innerHTML = ['cancelled', 'expired'].includes(o.status) ? '' : FLOW.map((s, i) => `<div class="step ${i <= at ? 'on' : ''}"><i></i>${STATUS[s]}</div>`).join('');
  // What happens next: printing → shipping → setting up the card, with the current step highlighted.
  const nextAt = { paid: 0, printing: 0, shipped: 1, delivered: 2 }[o.status];
  $('o-next').hidden = nextAt === undefined;
  if (nextAt !== undefined) $('o-next').querySelectorAll('li').forEach((li, i) => { li.className = i < nextAt ? 'done' : i === nextAt ? 'now' : ''; });
  const t = o.tracking || {};
  const url = t.url && /^https:\/\//.test(t.url) ? t.url : '';
  if (t.carrier || t.number || url) { // show whatever has been filled in
    const rows = [];
    if (t.carrier) rows.push(`<div><dt>Courier</dt><dd>${C.esc(t.carrier)}</dd></div>`);
    if (t.number) rows.push(`<div><dt>Tracking number</dt><dd>${C.esc(t.number)}</dd></div>`);
    $('o-track').hidden = false;
    $('o-track').innerHTML = (rows.length ? `<dl>${rows.join('')}</dl>` : '')
      + (url ? `<a class="ghost" href="${C.esc(url)}" target="_blank" rel="noopener">Track parcel ↗</a>` : '');
  }

  const box = $('o-items');
  for (const it of o.items) {
    const d = C.describe(it.design);
    const files = Object.entries(it.files || {}).map(([k, f]) => `${FILE_LABEL[k]} · ${f.info ? f.info + ' · ' : ''}${fmtSize(f.size)}`);
    if (it.design.mode === 'custom' && !it.files.back) files.push('Back · blank');
    const row = document.createElement('div'); row.className = 'o-item';
    row.innerHTML = `<div class="slot"></div><div><h3>${C.esc(d.title)} × ${it.qty}</h3>${d.lines.concat(files).map((l) => `<p class="note">${C.esc(l)}</p>`).join('')}</div>`;
    (viaLink ? linkImages(it) : itemImages(it)).then((imgs) => row.querySelector('.slot').appendChild(C.flipCard(it.design, imgs)));
    box.appendChild(row);
  }

  const a = o.amounts;
  $('o-sum').innerHTML = [
    [a.cards === 1 ? '1 card' : a.cards + ' cards', money(a.subtotal)],
    ['Shipping', a.shipping ? money(a.shipping) : 'Free'],
    ...(a.promo ? [['Promo · ' + C.esc(a.promo), '−' + money(a.subtotal + a.shipping - a.total)]] : []),
    ['Total paid', money(a.total), true],
  ].map((r) => `<div class="row${r[2] ? ' total' : ''}"><span>${r[0]}</span><span>${r[1]}</span></div>`).join('');
  const ad = o.address;
  $('o-addr').innerHTML = [o.contact.name, ad.line1, ad.line2, `${ad.city}, ${ad.state} ${ad.pincode}`, fmtPhone(o.contact.phone)].filter(Boolean).map(C.esc).join('<br>');
  $('o-guest').hidden = viaLink || !u || !u.isAnonymous;
  $('o-help').innerHTML = SUPPORT_EMAIL ? `Questions? Email <a class="link" href="mailto:${C.esc(SUPPORT_EMAIL)}?subject=${encodeURIComponent('Order ' + id)}">${C.esc(SUPPORT_EMAIL)}</a> with your order number.` : '';
}
// Images on a private-link view come with ready-made URLs from the server.
async function linkImages(it) {
  const out = {};
  for (const [k, f] of Object.entries(it.files || {})) out[k] = f.previewUrl || null;
  return out;
}

// "Order not found" doubles as "Find my order": order number + email → the private link, by email.
function showFind() {
  $('nope').hidden = false;
  const f = $('find-form');
  if (!id || params.get('find') === '1') {
    $('nope-title').textContent = 'Find your order';
    $('nope-sub').textContent = 'Enter your order number and the email you used at checkout. We’ll email you a private link to it.';
  }
  if (ORDER_ID.test(id)) f.elements.orderId.value = id;
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const m = $('find-msg'), go = $('find-go');
    const orderId = f.elements.orderId.value.trim().toUpperCase().replace(/\s+/g, '');
    const email = f.elements.email.value.trim();
    m.hidden = true;
    if (!ORDER_ID.test(orderId)) { m.className = 'err'; m.textContent = 'Order numbers look like IMP-AB12-CD34. It’s in your confirmation email.'; m.hidden = false; return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { m.className = 'err'; m.textContent = 'Enter the email you used at checkout.'; m.hidden = false; return; }
    await spin(go, async () => {
      try { const r = await api('find-order', { orderId, email }); m.className = 'ok note'; m.textContent = r.message; }
      catch (err) { m.className = 'err'; m.textContent = err.message; }
    });
    m.hidden = false;
  });
}

main();
