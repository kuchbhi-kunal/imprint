// "Want this for your restaurant?" requests (functions/lead.mjs), on the tappy admin pages. Admins only (firestore.rules).
import { db } from '/js/fb.js';
import { collection, getDocs, query, orderBy, limit, doc, updateDoc } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const when = (t) => (t && t.toDate ? t.toDate().toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');

export async function drawLeads(box) {
  box.innerHTML = '<div class="panel empty" style="padding:24px"><span class="loader" role="status" aria-label="Loading"></span></div>';
  let list;
  try { list = (await getDocs(query(collection(db, 'leads'), orderBy('at', 'desc'), limit(100)))).docs.map((d) => ({ ...d.data(), id: d.id })); }
  catch (e) { console.error(e); box.innerHTML = '<div class="panel empty"><p class="muted">Couldn’t load the requests.</p></div>'; return; }
  const draw = () => {
    box.innerHTML = list.length ? '<div class="group">' + list.map((l) => `<div class="row a-row lead-row">
      <div class="nm"><b>${esc(l.business)} <span class="st-pill${l.status === 'done' ? '' : ' new'}">${l.status === 'done' ? 'Done' : 'New'}</span>
        <span class="st-pill">${l.product === 'member' ? 'Membership' : 'Ordering'}</span></b>
        <small>${esc(l.name)}${l.city ? ' · ' + esc(l.city) : ''} · <a href="tel:${esc(l.phone)}">${esc(l.phone)}</a>${l.email ? ' · <a href="mailto:' + esc(l.email) + '">' + esc(l.email) + '</a>' : ''} · ${when(l.at)}</small>
        ${l.message ? '<small>' + esc(l.message) + '</small>' : ''}</div>
      <div class="a-acts"><button class="ghost sm" type="button" data-lead="${l.id}">${l.status === 'done' ? 'Mark new' : 'Mark done'}</button></div></div>`).join('') + '</div>'
      : '<div class="panel empty" style="padding:24px"><p class="muted" style="margin:0">No requests yet.</p></div>';
  };
  draw();
  box.onclick = async (e) => {
    const b = e.target.closest('[data-lead]'); if (!b) return;
    const l = list.find((x) => x.id === b.dataset.lead), status = l.status === 'done' ? 'new' : 'done';
    b.disabled = true;
    try { await updateDoc(doc(db, 'leads', l.id), { status }); l.status = status; draw(); } catch (err) { console.error(err); b.disabled = false; }
  };
}
