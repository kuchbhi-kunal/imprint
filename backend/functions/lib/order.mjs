import crypto from 'node:crypto';
import { db, bucket, FieldValue, today } from './firebase.mjs';
import { emailNewOrder, emailCustomer, emailLatePayment } from './notify.mjs';

// Must match the builder's options (landing/js/card-render.js).
const TEMPLATES = ['mono', 'ridge', 'paper', 'line'];
const FONTS = ['modern', 'classic', 'elegant', 'mono', 'bold', 'friendly'];
const POS = ['tl', 'c', 'bl'];
const BACKS = ['imprint', 'logo', 'qr', 'blank'];
const FILE_TYPES = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'application/pdf': 'pdf', 'image/svg+xml': 'svg',
};
export const MAX_FILE = 10 * 1024 * 1024; // same limit in the designer (landing/index.html) and backend/storage.rules
const STATES = ['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand',
  'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha',
  'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'];
export { STATES };

class Bad extends Error {}
export { Bad };
const need = (ok, msg) => { if (!ok) throw new Bad(msg); };
const str = (v, max, label, optional) => {
  const s = typeof v === 'string' ? v.trim() : '';
  need(optional || s.length > 0, label + ' is required');
  need(s.length <= max, label + ' is too long');
  return s;
};

// Which uploads a design needs, and which it may have.
function fileSlots(d) {
  if (d.mode === 'custom') return { required: ['front'], allowed: ['front', 'back'] };
  const req = [].concat(d.flogo === 'logo' ? ['logo'] : [], d.back === 'logo' ? ['blogo'] : []);
  return { required: req, allowed: req };
}

