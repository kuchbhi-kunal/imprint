// tappy.fyi/order: helpers shared by the restaurant dashboard and the customer's table page.
import { LOCAL, FIREBASE } from '/js/config.js';
import { pageVars, newId as blockId, STOCK_HOST, STOCK_PATH } from '/js/page-render.js';
import { db } from '/js/fb.js';
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Restaurant address: tappy.fyi/order/<slug>. Same shape as page names.
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;
// A restaurant's id (restaurants/{id}) is its first address and never changes. Its address (r.slug) follows its name;
// every address it has had stays in restaurantSlugs/{address} -> { rid }, so old table cards and QR codes keep working.
export async function restaurantId(addr) {
  const a = await getDoc(doc(db, 'restaurantSlugs', addr)).catch(() => null);
  return a && a.exists() ? a.data().rid : addr;
}
// Which restaurant has used this address (as its id or any of its addresses), or null if it's free.
export async function addressOwner(s) {
  const [a, b] = await Promise.all([getDoc(doc(db, 'restaurants', s)), getDoc(doc(db, 'restaurantSlugs', s))]);
  return a.exists() ? a.id : b.exists() ? b.data().rid : null;
}
// The first free address from a name's address: base, then base-2, base-3 … (an address this restaurant has had counts
// as free for it). null if the name can't make an address.
export const RESERVED = ['edit', 'admin'];
export async function freeAddress(base, rid) {
  base = String(base || '').replace(/^-+|-+$/g, '');
  if (!base) return null;
  for (let n = 1; n <= 30; n++) {
    const end = n === 1 ? '' : '-' + n, s = base.slice(0, 30 - end.length).replace(/-+$/, '') + end;
    if (!SLUG_RE.test(s) || RESERVED.includes(s)) continue;
    const o = await addressOwner(s);
    if (!o || o === rid) return s;
  }
  return null;
}
export const slugify = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '');

