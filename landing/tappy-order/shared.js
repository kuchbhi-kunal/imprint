// tappy.fyi/order: helpers shared by the restaurant dashboard and the customer's table page.
import { LOCAL } from '/js/config.js';

export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Restaurant address: tappy.fyi/order/<slug>. Same shape as page names.
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;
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
export function ask(title, text, ok, danger, alone) {
  return new Promise((done) => {
    const bg = $('ask'), okb = $('ask-ok'), nob = $('ask-no');
    $('ask-title').textContent = title; $('ask-text').textContent = text || ''; $('ask-text').hidden = !text;
    okb.textContent = ok || 'OK'; okb.classList.toggle('danger', !!danger); nob.hidden = !!alone;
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
