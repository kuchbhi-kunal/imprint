// Bits shared by the order page, account page and dashboard.
import { storage } from './fb.js';
import { ref, getDownloadURL } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-storage.js';

export const STATUS = {
  pending_payment: 'Awaiting payment', paid: 'Order placed', printing: 'Printing', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled', expired: 'Expired (not paid)',
};
export const FLOW = ['paid', 'printing', 'shipped', 'delivered'];
export const FILE_LABEL = { front: 'Front artwork', back: 'Back artwork', logo: 'Front logo', blogo: 'Back logo' };
export const fmtSize = (b) => (b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');

// +919876543210 → +91 98765 43210
export const fmtPhone = (p) => { const m = /^(?:\+?91)?(\d{5})(\d{5})$/.exec(p || ''); return m ? '+91 ' + m[1] + ' ' + m[2] : p || ''; };
export const toDate = (ts) => (!ts ? null : ts.toDate ? ts.toDate() : new Date(ts));
export function fmtDate(ts, withTime) {
  const d = toDate(ts); if (!d) return '';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) +
    (withTime ? ', ' + d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '');
}

const url = (path) => (path ? getDownloadURL(ref(storage, path)).catch(() => null) : Promise.resolve(null));
export async function itemImages(item) {
  const out = {};
  await Promise.all(Object.entries(item.files || {}).map(async ([k, f]) => { out[k] = await url(f.previewPath); }));
  return out;
}
export const originalUrl = (f) => url(f.path);

export async function orderThumb(o) {
  const it = o.items[0];
  return window.ImprintCard.flipCard(it.design, await itemImages(it));
}