// Money is stored in paise (whole numbers), so totals never pick up rounding errors.
export const toPaise = (v) => { const n = parseFloat(String(v ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
export const rupees = (p) => '₹' + (p / 100).toLocaleString('en-IN', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 });
export const plain = (p) => (p / 100).toFixed(p % 100 ? 2 : 0); // for input boxes

// Random ids. Table codes avoid look-alike characters (0/o, 1/l/i) since people may read them aloud.
const ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789';
export const randomCode = (n = 6) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => ALPHA[b % ALPHA.length]).join('');
export const newId = () => randomCode(10);

// Where a table's link points. Locally there's no tappy.fyi, so it opens the table page directly.
export const ORDER_HOST = 'tappy.fyi/order/';
export const tableUrl = (slug, code) => LOCAL
  ? location.origin + '/tappy-order/table.html?r=' + encodeURIComponent(slug) + '&t=' + encodeURIComponent(code)
  : 'https://' + ORDER_HOST + slug + '/' + code;

// The restaurant's own page (menu to browse, no ordering) and where its owner edits the page's blocks and design.
export const restaurantUrl = (slug) => LOCAL ? location.origin + '/tappy-order/table.html?r=' + encodeURIComponent(slug) : 'https://' + ORDER_HOST + slug;
export const pageEditorUrl = (slug) => (LOCAL ? '/editor/' : '/order/edit') + '?r=' + encodeURIComponent(slug);
// The dashboard for one restaurant (?r= lets an admin open anyone's; owners land on their own), and the admin page.
export const dashUrl = (slug) => (LOCAL ? '/tappy-order/' : '/order') + (slug ? '?r=' + encodeURIComponent(slug) : '');
export const adminUrl = () => (LOCAL ? '/tappy-order/?admin=1' : '/order/admin');

/* ---------- the restaurant's page: blocks (as on tappy pages) with the live menu in one spot ---------- */
// The blocks, always with exactly one 'ordermenu' spot (added at the end if missing). New restaurants get just the menu.
export function pageBlocks(r) {
  const list = (r.page && Array.isArray(r.page.blocks) ? r.page.blocks : []).filter((b) => b && typeof b === 'object' && b.type);
  const out = []; let has = false;
  for (const b of list) { if (b.type === 'ordermenu') { if (has) continue; has = true; } out.push(b); }
  if (!has) out.push({ id: blockId(), type: 'ordermenu' });
  return out;
}
export const pageTheme = (r) => (r.page && r.page.theme) || {};
// Pictures uploaded through the page editor (by the owner, or an admin helping out), or the template pictures.
// Anything else isn't shown.
export function imageOkFor() {
  const hosts = LOCAL ? ['http://127.0.0.1:9199'] : ['https://firebasestorage.googleapis.com'];
  const pre = hosts.map((h) => h + '/v0/b/' + FIREBASE.storageBucket + '/o/' + encodeURIComponent('pages/'));
  pre.push((LOCAL ? location.origin : STOCK_HOST) + STOCK_PATH);
  return (u) => typeof u === 'string' && u.length < 1000 && pre.some((x) => u.startsWith(x));
}
// The site's colours (site.css variables) switched to the page's design, so the menu, sheets and buttons match it.
export function orderThemeCss(theme) {
  const v = pageVars(theme), bg = v.t.bg, fg = v.fg;
  const rb = { sharp: '0', square: '8px', round: '14px', pill: '999px' }[v.t.radius];
  const mix = (n) => 'color-mix(in srgb,' + fg + ' ' + n + '%,' + bg + ')';
  return `:root{--bg:${bg};--text:${fg};--surface:${mix(8)};--surface-2:${mix(14)};--surface-3:${mix(22)};--secondary:${v.mute};--tertiary:color-mix(in srgb,${fg} 40%,transparent);--separator:${v.line};--acc:${v.accent};--on-acc:${v.onAccent};--rb:${rb};color-scheme:${v.light ? 'light' : 'dark'}}
.primary,.om .add,.bar button{background:var(--acc);color:var(--on-acc);border-radius:${v.t.radius === 'pill' ? '999px' : rb}}
.om .add,.om .qty{border-radius:${v.t.radius === 'pill' ? '17px' : rb}}
.om .chips button.on{background:var(--acc);color:var(--on-acc)}
.om .chips{background:color-mix(in srgb,${bg} 88%,transparent)}
.bar{background:linear-gradient(color-mix(in srgb,${bg} 0%,transparent),${bg} 30%)}
.toast{background:var(--acc);color:var(--on-acc)}
.input:focus{border-color:color-mix(in srgb,${fg} 35%,transparent)}`;
}
// The menu in its spot on the page. orderable: show Add / quantity buttons (cart: dish id -> qty).
// With more than one section the chips are tabs: only section `tab` is shown (the others are hidden).
export function menuHtml(r, { cart = {}, orderable = false, tab = 0 } = {}) {
  const secs = (r.menu || []).filter((c) => c.items && c.items.length);
  if (!secs.length) return '<div class="om"><p class="muted om-empty">The menu isn’t ready yet.</p></div>';
  const okImg = imageOkFor();
  let h = '<div class="om">';
  const cur = secs.length > 1 && tab >= 0 && tab < secs.length ? tab : 0;
  if (secs.length > 1) h += '<nav class="chips" id="chips" role="tablist">' + secs.map((c, i) => `<button type="button" role="tab" data-tab="${i}" aria-selected="${i === cur}"${i === cur ? ' class="on"' : ''}>${esc(c.name)}</button>`).join('') + '</nav>';
  h += secs.map((c, i) => `<section class="sec" id="s-${i}"${secs.length > 1 && i !== cur ? ' hidden' : ''}><h2>${esc(c.name)}</h2><div class="group">`
    + c.items.map((it) => {
      const n = cart[it.id] || 0, off = it.available === false;
      const ctl = !orderable || off ? '' : n
        ? `<div class="qty" data-id="${esc(it.id)}"><button type="button" data-a="dec" aria-label="One less">−</button><output>${n}</output><button type="button" data-a="inc" aria-label="One more">+</button></div>`
        : `<button class="add" type="button" data-id="${esc(it.id)}" data-a="inc">Add</button>`;
      // With a photo: details on the left; the photo on the right, with the Add button on its bottom edge.
      const img = it.img && okImg(it.img) ? it.img : '';
      const info = `<div class="info"><b>${esc(it.name)}</b>`
        + (it.desc ? '<small>' + esc(it.desc) + '</small>' : '')
        + `<span class="pr">${rupees(it.price)}${off ? ' <span class="sold">· Sold out</span>' : ''}</span></div>`;
      const mark = foodMark(it.type) || '<i class="fm" style="visibility:hidden"></i>';
      if (img) return `<div class="dish has-img${off ? ' off' : ''}">${mark}${info}<div class="pic${ctl ? '' : ' bare'}"><img src="${esc(img)}" alt="" loading="lazy" width="120" height="120">${ctl}</div></div>`;
      return `<div class="dish${off ? ' off' : ''}">${mark}${info}${ctl}</div>`;
    }).join('') + '</div></section>').join('');
  return h + '</div>';
}

// Owner logins made by the admin: a username, stored as <username>@owners.tappy.fyi (see backend/functions/tappy-owners.mjs).
export const OWNER_DOMAIN = 'owners.tappy.fyi';
export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,29}$/;
export const loginEmail = (v) => { v = String(v || '').trim().toLowerCase(); return v.includes('@') ? v : v + '@' + OWNER_DOMAIN; };
export const usernameOf = (email) => (String(email || '').endsWith('@' + OWNER_DOMAIN) ? email.slice(0, -OWNER_DOMAIN.length - 1) : '');
// A password that's easy to read out or type: no look-alike characters.
export const newPassword = () => randomCode(4) + '-' + randomCode(4) + '-' + randomCode(2);

