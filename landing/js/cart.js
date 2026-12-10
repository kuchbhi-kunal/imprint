// The cart lives in this browser (IndexedDB), original design files included, so it survives reloads
// and nothing is uploaded until checkout.
// item: { id, createdAt, qty, design, files: { front|back|logo|blogo: { blob, name, type, size, info } }, previews: { key: Blob } }
const DB = 'imprint', STORE = 'cart';
let dbp;
const open = () => dbp || (dbp = new Promise((ok, no) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
}));
const tx = async (mode, fn) => {
  const d = await open();
  return new Promise((ok, no) => {
    const t = d.transaction(STORE, mode), s = t.objectStore(STORE);
    const out = fn(s);
    t.oncomplete = () => ok(out && 'result' in out ? out.result : undefined);
    t.onerror = () => no(t.error);
    t.onabort = () => no(t.error || new Error('Your browser ran out of space for the cart.'));
  });
};
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('imprint-cart') : null;
const changed = () => { window.dispatchEvent(new Event('cart-change')); channel && channel.postMessage(1); };
if (channel) channel.onmessage = () => window.dispatchEvent(new Event('cart-change'));

export const onChange = (cb) => window.addEventListener('cart-change', cb);
export async function list() {
  const all = (await tx('readonly', (s) => s.getAll())) || [];
  return all.sort((a, b) => a.createdAt - b.createdAt);
}
export async function add(item) {
  item.id = item.id || 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  item.createdAt = item.createdAt || Date.now();
  await tx('readwrite', (s) => s.put(item)); changed(); return item;
}
export async function setQty(id, qty) {
  const d = await open();
  await new Promise((ok, no) => {
    const t = d.transaction(STORE, 'readwrite'), s = t.objectStore(STORE), g = s.get(id);
    g.onsuccess = () => { if (g.result) { g.result.qty = Math.max(1, Math.min(500, qty)); s.put(g.result); } };
    t.oncomplete = ok; t.onerror = () => no(t.error);
  });
  changed();
}
export async function remove(id) { await tx('readwrite', (s) => s.delete(id)); changed(); }
// Removes just these designs (after they've been paid for), leaving anything added meanwhile.
export async function removeMany(ids) { await tx('readwrite', (s) => { ids.forEach((id) => s.delete(id)); }); changed(); }
export async function clear() { await tx('readwrite', (s) => s.clear()); changed(); }
export async function count() { return (await list()).reduce((n, i) => n + i.qty, 0); }