function cleanItem(raw, i) {
  need(raw && typeof raw === 'object', 'Item ' + (i + 1) + ' is invalid');
  const qty = raw.qty;
  need(Number.isInteger(qty) && qty >= 1 && qty <= 500, 'Quantity must be 1 to 500');
  const d = raw.design || {};
  need(['custom', 'template'].includes(d.mode), 'Unknown design mode');
  const design = { mode: d.mode };
  if (d.mode === 'template') {
    need(TEMPLATES.includes(d.template), 'Unknown template');
    need(FONTS.includes(d.font), 'Unknown font');
    need(POS.includes(d.pos), 'Unknown text position');
    need(BACKS.includes(d.back), 'Unknown back design');
    need(['logo', 'none'].includes(d.flogo), 'Unknown logo option');
    need(/^#[0-9a-f]{6}$/i.test(d.ink || ''), 'Unknown colour');
    Object.assign(design, {
      template: d.template, font: d.font, pos: d.pos, back: d.back, flogo: d.flogo, ink: d.ink.toLowerCase(),
      name: str(d.name, 28, 'Name'), line2: str(d.line2, 36, 'Second line', true), line3: str(d.line3, 36, 'Third line', true),
      qr: d.back === 'qr' ? str(d.qr, 80, 'QR link') : '',
    });
  }
  const slots = fileSlots(design);
  const files = {};
  const given = raw.files && typeof raw.files === 'object' ? raw.files : {};
  for (const key of Object.keys(given)) need(slots.allowed.includes(key), 'Unexpected file: ' + key);
  for (const key of slots.required) need(given[key], 'Missing file: ' + key);
  for (const key of slots.allowed) {
    const f = given[key];
    if (!f) continue;
    need(FILE_TYPES[f.type], 'Unsupported file type');
    need(!(key === 'front' || key === 'back') || f.type !== 'image/svg+xml', 'Artwork must be PNG, JPG or PDF');
    need(Number.isInteger(f.size) && f.size > 0, 'One of your files is empty. Upload it again.');
    need(f.size <= MAX_FILE, 'Files must be 10 MB or smaller');
    files[key] = {
      name: str(f.name, 200, 'File name'), type: f.type, size: f.size,
      info: typeof f.info === 'string' ? f.info.slice(0, 40) : '',
      hasPreview: f.previewType === 'image/png' || f.previewType === 'image/svg+xml' || f.previewType === 'image/jpeg',
      previewType: f.previewType || null,
    };
  }
  return { id: 'i' + (i + 1), qty, design, files };
}

export function cleanOrder(body) {
  need(body && Array.isArray(body.items) && body.items.length >= 1, 'Your cart is empty');
  need(body.items.length <= 20, 'Up to 20 designs per order');
  const items = body.items.map(cleanItem);
  const c = body.contact || {}, a = body.address || {};
  const phone = String(c.phone || '').replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
  need(/^[6-9]\d{9}$/.test(phone), 'Enter a 10-digit mobile number');
  const email = str(c.email, 120, 'Email');
  need(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Enter a valid email');
  const pincode = String(a.pincode || '').trim();
  need(/^[1-9]\d{5}$/.test(pincode), 'Enter a 6-digit pincode');
  need(STATES.includes(a.state), 'Choose a state');
  return {
    items,
    contact: { name: str(c.name, 80, 'Name'), phone: '+91' + phone, email },
    address: {
      line1: str(a.line1, 120, 'Address'), line2: str(a.line2, 120, 'Area, landmark', true),
      city: str(a.city, 60, 'City'), state: a.state, pincode,
    },
  };
}

export const newOrderId = () => {
  // Short, readable, unguessable: IMP-7KQ2-9XHD
  const abc = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const b = crypto.randomBytes(8);
  let s = '';
  for (let i = 0; i < 8; i++) s += abc[b[i] % abc.length];
  return 'IMP-' + s.slice(0, 4) + '-' + s.slice(4);
};

// Where each upload goes. Originals keep their real format; previews are what the dashboard shows.
export function uploadPlan(orderId, items) {
  const plan = [];
  for (const it of items) {
    for (const [key, f] of Object.entries(it.files)) {
      const ext = FILE_TYPES[f.type];
      f.path = `orders/${orderId}/${it.id}/${key}-original.${ext}`;
      plan.push({ itemId: it.id, key, kind: 'original', path: f.path, contentType: f.type });
      if (f.hasPreview) {
        const pext = FILE_TYPES[f.previewType];
        f.previewPath = `orders/${orderId}/${it.id}/${key}-preview.${pext}`;
        plan.push({ itemId: it.id, key, kind: 'preview', path: f.previewPath, contentType: f.previewType });
      }
      delete f.hasPreview;
    }
  }
  return plan;
}
// The same plan as { 'i1/front-original.png': 'image/png' }: storage.rules only accept these exact files.
export const uploadMap = (plan) => Object.fromEntries(plan.map((u) => [u.path.split('/').slice(2).join('/'), u.contentType]));

async function missingFiles(o) {
  const missing = [];
  for (const it of o.items) for (const [key, f] of Object.entries(it.files)) {
    const [ok] = await bucket().file(f.path).exists();
    if (!ok) missing.push(it.id + ':' + key);
  }
  return missing;
}

// Pending → paid, exactly once (the checkout callback and the webhook may both arrive).
// Returns { status, order, fresh } — fresh is true only for the call that actually marked it paid.
// Money for an order that was already cancelled/expired is recorded as payment.late (and the admin alerted) instead.
export async function markPaid(orderId, payment) {
  const ref = db().collection('orders').doc(orderId);
  const result = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return { status: 'missing' };
    const o = snap.data();
    if (['cancelled', 'expired'].includes(o.status)) {
      if (o.payment?.late) return { status: o.status, already: true, order: o };
      tx.update(ref, {
        'payment.late': { paymentId: payment.paymentId || null, method: payment.method || null, via: payment.via, at: new Date().toISOString() },
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { status: o.status, late: true, order: o };
    }
    if (o.status !== 'pending_payment') return { status: o.status, already: true, order: o };
    tx.update(ref, {
      status: 'paid',
      paidAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      'payment.paymentId': payment.paymentId || null,
      'payment.method': payment.method || null,
      'payment.via': payment.via,
      statusHistory: FieldValue.arrayUnion({ status: 'paid', at: new Date().toISOString() }),
    });
    tx.set(db().collection('stats').doc(today()), {
      purchases: FieldValue.increment(1), revenue: FieldValue.increment(o.amounts.total),
    }, { merge: true });
    return { status: 'paid', fresh: true, order: o };
  });
  return result;
}

// Everything that happens after an order is paid. Safe to run late (after the response has been sent).
export async function afterPaid(orderId, r, payment) {
  const ref = db().collection('orders').doc(orderId);
  if (r.late) { await emailLatePayment(orderId, r.order, payment || {}); return; }
  if (!r.fresh) return;
  const missing = await missingFiles(r.order).catch(() => []);
  if (missing.length) await ref.update({ filesMissing: missing }).catch(() => {});
  await sendConfirmation(orderId, r.order);
}

export async function sendConfirmation(orderId, o) {
  const ref = db().collection('orders').doc(orderId);
  await emailNewOrder(orderId, o).catch((e) => console.error('[notify]', e));
  const sent = await emailCustomer('confirmed', orderId, o).catch((e) => { console.error('[notify]', e); return false; });
  if (sent) await ref.update({ 'emails.confirmed': new Date().toISOString() }).catch(() => {});
}

// Unpaid orders older than a day: closed, their files deleted, any promo use they reserved given back.
export async function expireOrder(orderId) {
  const ref = db().collection('orders').doc(orderId);
  const o = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data().status !== 'pending_payment') return null;
    const o = snap.data();
    tx.update(ref, {
      status: 'expired', updatedAt: FieldValue.serverTimestamp(),
      statusHistory: FieldValue.arrayUnion({ status: 'expired', at: new Date().toISOString() }),
    });
    if (o.amounts?.promo) tx.set(db().collection('promos').doc(o.amounts.promo), { uses: FieldValue.increment(-1) }, { merge: true });
    return o;
  });
  if (o) await bucket().deleteFiles({ prefix: `orders/${orderId}/` }).catch((e) => console.error('[expire] files', orderId, e.message));
  return !!o;
}