// Veg / non-veg / egg marks, as on Indian menus.
export const FOOD_TYPES = [['veg', 'Veg'], ['nonveg', 'Non-veg'], ['egg', 'Egg'], ['', 'None']];
export const foodMark = (t) => (t === 'veg' || t === 'nonveg' || t === 'egg') ? '<i class="fm ' + t + '" title="' + { veg: 'Veg', nonveg: 'Non-veg', egg: 'Egg' }[t] + '"></i>' : '';

// QR code as a PNG download (black on white, with the quiet zone scanners need).
export function downloadQr(url, name) {
  const q = window.qrcode(0, 'M'); q.addData(url); q.make();
  const n = q.getModuleCount(), quiet = 4, scale = Math.ceil(1024 / (n + quiet * 2)), size = (n + quiet * 2) * scale;
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, size, size); g.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) g.fillRect((k + quiet) * scale, (r + quiet) * scale, scale, scale);
  c.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name + '.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }, 'image/png');
}

// Asks for a short piece of text (a section or table name) in the site's own sheet (needs the #name-bg markup).
export function askText(title, value, placeholder, ok) {
  return new Promise((done) => {
    const bg = $('name-bg'), f = $('name-form'), inp = $('name-in');
    $('name-title').textContent = title; inp.value = value || ''; inp.placeholder = placeholder || ''; $('name-ok').textContent = ok || 'Save';
    const end = (v) => { bg.classList.remove('open'); removeEventListener('keydown', key); f.onsubmit = bg.onclick = $('name-no').onclick = null; done(v); };
    const key = (e) => { if (e.key === 'Escape') end(null); };
    f.onsubmit = (e) => { e.preventDefault(); const v = inp.value.trim(); if (v) end(v); else inp.focus(); };
    $('name-no').onclick = () => end(null);
    bg.onclick = (e) => { if (e.target === bg) end(null); };
    addEventListener('keydown', key);
    bg.classList.add('open'); inp.focus(); inp.select();
  });
}

