// imprint pages editor: claim an address, then build the page from blocks with a live preview.
// Saves straight to Firestore (pages/{slug}); the rules only let the owner change blocks, theme and live/draft.
import { auth, db, storage, onUser, isMember, api } from '/js/fb.js';
import { FIREBASE, LOCAL } from '/js/config.js';
import {
  BLOCK_TYPES, SOCIALS, BG_PRESETS, MAX_BLOCKS, newBlock, newId, cleanTheme, pageBody, pageCss, slugProblem,
  safeUrl, videoEmbed, musicEmbed, icon, esc, LINK_ICONS,
} from '/js/page-render.js';
import { doc, getDoc, updateDoc, serverTimestamp, collection, query, where, getDocs } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-storage.js';

const $ = (id) => document.getElementById(id);
const SITE = 'ip.3ambuilds.com/';
let user = null, page = null, imageOk = () => false, open = null, snap = null; // snap: the open block as it was when opened (for Cancel)

const views = ['loading', 'claim', 'editor'];
const showView = (v) => views.forEach((x) => { $(x).hidden = x !== v; });

const svg = (d, w = 2) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
const I = {
  up: svg('<path d="M6 15l6-6 6 6"/>'), down: svg('<path d="M6 9l6 6 6-6"/>'),
  del: svg('<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>', 1.8), x: svg('<path d="M6 6l12 12M18 6L6 18"/>', 2.4),
  edit: svg('<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>', 1.8),
  img: svg('<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>', 1.7),
};

/* ---------- saving ---------- */
let saveT = 0, saving = Promise.resolve();
const savedLabel = (t) => { $('saved').textContent = t; };
function changed(redrawList) {
  if (redrawList) drawBlocks();
  preview();
  savedLabel('Saving…');
  clearTimeout(saveT);
  saveT = setTimeout(save, 700);
}
function save() {
  const data = { blocks: page.blocks, theme: page.theme, updatedAt: serverTimestamp() };
  saving = saving.then(() => updateDoc(doc(db, 'pages', page.slug), data))
    .then(() => savedLabel('Saved'))
    .catch((e) => { console.error(e); savedLabel('Couldn’t save. Retrying…'); clearTimeout(saveT); saveT = setTimeout(save, 3000); });
}
window.addEventListener('beforeunload', (e) => { if ($('saved').textContent === 'Saving…') { e.preventDefault(); e.returnValue = ''; } });

/* ---------- preview ---------- */
let pvT = 0;
function preview(now) {
  clearTimeout(pvT);
  pvT = setTimeout(() => {
    const f = $('preview'), d = f.contentDocument;
    const opts = { preview: true, imageOk };
    if (d && d.getElementById('pv-style')) { d.getElementById('pv-style').textContent = pageCss(page.theme, imageOk); d.body.innerHTML = pageBody(page, opts); return; }
    f.srcdoc = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank">'
      + '<style id="pv-style">' + pageCss(page.theme, imageOk) + '</style></head><body>' + pageBody(page, opts) + '</body></html>';
  }, now ? 0 : 250);
}
$('preview').addEventListener('load', () => {
  // Inside the preview, links open in a new tab; the "Save contact" button does nothing.
  $('preview').contentDocument.addEventListener('click', (e) => { const a = e.target.closest('a'); if (a && a.getAttribute('href') === '#') e.preventDefault(); });
});
// Phones: "Preview page" opens the preview full screen; the back button closes it.
const showPv = (o) => { $('pv').classList.toggle('open', o); document.documentElement.style.overflow = o ? 'hidden' : ''; };
$('pv-eye').addEventListener('click', () => showPv(true));
$('pv-toggle').addEventListener('click', () => showPv(false));
$('pv').addEventListener('click', (e) => { if (e.target === $('pv')) showPv(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('pv').classList.contains('open')) showPv(false); });

/* ---------- images: shrunk in the browser, then uploaded to pages/{uid}/ ---------- */
async function shrink(file, max) {
  if (file.type === 'image/gif') return file; // keep animations
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error('That file isn’t an image we can read.');
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/webp', 0.85));
  return blob && blob.type === 'image/webp' ? blob : await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.86));
}
async function upload(file, max) {
  if (!/^image\//.test(file.type)) throw new Error('Choose an image file.');
  const blob = await shrink(file, max);
  if (blob.size > 5 * 1024 * 1024) throw new Error('That image is too large (5 MB max).');
  const ext = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif' }[blob.type] || 'jpg';
  const r = ref(storage, 'pages/' + user.uid + '/' + Date.now().toString(36) + newId() + '.' + ext);
  await uploadBytes(r, blob, { contentType: blob.type, cacheControl: 'public, max-age=31536000, immutable' });
  return getDownloadURL(r);
}
const forget = (url) => { if (imageOk(url)) deleteObject(ref(storage, url)).catch(() => {}); };
function pickFile(multiple) {
  return new Promise((ok) => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.multiple = !!multiple;
    i.onchange = () => ok([...i.files]); i.click();
  });
}

