// "Want this for your restaurant?" requests (functions/lead.mjs), on the tappy admin pages. Admins only (firestore.rules).
import { db } from '/js/fb.js';
import { collection, getDocs, query, orderBy, limit, doc, updateDoc } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const when = (t) => (t && t.toDate ? t.toDate().toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');

// A "New requests" button (with a count of new ones) placed before `before`; the list opens in a sheet.
export function mountLeads(before) {
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'ghost lead-btn';
  btn.innerHTML = 'New requests<span class="lead-n" aria-label="new requests"></span>';
  before.before(btn);
  if (!document.getElementById('lead-btn-css')) document.head.insertAdjacentHTML('beforeend', `<style id="lead-btn-css">
    .lead-btn { gap: 8px; flex: none; margin-left: auto; }
    .lead-n { min-width: 22px; height: 22px; padding: 0 7px; border-radius: 11px; background: #fff; color: #000; font-size: 13px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; }
    .lead-n:empty { display: none; }
    .lead-sheet-list .sheet { max-width: 640px; }
    @media (max-width: 640px) { .head-acts:has(.lead-btn) { flex-wrap: wrap; } .head-acts:has(.lead-btn) h1 { flex-basis: 100%; } .lead-btn { margin-left: 0; } .lead-btn, .lead-btn ~ .primary { flex: 1 1 0 !important; padding: 0 14px !important; } }
    .lead-sheet-list .lead-row { align-items: flex-start; }
  </style>`);
  const bg = document.createElement('div');
  bg.className = 'sheet-bg lead-sheet-list'; bg.setAttribute('role', 'dialog'); bg.setAttribute('aria-modal', 'true'); bg.setAttribute('aria-labelledby', 'leads-title');
  bg.innerHTML = '<div class="sheet"><div class="head-acts" style="margin:0 0 16px"><h3 id="leads-title" style="margin:0">Requests from the website</h3><button class="ghost sm" type="button" data-x>Close</button></div><div class="lead-box"></div></div>';
  document.body.appendChild(bg);
  const close = () => bg.classList.remove('open');
  bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-x]')) close(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && bg.classList.contains('open')) close(); });
  const count = (n) => { btn.querySelector('.lead-n').textContent = n ? String(n) : ''; };
  const box = bg.querySelector('.lead-box');
  drawLeads(box, count);
  btn.addEventListener('click', () => { bg.classList.add('open'); });
}

export async function drawLeads(box, onCount = () => {}) {
  box.innerHTML = '<div class="panel empty"><span class="loader" role="status" aria-label="Loading"></span></div>';
  let list;
  try { list = (await getDocs(query(collection(db, 'leads'), orderBy('at', 'desc'), limit(100)))).docs.map((d) => ({ ...d.data(), id: d.id })); }
  catch (e) { console.error(e); box.innerHTML = '<div class="panel empty"><p class="muted">Couldn’t load the requests.</p></div>'; return; }
  const draw = () => {
    onCount(list.filter((l) => l.status !== 'done').length);
    box.innerHTML = list.length ? '<div class="group">' + list.map((l) => `<div class="row a-row lead-row">
      <div class="nm"><b>${esc(l.business)} <span class="st-pill${l.status === 'done' ? '' : ' new'}">${l.status === 'done' ? 'Done' : 'New'}</span>
        <span class="st-pill">${l.product === 'member' ? 'Membership' : 'Ordering'}</span></b>
        <small>${esc(l.name)}${l.city ? ' · ' + esc(l.city) : ''} · <a href="tel:${esc(l.phone)}">${esc(l.phone)}</a>${l.email ? ' · <a href="mailto:' + esc(l.email) + '">' + esc(l.email) + '</a>' : ''} · ${when(l.at)}</small>
        ${l.message ? '<small>' + esc(l.message) + '</small>' : ''}</div>
      <div class="a-acts"><button class="ghost sm" type="button" data-lead="${l.id}">${l.status === 'done' ? 'Mark new' : 'Mark done'}</button></div></div>`).join('') + '</div>'
      : '<div class="panel empty"><p class="muted">No requests yet.</p></div>';
  };
  draw();
  box.onclick = async (e) => {
    const b = e.target.closest('[data-lead]'); if (!b) return;
    const l = list.find((x) => x.id === b.dataset.lead), status = l.status === 'done' ? 'new' : 'done';
    b.disabled = true;
    try { await updateDoc(doc(db, 'leads', l.id), { status }); l.status = status; draw(); } catch (err) { console.error(err); b.disabled = false; }
  };
}