// A yes/no question in the site's own dialog (needs the #ask markup on the page).
export function ask(title, text, ok, danger, alone, no) {
  return new Promise((done) => {
    const bg = $('ask'), okb = $('ask-ok'), nob = $('ask-no');
    $('ask-title').textContent = title; $('ask-text').textContent = text || ''; $('ask-text').hidden = !text;
    okb.textContent = ok || 'OK'; okb.classList.toggle('danger', !!danger); nob.hidden = !!alone; nob.textContent = no || 'Cancel';
    const end = (v) => { bg.classList.remove('open'); removeEventListener('keydown', key); okb.onclick = nob.onclick = bg.onclick = null; done(v); };
    const key = (e) => { if (e.key === 'Escape') end(false); };
    okb.onclick = () => end(true); nob.onclick = () => end(false);
    bg.onclick = (e) => { if (e.target === bg) end(false); };
    addEventListener('keydown', key);
    bg.classList.add('open'); (alone ? okb : nob).focus();
  });
}

/* ---------- the bill ----------
   Charges (restaurant.charges) are applied in order. A % charge is taken on the food subtotal, or with base 'all' on
   the food plus the other charges above it (e.g. GST on a service charge). Charges with base 'all' are taxes: they
   never count towards each other, so SGST isn't charged on CGST. Fixed charges are added as they are.
   Each amount is rounded to the paisa, and the total to the nearest rupee (shown as "Round off"). */
export const chargeLabel = (c) => c.kind === 'pct' ? (+c.value) + '%' + (c.base === 'all' ? ' of food + other charges above' : ' of food') : rupees(c.value);
export function computeBill(orders, charges) {
  const map = new Map();
  for (const o of orders) {
    if (o.status !== 'accepted' && o.status !== 'served') continue;
    for (const l of o.lines || []) {
      const k = l.id + '|' + l.price, cur = map.get(k);
      if (cur) cur.qty += l.qty; else map.set(k, { name: l.name, price: l.price, qty: l.qty });
    }
  }
  const items = [...map.values()];
  const subtotal = items.reduce((n, l) => n + l.price * l.qty, 0);
  let running = subtotal, taxable = subtotal; // taxable: food + charges that aren't themselves taxes on charges
  const lines = [];
  for (const c of charges || []) {
    if (!c.on || !subtotal) continue;
    const onAll = c.kind === 'pct' && c.base === 'all';
    const amount = c.kind === 'pct' ? Math.round(((onAll ? taxable : subtotal) * c.value) / 100) : Math.round(c.value);
    if (!amount) continue;
    lines.push({ name: c.name, note: c.kind === 'pct' ? (+c.value) + '%' : '', optional: !!c.optional, amount });
    running += amount;
    if (!onAll) taxable += amount;
  }
  const total = Math.round(running / 100) * 100;
  return { items, subtotal, lines, roundOff: total - running, total, waiting: orders.filter((o) => o.status === 'new').length };
}
// The bill as HTML rows (used on the customer's bill and the staff table card).
export function billHtml(b, { items = true } = {}) {
  const row = (l, r, cls = '') => `<div class="bl ${cls}"><span>${l}</span><span>${r}</span></div>`;
  return (items ? b.items.map((l) => row(l.qty + ' × ' + esc(l.name), rupees(l.price * l.qty))).join('') : '')
    + row('Subtotal', rupees(b.subtotal), 'sub')
    + b.lines.map((l) => row(esc(l.name) + (l.note ? ' (' + l.note + ')' : '') + (l.optional ? ' <em>optional</em>' : ''), rupees(l.amount))).join('')
    + (b.roundOff ? row('Round off', (b.roundOff > 0 ? '+' : '−') + rupees(Math.abs(b.roundOff))) : '')
    + row('Total', rupees(b.total), 'tot');
}