/* ---------- blocks ---------- */
const FIELDS = {
  profile: [['photo', 'image', 'Photo'], ['name', 'text', 'Name'], ['title', 'text', 'Title or tagline', 'Founder · Mumbai'], ['bio', 'area', 'Bio'], ['shape', 'seg', 'Photo shape', [['circle', 'Round'], ['square', 'Square']]]],
  link: [['url', 'url', 'Address', 'example.com'], ['label', 'text', 'Title', 'My portfolio'], ['sub', 'text', 'Note (optional)', 'One line under the title'], ['icon', 'select', 'Icon', LINK_ICONS], ['pic', 'image', 'Picture (optional)'], ['style', 'seg', 'Shown as', [['row', 'Row'], ['card', 'Featured card']]]],
  contact: [['phone', 'tel', 'Phone (for Call)', '98765 43210'], ['whatsapp', 'tel', 'WhatsApp number', '98765 43210'], ['email', 'email', 'Email', 'you@example.com'], ['sms', 'tel', 'Phone (for text message)', '98765 43210']],
  vcard: [['label', 'text', 'Button text', 'Save contact'], ['name', 'text', 'Full name'], ['org', 'text', 'Company'], ['title', 'text', 'Job title'], ['phone', 'tel', 'Phone'], ['email', 'email', 'Email'], ['url', 'url', 'Website'], ['address', 'text', 'Address']],
  heading: [['text', 'text', 'Heading']],
  text: [['text', 'area', 'Text']],
  image: [['src', 'image', 'Image'], ['alt', 'text', 'Describe the image (for screen readers)'], ['link', 'url', 'Link when tapped (optional)', 'example.com']],
  imglink: [['src', 'image', 'Image'], ['url', 'url', 'Link', 'example.com'], ['label', 'text', 'Title (optional)', 'My latest project']],
  video: [['url', 'url', 'YouTube or Vimeo link', 'youtube.com/watch?v=…']],
  music: [['url', 'url', 'Spotify link', 'open.spotify.com/track/…']],
  map: [['address', 'text', 'Address', 'Gateway of India, Mumbai'], ['label', 'text', 'Button text', 'Get directions'], ['embed', 'toggle', 'Show a map']],
  divider: [['size', 'seg', 'Thickness', [['thin', 'Thin'], ['medium', 'Medium'], ['thick', 'Thick']]], ['color', 'color', 'Colour']],
  spacer: [['size', 'seg', 'Size', [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']]]],
};

function summary(b) {
  switch (b.type) {
    case 'profile': return [b.name, b.title].filter(Boolean).join(' · ') || 'Add your name';
    case 'link': return b.label || b.url || 'Add a link';
    case 'menu': { const n = (b.items || []).filter((x) => x.name).length; return (b.title ? b.title + ' · ' : '') + n + ' item' + (n === 1 ? '' : 's'); }
    case 'socials': return (b.items || []).filter((x) => x.value).map((x) => SOCIALS[x.net]?.name).join(', ') || 'Add your profiles';
    case 'contact': return ['phone', 'whatsapp', 'email', 'sms'].filter((k) => b[k]).map((k) => ({ phone: 'Call', whatsapp: 'WhatsApp', email: 'Email', sms: 'Message' })[k]).join(', ') || 'Add a number or email';
    case 'vcard': return b.name || 'Add your details';
    case 'heading': case 'text': return b.text || 'Empty';
    case 'image': return b.src ? (b.alt || 'Image') : 'Choose an image';
    case 'imglink': return b.label || b.url || (b.src ? 'Add a link' : 'Add an image and a link');
    case 'gallery': return (b.images || []).length + ' photo' + ((b.images || []).length === 1 ? '' : 's');
    case 'video': return videoEmbed(b.url) ? b.url : b.url ? 'Not a YouTube or Vimeo link' : 'Add a link';
    case 'music': return musicEmbed(b.url) ? b.url : b.url ? 'Not a Spotify link' : 'Add a link';
    case 'map': return b.address || 'Add an address';
    case 'divider': return ({ thin: 'Thin', medium: 'Medium', thick: 'Thick' }[b.size] || 'Thin') + (b.color ? ' · ' + b.color : '');
    case 'spacer': return { s: 'Small', m: 'Medium', l: 'Large' }[b.size] || '';
    default: return '';
  }
}

function hint(b, key) {
  if ((b.type === 'link' || b.type === 'imglink') && key === 'url' && b.url && !safeUrl(b.url)) return 'That doesn’t look like a web address.';
  if (b.type === 'video' && b.url && !videoEmbed(b.url)) return 'Paste a YouTube or Vimeo video link.';
  if (b.type === 'music' && b.url && !musicEmbed(b.url)) return 'Paste a Spotify link to a song, album, playlist or podcast.';
  return '';
}

function field(b, [key, kind, label, extra], refresh) {
  const wrap = document.createElement('div'); wrap.className = 'f';
  if (kind !== 'toggle') wrap.innerHTML = '<label>' + esc(label) + '</label>';
  if (kind === 'image') {
    const round = b.type === 'profile' && b.shape !== 'square';
    const row = document.createElement('div'); row.className = 'imgpick';
    row.innerHTML = '<div class="th' + (round ? ' round' : '') + '"' + (b[key] ? ' style="background-image:url(' + esc(JSON.stringify(b[key]).slice(1, -1)) + ')"' : '') + '>' + (b[key] ? '' : I.img) + '</div>'
      + '<button class="ghost sm" type="button">' + (b[key] ? 'Change' : 'Upload') + '</button>' + (b[key] ? '<button class="ghost sm" type="button" data-rm>Remove</button>' : '') + '<span class="err note" hidden></span>';
    const err = row.querySelector('.err');
    row.querySelector('button').onclick = async () => {
      const [f] = await pickFile(); if (!f) return;
      const btn = row.querySelector('button'); btn.disabled = true; btn.textContent = 'Uploading…'; err.hidden = true;
      try { const old = b[key]; b[key] = await upload(f, b.type === 'profile' ? 640 : key === 'bgImg' ? 1800 : 1400); forget(old); changed(); refresh(); }
      catch (e) { err.textContent = e.message || 'Upload failed. Please try again.'; err.hidden = false; btn.disabled = false; btn.textContent = 'Upload'; }
    };
    const rm = row.querySelector('[data-rm]'); if (rm) rm.onclick = () => { forget(b[key]); b[key] = ''; changed(); refresh(); };
    wrap.appendChild(row);
  } else if (kind === 'area') {
    const t = document.createElement('textarea'); t.className = 'input'; t.value = b[key] || ''; t.maxLength = b.type === 'text' ? 2000 : 600;
    t.oninput = () => { b[key] = t.value; changed(); sum(); }; wrap.appendChild(t);
  } else if (kind === 'seg') {
    const s = document.createElement('div'); s.className = 'seg';
    extra.forEach(([v, l]) => { const x = document.createElement('button'); x.type = 'button'; x.textContent = l; x.setAttribute('aria-pressed', String((b[key] || extra[0][0]) === v)); x.onclick = () => { b[key] = v; s.querySelectorAll('button').forEach((y) => y.setAttribute('aria-pressed', String(y === x))); changed(); const th = wrap.parentNode && wrap.parentNode.querySelector('.imgpick .th'); if (key === 'shape' && th) th.classList.toggle('round', v !== 'square'); }; s.appendChild(x); });
    const w = document.createElement('div'); w.appendChild(s); wrap.appendChild(w); requestAnimationFrame(() => window.imprintSeg && window.imprintSeg(s));
  } else if (kind === 'select') {
    const sel = document.createElement('select'); sel.className = 'input';
    extra.forEach(([v, l]) => { const o = document.createElement('option'); o.value = v; o.textContent = l; sel.appendChild(o); });
    sel.value = b[key] || (b.type === 'link' ? 'none' : extra[0][0]);
    sel.onchange = () => { b[key] = sel.value; changed(); sum(); };
    wrap.appendChild(sel);
  } else if (kind === 'color') {
    // Automatic (matches the page) or any colour: picker + colour code, same as the Design tab
    const w = document.createElement('div'); w.className = 'sw';
    const auto = document.createElement('button'); auto.type = 'button'; auto.className = 'auto'; auto.title = 'Automatic'; auto.setAttribute('aria-label', 'Automatic');
    const pick = document.createElement('label'); pick.className = 'pick'; pick.title = 'Pick any colour';
    const inp = document.createElement('input'); inp.type = 'color'; inp.setAttribute('aria-label', 'Pick any colour');
    const hexIn = document.createElement('input'); hexIn.type = 'text'; hexIn.className = 'input hex'; hexIn.placeholder = 'Auto'; hexIn.maxLength = 7; hexIn.spellcheck = false; hexIn.setAttribute('aria-label', 'Colour code');
    const show = () => { const v = b[key] || ''; auto.setAttribute('aria-pressed', String(!v)); pick.setAttribute('aria-pressed', String(!!v)); if (v) pick.style.setProperty('--c', v); else pick.style.removeProperty('--c'); inp.value = v || '#888888'; if (document.activeElement !== hexIn) hexIn.value = v; };
    const put = (v) => { b[key] = v; show(); changed(); sum(); };
    auto.onclick = () => put('');
    inp.oninput = () => put(inp.value.toLowerCase());
    hexIn.oninput = () => { let v = hexIn.value.trim(); if (!v) return put(''); if (v[0] !== '#') v = '#' + v; if (/^#[0-9a-f]{6}$/i.test(v)) put(v.toLowerCase()); };
    pick.appendChild(inp); w.append(auto, pick, hexIn); wrap.appendChild(w); show();
  } else if (kind === 'toggle') {
    wrap.style.flexDirection = 'row'; wrap.style.alignItems = 'center'; wrap.style.justifyContent = 'space-between';
    wrap.innerHTML = '<span style="font-size:15px;line-height:1.2">' + esc(label) + '</span><button class="switch" type="button" role="switch" aria-checked="' + (b[key] !== false) + '"></button>';
    const sw = wrap.querySelector('button'); sw.onclick = () => { b[key] = b[key] === false; sw.setAttribute('aria-checked', String(b[key] !== false)); changed(); };
  } else {
    const i = document.createElement('input'); i.className = 'input'; i.value = b[key] || '';
    i.type = kind === 'email' ? 'email' : kind === 'tel' ? 'tel' : kind === 'url' ? 'url' : 'text';
    if (kind === 'url') { i.inputMode = 'url'; i.autocapitalize = 'none'; i.spellcheck = false; }
    i.maxLength = kind === 'url' ? 600 : 200; if (extra) i.placeholder = extra;
    const h = document.createElement('p'); h.className = 'f-err'; h.style.color = 'var(--warn)'; h.hidden = true;
    const check = () => { const m = hint(b, key); h.textContent = m; h.hidden = !m; };
    i.oninput = () => { b[key] = i.value; changed(); sum(); check(); };
    wrap.appendChild(i); wrap.appendChild(h); check();
  }
  let sum = () => {};
  wrap.setSum = (fn) => { sum = fn; };
  return wrap;
}

function socialsEditor(b, body, sum) {
  const list = document.createElement('div'); list.style.display = 'flex'; list.style.flexDirection = 'column'; list.style.gap = '8px';
  const draw = () => {
    list.innerHTML = '';
    (b.items || []).forEach((it, i) => {
      const row = document.createElement('div'); row.className = 'soc-row';
      const sel = document.createElement('select'); sel.className = 'input';
      Object.entries(SOCIALS).forEach(([k, v]) => { const o = document.createElement('option'); o.value = k; o.textContent = v.name; o.selected = k === it.net; sel.appendChild(o); });
      const inp = document.createElement('input'); inp.className = 'input'; inp.value = it.value || ''; inp.autocapitalize = 'none'; inp.spellcheck = false; inp.maxLength = 300;
      const ph = () => { inp.placeholder = { email: 'you@example.com', whatsapp: '98765 43210', website: 'example.com', spotify: 'open.spotify.com/artist/…' }[it.net] || '@handle or link'; };
      ph();
      sel.onchange = () => { it.net = sel.value; ph(); changed(); sum(); };
      inp.oninput = () => { it.value = inp.value; changed(); sum(); };
      const rm = document.createElement('button'); rm.type = 'button'; rm.className = 'ib'; rm.setAttribute('aria-label', 'Remove'); rm.innerHTML = I.x;
      rm.onclick = () => { b.items.splice(i, 1); changed(); sum(); draw(); };
      row.append(sel, inp, rm); list.appendChild(row);
    });
    if ((b.items || []).length < 16) {
      const add = document.createElement('button'); add.type = 'button'; add.className = 'ghost sm'; add.textContent = 'Add another'; add.style.justifySelf = 'start'; add.style.alignSelf = 'flex-start';
      add.onclick = () => { const used = new Set(b.items.map((x) => x.net)); b.items.push({ net: Object.keys(SOCIALS).find((k) => !used.has(k)) || 'website', value: '' }); changed(); sum(); draw(); };
      list.appendChild(add);
    }
  };
  draw(); body.appendChild(list);
}

function menuEditor(b, body, sum) {
  const box = document.createElement('div'); box.className = 'stack'; box.style.gap = '14px';
  const t = document.createElement('div'); t.className = 'f'; t.innerHTML = '<label>Section title (optional)</label>';
  const ti = document.createElement('input'); ti.className = 'input'; ti.maxLength = 80; ti.placeholder = 'Coffee'; ti.value = b.title || '';
  ti.oninput = () => { b.title = ti.value; changed(); sum(); }; t.appendChild(ti); box.appendChild(t);
  const list = document.createElement('div'); list.className = 'stack'; box.appendChild(list);
  const draw = () => {
    list.innerHTML = '';
    (b.items = b.items || []).forEach((it, i) => {
      const row = document.createElement('div'); row.className = 'mrow';
      row.innerHTML = '<input class="input" maxlength="80" placeholder="Item" aria-label="Item name"><input class="input" maxlength="20" placeholder="₹0" aria-label="Price"><button class="ib" type="button" aria-label="Remove item">' + I.x + '</button><input class="input note-in" maxlength="200" placeholder="Description (optional)" aria-label="Description">';
      const [n, p, x, d] = [...row.children];
      n.value = it.name || ''; p.value = it.price || ''; d.value = it.note || '';
      n.oninput = () => { it.name = n.value; changed(); sum(); }; p.oninput = () => { it.price = p.value; changed(); }; d.oninput = () => { it.note = d.value; changed(); };
      x.onclick = () => { b.items.splice(i, 1); changed(); sum(); draw(); };
      list.appendChild(row);
    });
    if (b.items.length < 60) {
      const add = document.createElement('button'); add.type = 'button'; add.className = 'ghost sm'; add.textContent = 'Add item'; add.style.alignSelf = 'flex-start';
      add.onclick = () => { b.items.push({ name: '', price: '', note: '' }); changed(); draw(); list.querySelector('.mrow:last-of-type input')?.focus(); };
      list.appendChild(add);
    }
  };
  draw(); body.appendChild(box);
}

function galleryEditor(b, body, sum) {
  const box = document.createElement('div'); box.style.display = 'flex'; box.style.flexDirection = 'column'; box.style.gap = '10px';
  const draw = () => {
    box.innerHTML = '<div class="gal"></div><div><button class="ghost sm" type="button">Add photos</button> <span class="err note" hidden></span></div>';
    const g = box.querySelector('.gal');
    (b.images || []).forEach((x, i) => {
      const d = document.createElement('div'); d.style.backgroundImage = 'url(' + JSON.stringify(x.src) + ')';
      d.innerHTML = '<button type="button" aria-label="Remove">' + I.x + '</button>';
      d.querySelector('button').onclick = () => { forget(x.src); b.images.splice(i, 1); changed(); sum(); draw(); };
      g.appendChild(d);
    });
    const add = box.querySelector('.ghost'), err = box.querySelector('.err');
    add.hidden = (b.images || []).length >= 12;
    add.onclick = async () => {
      const files = (await pickFile(true)).slice(0, 12 - b.images.length); if (!files.length) return;
      add.disabled = true; err.hidden = true;
      for (const [n, f] of files.entries()) {
        add.textContent = 'Uploading ' + (n + 1) + ' of ' + files.length + '…';
        try { b.images.push({ src: await upload(f, 1200), alt: '' }); changed(); sum(); }
        catch (e) { err.textContent = e.message || 'Upload failed.'; err.hidden = false; }
      }
      draw();
    };
  };
  b.images = b.images || [];
  draw(); body.appendChild(box);
}

function drawBlocks() {
  const list = $('blocks'); list.innerHTML = '';
  page.blocks.forEach((b, i) => {
    const t = BLOCK_TYPES[b.type]; if (!t) return;
    const el = document.createElement('div'); el.className = 'blk';
    el.innerHTML = '<div class="blk-h"><div class="t"><b>' + esc(t.name) + '</b><small></small></div>'
      + '<button class="icon-btn" type="button" data-a="edit" aria-label="Edit ' + esc(t.name) + '" aria-expanded="' + (open === b.id) + '">' + I.edit + '</button>'
      + '<button class="icon-btn del" type="button" data-a="del" aria-label="Delete ' + esc(t.name) + '">' + I.del + '</button></div>'
      + '<div class="blk-b"' + (open === b.id ? '' : ' hidden') + '></div>';
    const small = el.querySelector('small'), body = el.querySelector('.blk-b');
    const sum = () => { small.textContent = summary(b); };
    sum();
    const fill = () => {
      body.innerHTML = '';
      if (b.type === 'socials') socialsEditor(b, body, sum);
      else if (b.type === 'gallery') galleryEditor(b, body, sum);
      else if (b.type === 'menu') menuEditor(b, body, sum);
      else (FIELDS[b.type] || []).forEach((f) => { const w = field(b, f, () => { fill(); sum(); }); w.setSum(sum); body.appendChild(w); });
      const foot = document.createElement('div'); foot.className = 'blk-f';
      foot.innerHTML = '<button class="ghost sm" type="button" data-a="up"' + (i === 0 ? ' disabled' : '') + '>' + I.up + 'Move up</button>'
        + '<button class="ghost sm" type="button" data-a="down"' + (i === page.blocks.length - 1 ? ' disabled' : '') + '>' + I.down + 'Move down</button>'
        + '<div class="save-acts"><button class="ghost sm" type="button" data-a="cancel">Cancel</button><button class="ghost sm go" type="button" data-a="save">Save</button></div>';
      foot.addEventListener('click', act);
      body.appendChild(foot);
    };
    const head = el.querySelector('.blk-h');
    // Changes show and save as you type; Cancel puts the block back the way it was when it was opened.
    const toggle = () => { open = open === b.id ? null : b.id; snap = open ? JSON.stringify(b) : null; drawBlocks(); };
    async function act(e) {
      const a = e.target.closest('[data-a]'); if (!a || a.disabled) return;
      if (a.dataset.a === 'edit' || a.dataset.a === 'save') toggle();
      else if (a.dataset.a === 'cancel') {
        const was = snap && JSON.parse(snap); open = null; snap = null;
        if (!was || JSON.stringify(b) === JSON.stringify(was)) { drawBlocks(); return; }
        const kept = new Set(was.__new ? [] : [was.photo, was.src, was.pic, ...(was.images || []).map((x) => x.src)]);
        [b.photo, b.src, b.pic, ...(b.images || []).map((x) => x.src)].forEach((u) => u && !kept.has(u) && forget(u)); // pictures added since opening
        const at = page.blocks.indexOf(b);
        if (at >= 0) { if (was.__new) page.blocks.splice(at, 1); else page.blocks[at] = was; } // cancelling a just-added block removes it
        changed(true);
      }
      else if (a.dataset.a === 'up' && i > 0) { [page.blocks[i - 1], page.blocks[i]] = [page.blocks[i], page.blocks[i - 1]]; changed(true); }
      else if (a.dataset.a === 'down' && i < page.blocks.length - 1) { [page.blocks[i + 1], page.blocks[i]] = [page.blocks[i], page.blocks[i + 1]]; changed(true); }
      else if (a.dataset.a === 'del') {
        if (!(await ask('Delete this ' + t.name.toLowerCase() + ' block?', '', 'Delete', true))) return;
        const at = page.blocks.indexOf(b); if (at < 0) return;
        [b.photo, b.src, b.pic, ...(b.images || []).map((x) => x.src)].forEach((u) => u && forget(u));
        page.blocks.splice(at, 1); changed(true);
      }
    }
    if (open === b.id) fill();
    head.addEventListener('click', (e) => { if (e.target.closest('[data-a]')) act(e); else toggle(); }); // the name opens it too
    list.appendChild(el);
  });
  $('add').hidden = page.blocks.length >= MAX_BLOCKS;
}

// most-used first
const ADD_ORDER = ['link', 'imglink', 'menu', 'socials', 'contact', 'vcard', 'text', 'heading', 'image', 'gallery', 'video', 'music', 'map', 'profile', 'divider', 'spacer'];
const closeMenu = () => { $('menu-bg').classList.remove('open'); removeEventListener('keydown', menuKey); };
const menuKey = (e) => { if (e.key === 'Escape') closeMenu(); };
$('add').addEventListener('click', () => {
  const m = $('menu'); m.innerHTML = '';
  const kinds = [...ADD_ORDER, ...Object.keys(BLOCK_TYPES).filter((k) => !ADD_ORDER.includes(k))].filter((k) => BLOCK_TYPES[k]).map((k) => [k, BLOCK_TYPES[k].name]);
  kinds.splice(1, 0, ['link', 'Featured card', { style: 'card' }]); // the big picture link from the templates
  kinds.forEach(([k, name, extra]) => {
    const x = document.createElement('button'); x.type = 'button'; x.textContent = name;
    x.onclick = () => { const b = Object.assign(newBlock(k), extra); page.blocks.push(b); open = b.id; snap = '{"__new":true}'; closeMenu(); changed(true);
      requestAnimationFrame(() => $('blocks').lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'center' })); };
    m.appendChild(x);
  });
  $('menu-bg').classList.add('open'); addEventListener('keydown', menuKey);
});
$('menu-x').onclick = closeMenu;
$('menu-bg').onclick = (e) => { if (e.target === $('menu-bg')) closeMenu(); };

/* ---------- templates ---------- */
const soc = (...n) => ({ items: n.map((net) => ({ net, value: '' })) });
const TEMPLATES = [
  { id: 'personal', name: 'Personal', note: 'Links, socials and contact',
    theme: { bg: '#000000', accent: '', btn: 'fill', radius: 'pill', font: 'sans', align: 'center' },
    blocks: [['profile', { title: 'What you do · Your city', bio: 'A line or two about you and what you’re working on.' }], ['contact', {}], ['socials', soc('instagram', 'linkedin', 'x')],
      ['link', { label: 'My website', icon: 'website' }], ['link', { label: 'My latest work', sub: 'New this month', style: 'card' }], ['vcard', { label: 'Save my contact' }]] },
  { id: 'business', name: 'Business', note: 'Menu, hours and location',
    theme: { bg: '#f3eee6', accent: '#5a3a22', btn: 'fill', radius: 'round', font: 'serif', align: 'center' },
    blocks: [['profile', { title: 'Café · Bandra, Mumbai', shape: 'square' }], ['text', { text: 'Open every day, 8am to 10pm.' }],
      ['link', { label: 'See the menu', icon: 'file' }], ['link', { label: 'Order online', icon: 'bag' }], ['divider', {}], ['heading', { text: 'Find us' }],
      ['map', { label: 'Get directions', embed: true }], ['contact', {}], ['socials', soc('instagram')]] },
  { id: 'menu', name: 'Menu', note: 'A café or restaurant menu',
    theme: { bg: '#23402f', accent: '#f3eee6', btn: 'fill', radius: 'round', font: 'serif', align: 'center' },
    blocks: [['profile', { title: 'Café & kitchen · Open 8am to 10pm', shape: 'square' }],
      ['menu', { title: 'Coffee', items: [{ name: 'Espresso', price: '₹140', note: '' }, { name: 'Cappuccino', price: '₹180', note: '' }, { name: 'Cold brew', price: '₹220', note: 'Steeped for 18 hours' }] }],
      ['menu', { title: 'Food', items: [{ name: 'Butter croissant', price: '₹160', note: '' }, { name: 'Avocado toast', price: '₹320', note: 'Sourdough, chilli flakes, lime' }, { name: 'Banana bread', price: '₹180', note: '' }] }],
      ['link', { label: 'Order online', icon: 'bag' }], ['divider', {}], ['map', { label: 'Get directions', embed: true }], ['contact', {}], ['socials', soc('instagram')]] },
  { id: 'portfolio', name: 'Portfolio', note: 'Work, video and links',
    theme: { bg: '#ffffff', accent: '#111111', btn: 'outline', radius: 'square', font: 'mono', align: 'left' },
    blocks: [['profile', { title: 'Photographer · Mumbai', bio: 'Portraits, products and small weddings.' }], ['heading', { text: 'Selected work' }], ['gallery', {}], ['video', {}],
      ['heading', { text: 'Work with me' }], ['link', { label: 'Full portfolio', icon: 'link' }], ['link', { label: 'Book a shoot', icon: 'calendar', sub: 'Weekends open' }], ['socials', soc('instagram', 'behance', 'youtube')]] },
];
const myName = () => (page.blocks.find((b) => b.type === 'profile' && b.name) || {}).name || (user && user.displayName) || 'Your name';
const tplBlocks = (t) => t.blocks.map(([type, f]) => {
  const b = { ...newBlock(type), ...JSON.parse(JSON.stringify(f)) };
  if (type === 'profile') b.name = myName();
  if (type === 'vcard') b.name = myName();
  return b;
});
let tplFresh = false;
function openTemplates(fresh) {
  tplFresh = !!fresh;
  $('tpl-title').textContent = fresh ? 'Start with a template' : 'Templates';
  $('tpl-sub').textContent = fresh ? 'Pick a look to start from. You can change everything after.' : 'Using a template replaces the blocks and design on your page.';
  $('tpl-blank').textContent = fresh ? 'Start blank' : 'Cancel';
  const list = $('tpl-list'); list.innerHTML = '';
  TEMPLATES.forEach((t) => {
    const c = document.createElement('button'); c.type = 'button'; c.className = 'tpl-card';
    c.innerHTML = '<div class="tpl-ph"><iframe tabindex="-1" aria-hidden="true"></iframe></div><b>' + esc(t.name) + '</b><small>' + esc(t.note) + '</small>';
    const demo = { slug: page.slug, theme: t.theme, blocks: tplBlocks(t) };
    c.querySelector('iframe').srcdoc = '<!doctype html><html><head><meta charset="utf-8"><style>' + pageCss(t.theme) + '</style></head><body>' + pageBody(demo, { preview: true, imageOk }) + '</body></html>';
    c.onclick = async () => {
      if (!tplFresh && !(await ask('Use the ' + t.name + ' template?', 'This replaces the blocks and design on your page.', 'Use template'))) return;
      if (page.theme && page.theme.bgImg) forget(page.theme.bgImg);
      page.blocks = tplBlocks(t); page.theme = cleanTheme(t.theme); open = null;
      closeTemplates(); changed(true);
      if (!$('tab-design').hidden) drawDesign();
    };
    list.appendChild(c);
  });
  $('tpl-bg').classList.add('open'); addEventListener('keydown', tplKey);
}
const closeTemplates = () => { $('tpl-bg').classList.remove('open'); removeEventListener('keydown', tplKey); };
const tplKey = (e) => { if (e.key === 'Escape' && !$('ask').classList.contains('open')) closeTemplates(); };
$('tpl-x').onclick = closeTemplates;
$('tpl-blank').onclick = closeTemplates;
$('tpl-bg').onclick = (e) => { if (e.target === $('tpl-bg')) closeTemplates(); };

/* ---------- design ---------- */
function drawDesign() {
  const t = page.theme = cleanTheme(page.theme);
  const box = $('tab-design'); box.innerHTML = '';
  const section = (title) => { const s = document.createElement('div'); s.innerHTML = '<span class="field-label">' + esc(title) + '</span>'; box.appendChild(s); return s; };
  const swatches = (s, list, cur, set, auto) => {
    const w = document.createElement('div'); w.className = 'sw';
    if (auto) { const a = document.createElement('button'); a.type = 'button'; a.className = 'auto'; a.title = 'Automatic'; a.setAttribute('aria-label', 'Automatic'); a.setAttribute('aria-pressed', String(!cur)); a.onclick = () => set(''); w.appendChild(a); }
    list.forEach((c) => { const x = document.createElement('button'); x.type = 'button'; x.style.background = c; x.dataset.c = c; x.setAttribute('aria-label', c); x.setAttribute('aria-pressed', String(cur === c)); x.onclick = () => set(c); w.appendChild(x); });
    // custom colour: a rainbow button that opens the system colour picker, plus a hex field
    const isCustom = !!cur && !list.includes(cur);
    const pick = document.createElement('label'); pick.className = 'pick'; pick.title = 'Pick any colour';
    pick.setAttribute('aria-pressed', String(isCustom)); if (isCustom) pick.style.setProperty('--c', cur);
    const custom = document.createElement('input'); custom.type = 'color'; custom.value = cur || '#888888'; custom.setAttribute('aria-label', 'Pick any colour');
    const hexIn = document.createElement('input'); hexIn.type = 'text'; hexIn.className = 'input hex'; hexIn.value = cur || ''; hexIn.placeholder = 'Auto'; hexIn.maxLength = 7; hexIn.spellcheck = false; hexIn.setAttribute('aria-label', 'Colour code');
    const live = (v) => { const preset = list.includes(v); pick.setAttribute('aria-pressed', String(!preset)); pick.style.setProperty('--c', preset ? '' : v); w.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.c === v))); set(v, true); };
    custom.oninput = () => { hexIn.value = custom.value; live(custom.value); };
    custom.onchange = () => drawDesign();
    hexIn.oninput = () => { let v = hexIn.value.trim(); if (v && v[0] !== '#') v = '#' + v; if (/^#[0-9a-f]{6}$/i.test(v)) { v = v.toLowerCase(); custom.value = v; live(v); } };
    pick.appendChild(custom); w.append(pick, hexIn);
    s.appendChild(w);
  };
  const seg = (s, opts, cur, set) => {
    const g = document.createElement('div'); g.className = 'seg';
    opts.forEach(([v, l]) => { const x = document.createElement('button'); x.type = 'button'; x.textContent = l; x.setAttribute('aria-pressed', String(cur === v)); x.onclick = () => { g.querySelectorAll('button').forEach((y) => y.setAttribute('aria-pressed', String(y === x))); set(v, true); }; g.appendChild(x); });
    s.appendChild(g); window.imprintSeg && window.imprintSeg(g);
  };
  const upd = (k) => (v, live) => { t[k] = v; changed(); if (!live) drawDesign(); };
  const ts = section('Template'); const tb = document.createElement('button'); tb.type = 'button'; tb.className = 'ghost'; tb.textContent = 'Browse templates'; tb.onclick = () => openTemplates(false); ts.appendChild(tb);
  const bgs = section('Background');
  swatches(bgs, BG_PRESETS, t.bg, upd('bg'));
  bgs.appendChild(field(t, ['bgImg', 'image', 'Picture (optional)'], drawDesign)); // a photo behind the page, under a veil of the colour above
  if (t.bgImg) { const tl = document.createElement('div'); tl.className = 'f'; tl.innerHTML = '<label>Colour over the picture</label>'; bgs.appendChild(tl);
    seg(tl, [['none', 'None'], ['light', 'Light'], ['strong', 'Strong']], t.tint, upd('tint')); }
  swatches(section('Button colour'), ['#ffffff', '#000000'], t.accent, upd('accent'), true);
  seg(section('Button style'), [['fill', 'Filled'], ['soft', 'Soft'], ['outline', 'Outline']], t.btn, upd('btn'));
  seg(section('Corners'), [['square', 'Square'], ['round', 'Rounded'], ['pill', 'Pill']], t.radius, upd('radius'));
  seg(section('Font'), [['sans', 'Sans'], ['serif', 'Serif'], ['mono', 'Mono']], t.font, upd('font'));
  seg(section('Alignment'), [['center', 'Centre'], ['left', 'Left']], t.align, upd('align'));
}

/* ---------- share ---------- */
async function drawStats() {
  const box = $('tab-stats');
  const url = 'https://' + SITE + page.slug;
  let qr = '';
  try { const q = window.qrcode(0, 'M'); q.addData(url); q.make(); qr = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch (_) {}
  box.innerHTML = '<div class="share"><div class="qr">' + qr + '</div><h3>' + esc(SITE + page.slug) + '</h3>'
    + '<p class="note">Write this link to your card with the imprint app.</p>'
    + '<div class="acts"><button class="ghost sm" type="button" id="copy">Copy link</button><a class="ghost sm" href="/app/">Get the app</a></div></div>'
    + '<div class="group visits"><div class="row"><span>Visits, last 30 days</span><b id="st-30">…</b></div></div>'
    + (page.published ? '' : '<p class="note draft-note">Publish your page so people can open it.</p>');
  $('copy').onclick = async () => { try { await navigator.clipboard.writeText(url); $('copy').textContent = 'Copied'; setTimeout(() => { $('copy').textContent = 'Copy link'; }, 1500); } catch (_) {} };
  const since = new Date(Date.now() + 5.5 * 3600e3 - 29 * 864e5).toISOString().slice(0, 10);
  let n = 0;
  try { (await getDocs(query(collection(db, 'pageStats'), where('uid', '==', user.uid)))).docs.forEach((d) => { const r = d.data(); if (r.slug === page.slug && r.day >= since) n += r.views || 0; }); }
  catch (e) { console.error(e); }
  $('st-30').textContent = n;
}

/* ---------- tabs, live switch ---------- */
$('tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  document.querySelectorAll('#tabs button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  ['blocks', 'design', 'stats'].forEach((k) => { $('tab-' + k).hidden = k !== b.dataset.tab; });
  if (b.dataset.tab === 'design') drawDesign();
  if (b.dataset.tab === 'stats') drawStats();
});
function drawLive() {
  $('live').textContent = page.published ? 'Live' : 'Publish';
  $('live').classList.toggle('on', !!page.published);
  $('live').title = page.published ? 'Your page is live. Click to take it down.' : 'Make your page visible to everyone';
}
$('live').addEventListener('click', async () => {
  if (page.published && !(await ask('Unpublish your page?', 'People who tap your card will see a “not set up yet” page until you publish again.', 'Unpublish', true))) return;
  page.published = !page.published; drawLive();
  if ($('tab-stats').hidden === false) drawStats();
  try { await saving; await updateDoc(doc(db, 'pages', page.slug), { published: page.published, updatedAt: serverTimestamp() }); savedLabel(page.published ? 'Published' : 'Unpublished'); }
  catch (e) { console.error(e); page.published = !page.published; drawLive(); savedLabel('Couldn’t change that. Try again.'); }
});

/* ---------- claim ---------- */
let checkT = 0, lastOk = '';
const claimMsg = (t, ok) => { const m = $('claim-msg'); m.textContent = t; m.style.color = ok ? 'var(--success, #30d158)' : t ? 'var(--danger, #ff6961)' : ''; };
$('claim-in').addEventListener('input', () => {
  const i = $('claim-in');
  const v = i.value.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
  if (v !== i.value) i.value = v;
  lastOk = ''; $('claim-go').disabled = true; clearTimeout(checkT);
  if (!v) { claimMsg(''); return; }
  const p = slugProblem(v);
  if (p) { claimMsg(p); return; }
  claimMsg('Checking…'); $('claim-msg').style.color = '';
  checkT = setTimeout(async () => {
    try {
      const r = await api('page-claim', { name: v, check: true });
      if (i.value !== v) return;
      if (r.ok) { lastOk = v; claimMsg(SITE + v + ' is free.', true); $('claim-go').disabled = false; } else claimMsg(r.error);
    } catch (e) { claimMsg(e.message); }
  }, 350);
});
$('claim-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = $('claim-in').value; if (!v || v !== lastOk) return;
  if (!(await ask('Claim ' + SITE + v + '?', 'This will be the address of your page.', 'Claim'))) return;
  $('claim-go').disabled = true; $('claim-go').textContent = 'Claiming…';
  try {
    const r = await api('page-claim', { name: v });
    if (!r.ok) { claimMsg(r.error); $('claim-go').textContent = 'Claim this address'; return; }
    await load(r.slug);
    openTemplates(true);
  } catch (err) { claimMsg(err.message); $('claim-go').disabled = false; $('claim-go').textContent = 'Claim this address'; }
});

/* ---------- confirm sheet (instead of the browser's confirm box) ---------- */
function ask(title, text, ok, danger, alone) { // alone: a notice with just one button
  return new Promise((done) => {
    const bg = $('ask'), okb = $('ask-ok'), nob = $('ask-no');
    $('ask-title').textContent = title; $('ask-text').textContent = text || ''; $('ask-text').hidden = !text;
    okb.textContent = ok || 'OK'; okb.classList.toggle('danger', !!danger); nob.hidden = !!alone;
    const end = (v) => { bg.classList.remove('open'); removeEventListener('keydown', key); okb.onclick = nob.onclick = bg.onclick = null; done(v); };
    const key = (e) => { if (e.key === 'Escape') end(false); };
    okb.onclick = () => end(true); nob.onclick = () => end(false);
    bg.onclick = (e) => { if (e.target === bg) end(false); };
    addEventListener('keydown', key);
    bg.classList.add('open'); okb.focus();
  });
}

/* ---------- start ---------- */
async function load(slug) {
  const s = await getDoc(doc(db, 'pages', slug));
  if (!s.exists()) throw new Error('Page not found');
  page = { slug, ...s.data() };
  page.blocks = Array.isArray(page.blocks) ? page.blocks.filter((b) => b && BLOCK_TYPES[b.type]) : [];
  page.blocks.forEach((b) => { if (!b.id) b.id = newId(); });
  page.theme = cleanTheme(page.theme);
  const prefix = (LOCAL ? 'http://127.0.0.1:9199' : 'https://firebasestorage.googleapis.com') + '/v0/b/' + FIREBASE.storageBucket + '/o/' + encodeURIComponent('pages/' + user.uid + '/');
  imageOk = (u) => typeof u === 'string' && u.startsWith(prefix);
  const url = (LOCAL ? location.origin + '/' : 'https://' + SITE) + slug;
  $('page-link').href = url; $('page-addr').textContent = SITE + slug;
  open = page.blocks.length && !page.blocks[0].name ? page.blocks[0].id : null;
  snap = open ? JSON.stringify(page.blocks[0]) : null;
  drawLive(); drawBlocks(); preview(true); savedLabel('');
  showView('editor');
}

let started = false;
onUser(async (u) => {
  if (started && u && user && u.uid === user.uid) return;
  user = u;
  if (!isMember(u)) {
    const name = new URLSearchParams(location.search).get('name');
    location.replace('/account/?next=' + encodeURIComponent('/editor/' + (name ? '?name=' + name : ''))); return;
  }
  started = true;
  try {
    const own = await getDoc(doc(db, 'pageOwners', u.uid));
    if (own.exists()) {
      const slug = own.data().slug, want = (new URLSearchParams(location.search).get('name') || '').toLowerCase();
      await load(slug);
      if (want) history.replaceState(null, '', '/editor/');
      if (want && want !== slug) ask('You already have a page', 'Each account gets one page, and yours is ' + SITE + slug + '. To claim /' + want + ', sign in with a different account.', 'OK', false, true);
      return;
    }
  } catch (e) { console.error(e); }
  showView('claim');
  const want = (new URLSearchParams(location.search).get('name') || '').toLowerCase();
  if (want) { $('claim-in').value = want; $('claim-in').dispatchEvent(new Event('input')); }
  $('claim-in').focus();
});
