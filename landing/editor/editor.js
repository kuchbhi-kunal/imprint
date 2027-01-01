// imprint pages editor: claim an address, then build the page from blocks with a live preview.
// Saves straight to Firestore (pages/{slug}); the rules only let the owner change blocks, theme and live/draft.
import { auth, db, storage, onUser, isMember, api } from '/js/fb.js';
import { FIREBASE, LOCAL } from '/js/config.js';
import { cropPhoto } from '/js/crop.js';
import {
  BLOCK_TYPES, SOCIALS, BG_PRESETS, MAX_BLOCKS, newBlock, newId, cleanTheme, pageBody, pageCss, slugProblem,
  safeUrl, videoEmbed, musicEmbed, icon, esc, LINK_ICONS, PAGE_FONTS, STOCK_HOST, STOCK_PATH,
} from '/js/page-render.js';
import { initSliders } from '/js/slider.js';
import { doc, getDoc, updateDoc, serverTimestamp, collection, query, where, getDocs, addDoc } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-storage.js';

const $ = (id) => document.getElementById(id);
const SITE = 'tappy.fyi/';
let user = null, page = null, imageOk = () => false, mine = () => false, open = null, snap = null; // snap: the open block as it was when opened (for Cancel)

// Restaurant mode (?r=<slug>, from the tappy.fyi/order dashboard): the same editor for a restaurant's page,
// saved on restaurants/{slug}. The live menu is one fixed block ('ordermenu') that can move but not be deleted.
let R = (new URLSearchParams(location.search).get('r') || '').toLowerCase(); // restaurant mode: becomes the restaurant's id once loaded
let T = null, rest = null, loggedEdit = false; // tappy-order/shared.js and the restaurant, in restaurant mode
// Membership mode (?c=<program>, from the tappy.fyi/member dashboard): the page a membership card opens, saved on
// clubs/{id}. Two fixed blocks, the member's name and their points, can move and be restyled but not be deleted.
let C = (new URLSearchParams(location.search).get('c') || '').toLowerCase();
let MS = null, club = null; // tappy-member/shared.js and the program
const FIXED = { ordermenu: false, membername: true, memberpoints: true }; // fixed blocks; true: has settings to edit

const views = ['loading', 'claim', 'editor'];
const showView = (v) => views.forEach((x) => { $(x).hidden = x !== v; });

// Ionicons 7 (MIT), the same icon set as the rest of the site.
const ion = (d) => '<svg viewBox="0 0 512 512" fill="currentColor" aria-hidden="true">' + d + '</svg>';
const I = {
  up: ion('<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="48" d="M112 328l144-144 144 144"/>'),
  down: ion('<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="48" d="M112 184l144 144 144-144"/>'),
  del: ion('<path d="M112 112l20 320c.95 18.49 14.4 32 32 32h184c17.67 0 30.87-13.51 32-32l20-320" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/><path stroke="currentColor" stroke-linecap="round" stroke-miterlimit="10" stroke-width="32" d="M80 112h352"/><path d="M192 112V72h0a23.93 23.93 0 0124-24h80a23.93 23.93 0 0124 24h0v40M256 176v224M184 176l8 224M328 176l-8 224" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/>'),
  x: ion('<path d="M289.94 256l95-95A24 24 0 00351 127l-95 95-95-95a24 24 0 00-34 34l95 95-95 95a24 24 0 1034 34l95-95 95 95a24 24 0 0034-34z"/>'),
  edit: ion('<path d="M384 224v184a40 40 0 01-40 40H104a40 40 0 01-40-40V168a40 40 0 0140-40h167.48" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/><path d="M459.94 53.25a16.06 16.06 0 00-23.22-.56L424.35 65a8 8 0 000 11.31l11.34 11.32a8 8 0 0011.34 0l12.06-12c6.1-6.09 6.67-16.01.85-22.38zM399.34 90L218.82 270.2a9 9 0 00-2.31 3.93L208.16 299a3.91 3.91 0 004.86 4.86l24.85-8.35a9 9 0 003.93-2.31L422 112.66a9 9 0 000-12.66l-9.95-10a9 9 0 00-12.71 0z"/>'),
  img: ion('<rect x="48" y="80" width="416" height="352" rx="48" ry="48" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="32"/><circle cx="336" cy="176" r="32" fill="none" stroke="currentColor" stroke-miterlimit="10" stroke-width="32"/><path d="M304 335.79l-90.66-90.49a32 32 0 00-43.87-1.3L48 352M224 432l123.34-123.34a32 32 0 0143.11-2L464 368" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/>'),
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
  const data = R || C ? { page: { blocks: page.blocks, theme: page.theme }, updatedAt: serverTimestamp() } : { blocks: page.blocks, theme: page.theme, updatedAt: serverTimestamp() };
  saving = saving.then(() => updateDoc(doc(db, R ? 'restaurants' : C ? 'clubs' : 'pages', page.slug), data))
    .then(() => savedLabel('Saved'))
    .then(() => { // restaurant and membership mode: one line in its History per editing visit
      if (!(R || C) || loggedEdit) return;
      if (R ? rest && rest.uid !== user.uid : club && club.uid !== user.uid) return; // admins editing someone's page leave no trace
      loggedEdit = true;
      (R ? addDoc(collection(db, 'restaurants', R, 'logs'), { at: serverTimestamp(), kind: 'page', text: 'Edited the page', table: '', uid: user.uid })
        : addDoc(collection(db, 'clubs', C, 'logs'), { at: serverTimestamp(), by: 'staff', kind: 'page', text: 'Edited the member page', card: '', member: '' })).catch((e) => console.error('log', e));
    })
    .catch((e) => { console.error(e); savedLabel('Couldn’t save. Retrying…'); clearTimeout(saveT); saveT = setTimeout(save, 3000); });
}
window.addEventListener('beforeunload', (e) => { if ($('saved').textContent === 'Saving…') { e.preventDefault(); e.returnValue = ''; } });

/* ---------- preview ---------- */
let pvT = 0;
function preview(now) {
  clearTimeout(pvT);
  pvT = setTimeout(() => {
    const f = $('preview'), d = f.contentDocument;
    const opts = { preview: true, imageOk }; // same as the live page: empty blocks don't show (only the template picker shows placeholders)
    let css = pageCss(page.theme), body;
    if (R) { // the restaurant's page as customers see it: the menu in its spot, the name on top unless a profile block has it
      css += T.orderThemeCss(page.theme);
      opts.menu = T.menuHtml(rest);
      const named = page.blocks.some((b) => b.type === 'profile' && b.name);
      body = pageBody(page, opts).replace('<main>', '<main>' + (named ? '' : '<div class="tp-head" style="text-align:center"><h1>' + esc(rest.name) + '</h1></div>'));
    } else if (C) { // a membership card's page, filled in with a sample member
      css += T.orderThemeCss(page.theme) + MS.MEMBER_CSS;
      opts.spot = (b) => MS.spotHtml(b, { club, code: 'ab3k9m', member: MS.SAMPLE });
      body = pageBody(page, opts);
    } else body = pageBody(page, opts);
    if (d && d.getElementById('pv-style')) { d.getElementById('pv-style').textContent = css; d.body.innerHTML = body; initSliders(d); return; }
    f.onload = () => initSliders(f.contentDocument);
    f.srcdoc = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank">'
      + (R || C ? '<link rel="stylesheet" href="/css/site.css"><link rel="stylesheet" href="/tappy-order/order.css">' : '')
      + '<style id="pv-style">' + css + '</style>'
      + '<style>body{box-sizing:border-box;padding-top:44px}</style></head>' // room for the status bar and Dynamic Island, preview only
      + '<body>' + body + '</body></html>';
  }, now ? 0 : 250);
}
// Fit the 390px-wide preview into the phone frame at whatever size the frame is.
{
  const f = $('preview'), glass = f.parentElement;
  const fit = () => { const w = glass.clientWidth, h = glass.clientHeight; if (!w) return; const s = w / 390; f.style.transform = 'scale(' + s + ')'; f.style.height = (h / s) + 'px'; };
  new ResizeObserver(fit).observe(glass); fit();
}
$('preview').addEventListener('load', () => {
  // Inside the preview, links open in a new tab; the "Save contact" button does nothing.
  $('preview').contentDocument.addEventListener('click', (e) => { const a = e.target.closest('a'); if (a && a.getAttribute('href') === '#') e.preventDefault(); });
});
// Phones: "Preview page" opens the preview full screen; the back button closes it.
const showPv = (o) => { $('pv').classList.toggle('open', o); document.documentElement.style.overflow = o ? 'hidden' : ''; };
$('pv-eye').addEventListener('click', () => showPv(true));
// Delete the whole page: its blocks, photos and visit counts. The name becomes free for anyone.
$('del-page').innerHTML = I.del;
$('del-page').addEventListener('click', async () => {
  const yes = await ask('Delete your page?', SITE + page.slug + ' and everything on it will be deleted, including photos and visit counts. The name becomes free, so anyone could claim it, and NFC cards with this link would open their page. This can’t be undone.', 'Delete page', true);
  if (!yes) return;
  clearTimeout(saveT); await saving.catch(() => {}); // let any save in flight finish first
  try { await api('page-delete', {}); location.replace('/editor/'); }
  catch (e) { ask('Couldn’t delete your page', e.message || 'Please try again.', 'OK', false, true); }
});
$('pv-toggle').addEventListener('click', () => showPv(false));
$('pv').addEventListener('click', (e) => { if (e.target === $('pv')) showPv(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('pv').classList.contains('open')) showPv(false); });

/* ---------- images: shrunk in the browser, then uploaded to pages/{uid}/ ---------- */
// iPhone photos (HEIC). Safari opens them itself; other browsers get them converted by heic2any, loaded only when needed.
const isHeic = (f) => /image\/hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name || '');
let heicLib;
function loadHeic() {
  return heicLib || (heicLib = new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/vendor/heic2any/heic2any.min.js'; s.onload = () => ok(window.heic2any); s.onerror = () => { heicLib = null; no(new Error('Couldn’t load the photo converter. Try again.')); }; document.head.appendChild(s); }));
}
async function decode(file) {
  let bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp && isHeic(file)) {
    const conv = await (await loadHeic())({ blob: file, toType: 'image/jpeg', quality: 0.9 }).catch(() => null);
    const one = Array.isArray(conv) ? conv[0] : conv;
    if (one) bmp = await createImageBitmap(one).catch(() => null);
  }
  if (!bmp) throw new Error('That file isn’t an image we can read.');
  return bmp;
}
// area: the part to keep, from the crop sheet (whole picture if not given)
async function shrink(bmp, max, jpeg, area) {
  const a = area || { x: 0, y: 0, w: bmp.width, h: bmp.height };
  const s = Math.min(1, max / Math.max(a.w, a.h));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(a.w * s)); c.height = Math.max(1, Math.round(a.h * s));
  c.getContext('2d').drawImage(bmp, a.x, a.y, a.w, a.h, 0, 0, c.width, c.height);
  if (jpeg) { const x = c.getContext('2d'); x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82)); }
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/webp', 0.85));
  return blob && blob.type === 'image/webp' ? blob : await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.86));
}
// jpeg: for contact cards, which phones only read as JPEG.
// crop: options for the "Crop photo" sheet (see js/crop.js); it shows before the upload. Returns '' if the person cancels.
async function upload(file, max, jpeg, crop) {
  if (!/^image\//.test(file.type) && !isHeic(file)) throw new Error('Choose an image file.');
  let blob;
  if (file.type === 'image/gif' && !jpeg) blob = file; // keep animations (not cropped)
  else {
    const bmp = await decode(file);
    const area = crop ? await cropPhoto(bmp, crop) : null;
    if (crop && !area) return '';
    blob = await shrink(bmp, max, jpeg, area);
  }
  if (blob.size > 5 * 1024 * 1024) throw new Error('That image is too large (5 MB max).');
  const ext = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif' }[blob.type] || 'jpg';
  const r = ref(storage, 'pages/' + user.uid + '/' + Date.now().toString(36) + newId() + '.' + ext);
  await uploadBytes(r, blob, { contentType: blob.type, cacheControl: 'public, max-age=31536000, immutable' });
  return getDownloadURL(r);
}
const forget = (url) => { if (mine(url)) deleteObject(ref(storage, url)).catch(() => {}); };
// The crop frame's shape: whatever shape the page shows the picture in. Where the picture keeps its own shape,
// the person picks one (first choice = the picture as it is).
const FREE = [['Original', 0], ['Square', 1], ['4:3', 4 / 3], ['16:9', 16 / 9]];
function cropFor(b, key, title) {
  const o = { title };
  if (b.type === 'profile') { const banner = b.shape === 'banner'; o.ratio = banner ? ({ m: 16 / 9, l: 4 / 3 }[b.size] || 3) : 1; o.round = !banner && b.shape !== 'square'; }
  else if (b.type === 'vcard') { o.ratio = 1; o.round = true; }
  else if (b.type === 'imglink') o.ratio = 16 / 9;
  else if (b.type === 'link') o.ratio = b.style === 'card' ? 16 / 9 : 1;
  else if (b.type === 'image' && ({ rect: 4 / 3, square: 1 })[b.shape]) o.ratio = ({ rect: 4 / 3, square: 1 })[b.shape];
  else if (b.type === 'gallery' && b.layout !== 'masonry') o.ratio = 1;
  else if (b.type === 'slider') { const banner = b.shape === 'banner'; o.ratio = banner ? ({ m: 16 / 9, l: 4 / 3 }[b.size] || 3) : 1; o.round = b.shape === 'circle'; }
  else o.choices = FREE;
  return o;
}
function pickFile(multiple) {
  return new Promise((ok) => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*,.heic,.heif'; i.multiple = !!multiple;
    i.onchange = () => ok([...i.files]); i.click();
  });
}

/* ---------- blocks ---------- */
// font choices for the profile, heading and text blocks; every other block uses the design tab's font
const FONT_OPTS = [['', 'Page font'], ...Object.entries(PAGE_FONTS).map(([k, f]) => [k, f.name])];
const FIELDS = {
  profile: [['photo', 'image', 'Photo'], ['size', 'seg', 'Photo size', [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']]], ['shape', 'seg', 'Photo shape', [['circle', 'Round'], ['square', 'Square'], ['banner', 'Banner']]], ['name', 'text', 'Name'], ['nameFont', 'select', 'Name font', FONT_OPTS], ['title', 'text', 'Title or tagline', 'Founder · Mumbai'], ['titleFont', 'select', 'Title font', FONT_OPTS], ['bio', 'area', 'Bio'], ['bioFont', 'select', 'Bio font', FONT_OPTS]],
  link: [['url', 'url', 'Address', 'example.com'], ['label', 'text', 'Title', 'My portfolio'], ['sub', 'text', 'Note (optional)', 'One line under the title'], ['icon', 'select', 'Icon', LINK_ICONS], ['tile', 'colors', 'Icon colours', [['tileBg', 'Background'], ['tileFg', 'Icon']]], ['pic', 'image', 'Picture (optional)'], ['style', 'seg', 'Shown as', [['row', 'Row'], ['card', 'Featured card']]]],
  contact: [['phone', 'tel', 'Phone (for Call)', '98765 43210'], ['whatsapp', 'tel', 'WhatsApp number', '98765 43210'], ['email', 'email', 'Email', 'you@example.com'], ['sms', 'tel', 'Phone (for text message)', '98765 43210']],
  vcard: [['photo', 'image', 'Contact photo (optional)'], ['label', 'text', 'Button text', 'Save contact'], ['name', 'text', 'Full name'], ['org', 'text', 'Company'], ['title', 'text', 'Job title'], ['phone', 'tel', 'Phone'], ['email', 'email', 'Email'], ['url', 'url', 'Website'], ['address', 'text', 'Address']],
  heading: [['text', 'text', 'Heading'], ['font', 'select', 'Font', FONT_OPTS],
    ['size', 'seg', 'Size', [['s', 'Small'], ['m', 'Normal'], ['l', 'Large'], ['xl', 'Huge']]],
    ['style', 'styles', 'Style', [['bold', 'Bold', 'font-weight:700', 'B', true], ['italic', 'Italic', 'font-style:italic', 'I'], ['underline', 'Underline', 'text-decoration:underline', 'U'], ['strike', 'Strikethrough', 'text-decoration:line-through', 'S']]],
    ['caps', 'seg', 'Letter case', [['normal', 'Normal'], ['upper', 'ALL CAPS']]],
    ['spacing', 'seg', 'Letter spacing', [['normal', 'Normal'], ['wide', 'Wide'], ['wider', 'Wider']]],
    ['align', 'seg', 'Alignment', [['', 'Auto'], ['left', 'Left'], ['center', 'Centre'], ['right', 'Right']]],
    ['color', 'color', 'Colour']],
  text: [['text', 'area', 'Text'], ['font', 'select', 'Font', FONT_OPTS],
    ['size', 'seg', 'Size', [['s', 'Small'], ['m', 'Normal'], ['l', 'Large'], ['xl', 'Huge']]],
    ['style', 'styles', 'Style', [['bold', 'Bold', 'font-weight:700', 'B'], ['italic', 'Italic', 'font-style:italic', 'I'], ['underline', 'Underline', 'text-decoration:underline', 'U'], ['strike', 'Strikethrough', 'text-decoration:line-through', 'S']]],
    ['align', 'seg', 'Alignment', [['', 'Auto'], ['left', 'Left'], ['center', 'Centre'], ['right', 'Right']]],
    ['color', 'color', 'Colour']],
  product: [['src', 'image', 'Picture'], ['name', 'text', 'Product name', 'Linen shirt'], ['sub', 'text', 'Subtitle (optional)', 'Handmade in Jaipur'], ['price', 'text', 'Price (optional)', '₹1,499'], ['desc', 'area', 'Description (optional)'], ['btn', 'text', 'Button text', 'Buy now'], ['url', 'url', 'Button link (optional)', 'example.com/shop']],
  image: [['src', 'image', 'Image'], ['shape', 'seg', 'Shape', [['', 'Original'], ['rect', 'Rectangle'], ['square', 'Square']]], ['caption', 'text', 'Caption (optional)', 'Shown under the image'], ['capAlign', 'seg', 'Caption alignment', [['', 'Auto'], ['left', 'Left'], ['center', 'Centre'], ['right', 'Right']]], ['alt', 'text', 'Describe the image (for screen readers)'], ['link', 'url', 'Link when tapped (optional)', 'example.com']],
  imglink: [['src', 'image', 'Image'], ['url', 'url', 'Link', 'example.com'], ['label', 'text', 'Title (optional)', 'My latest project']],
  video: [['url', 'url', 'YouTube or Vimeo link', 'youtube.com/watch?v=…'], ['autoplay', 'toggle', 'Autoplay (starts muted)', false]],
  music: [['url', 'url', 'Spotify link', 'open.spotify.com/track/…'], ['size', 'seg', 'Size', [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']]]],
  map: [['address', 'text', 'Address', 'Gateway of India, Mumbai'], ['label', 'text', 'Button text', 'Get directions'], ['embed', 'toggle', 'Show a map']],
  divider: [['size', 'seg', 'Thickness', [['thin', 'Thin'], ['medium', 'Medium'], ['thick', 'Thick']]], ['color', 'color', 'Colour']],
  spacer: [['size', 'seg', 'Size', [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']]]],
};
// Membership mode's fixed blocks: their look can change, their content comes from the member's card.
FIELDS.membername = [['greeting', 'text', 'Word before their name', 'Hi'], ...FIELDS.heading.slice(1)];
FIELDS.memberpoints = [['layout', 'seg', 'Layout', [['row', 'Side by side'], ['stack', 'One under the other']]],
  ['history', 'toggle', 'Show recent activity']];

function summary(b) {
  switch (b.type) {
    case 'profile': return [b.name, b.title].filter(Boolean).join(' · ') || 'Add your name';
    case 'link': return b.label || b.url || 'Add a link';
    case 'experience': { const n = (b.items || []).filter((x) => x.role || x.org).length; return (b.title ? b.title + ' · ' : '') + n + ' role' + (n === 1 ? '' : 's'); }
    case 'menu': { const n = (b.items || []).filter((x) => x.name).length; return (b.title ? b.title + ' · ' : '') + n + ' item' + (n === 1 ? '' : 's'); }
    case 'socials': return (b.items || []).filter((x) => x.value).map((x) => SOCIALS[x.net]?.name).join(', ') || 'Add your profiles';
    case 'contact': return ['phone', 'whatsapp', 'email', 'sms'].filter((k) => b[k]).map((k) => ({ phone: 'Call', whatsapp: 'WhatsApp', email: 'Email', sms: 'Message' })[k]).join(', ') || 'Add a number or email';
    case 'vcard': return b.name || 'Add your details';
    case 'heading': case 'text': return b.text || 'Empty';
    case 'image': return b.src ? (b.alt || 'Image') : 'Choose an image';
    case 'imglink': return b.label || b.url || (b.src ? 'Add a link' : 'Add an image and a link');
    case 'product': return [b.name, b.price].filter(Boolean).join(' · ') || 'Add a product';
    case 'gallery': case 'slider': return (b.images || []).length + ' photo' + ((b.images || []).length === 1 ? '' : 's');
    case 'video': return videoEmbed(b.url) ? b.url : b.url ? 'Not a YouTube or Vimeo link' : 'Add a link';
    case 'music': return musicEmbed(b.url) ? b.url : b.url ? 'Not a Spotify link' : 'Add a link';
    case 'map': return b.address || 'Add an address';
    case 'divider': return ({ thin: 'Thin', medium: 'Medium', thick: 'Thick' }[b.size] || 'Thin') + (b.color ? ' · ' + b.color : '');
    case 'spacer': return { s: 'Small', m: 'Medium', l: 'Large' }[b.size] || '';
    default: return '';
  }
}

// Phone numbers are saved as "+<code> <number>"; numbers saved without a code are Indian (the page adds +91).
const CODES = [['IN', '+91'], ['US', '+1'], ['GB', '+44'], ['AE', '+971'], ['SA', '+966'], ['QA', '+974'], ['KW', '+965'], ['OM', '+968'], ['BH', '+973'], ['SG', '+65'], ['MY', '+60'], ['AU', '+61'], ['NZ', '+64'], ['CA', '+1'], ['DE', '+49'], ['FR', '+33'], ['NL', '+31'], ['IT', '+39'], ['ES', '+34'], ['IE', '+353'], ['CH', '+41'], ['SE', '+46'], ['JP', '+81'], ['KR', '+82'], ['CN', '+86'], ['HK', '+852'], ['ID', '+62'], ['TH', '+66'], ['PH', '+63'], ['VN', '+84'], ['BD', '+880'], ['LK', '+94'], ['NP', '+977'], ['PK', '+92'], ['ZA', '+27'], ['NG', '+234'], ['KE', '+254'], ['BR', '+55'], ['MX', '+52']];
function splitTel(v) {
  v = String(v || '').trim();
  if (!v.startsWith('+')) return { cc: '+91', num: v };
  const d = v.replace(/[^\d]/g, '');
  const c = [...new Set(CODES.map((x) => x[1]))].sort((a, b) => b.length - a.length).find((c) => d.startsWith(c.slice(1)));
  return c ? { cc: c, num: v.replace(/^\+\s*/, '').replace(new RegExp('^' + c.slice(1).split('').join('[^\\d]*') + '[^\\d]*'), '') } : { cc: '+91', num: v };
}
const EMAIL_RE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

function hint(b, key) {
  if (key === 'email' && b.email && !EMAIL_RE.test(String(b.email).trim())) return 'That email doesn’t look right. It should look like name@example.com.';
  if ((b.type === 'link' || b.type === 'imglink' || b.type === 'product') && key === 'url' && b.url && !safeUrl(b.url)) return 'That doesn’t look like a web address.';
  if (b.type === 'video' && b.url && !videoEmbed(b.url)) return 'Paste a YouTube or Vimeo video link.';
  if (b.type === 'music' && b.url && !musicEmbed(b.url)) return 'Paste a Spotify link to a song, album, playlist or podcast.';
  return '';
}

// A picture's thumbnail in the editor has the same shape as the picture on the page (see page-render.js):
// image links 16:9; Image blocks 4:3, square or the photo's own shape; profile photos round, square or the banner's shape.
function thumbShape(b, th, key) {
  const banner = b.type === 'profile' && b.shape === 'banner';
  th.classList.toggle('round', b.type === 'profile' && !banner && b.shape !== 'square');
  const ratio = b.type === 'imglink' ? '16 / 9'
    : banner ? ({ m: '16 / 9', l: '4 / 3' }[b.size] || '3 / 1')
    : b.type === 'image' ? ({ rect: '4 / 3', square: '1' }[b.shape] || '') // '' = Original
    : '1';
  th.style.aspectRatio = ratio || '1';
  if (!ratio && b[key]) { const im = new Image(); im.onload = () => { if (im.naturalWidth && im.naturalHeight && !b.shape) th.style.aspectRatio = im.naturalWidth + ' / ' + im.naturalHeight; }; im.src = b[key]; }
}

function field(b, [key, kind, label, extra], refresh) {
  const wrap = document.createElement('div'); wrap.className = 'f';
  if (kind !== 'toggle') wrap.innerHTML = '<label>' + esc(label) + '</label>';
  if (kind === 'image') {
    const row = document.createElement('div'); row.className = 'imgpick';
    row.innerHTML = '<div class="th"' + (b[key] ? ' style="background-image:url(' + esc(JSON.stringify(b[key]).slice(1, -1)) + ')"' : '') + '>' + (b[key] ? '' : I.img) + '</div>'
      + '<button class="ghost sm" type="button">' + (b[key] ? 'Change' : 'Upload') + '</button>' + (b[key] ? '<button class="ghost sm" type="button" data-rm>Remove</button>' : '') + '<span class="err note" hidden></span>';
    const err = row.querySelector('.err');
    thumbShape(b, row.firstChild, key);
    row.querySelector('button').onclick = async () => {
      const [f] = await pickFile(); if (!f) return;
      const btn = row.querySelector('button'); btn.disabled = true; btn.textContent = 'Uploading…'; err.hidden = true;
      try {
        const old = b[key], crop = cropFor(b, key);
        const url = b.type === 'vcard' ? await upload(f, 400, true, crop) // contact cards need a small JPEG
          : await upload(f, b.type === 'profile' ? 1200 : 1400, false, crop); // profile photos can be a full-width banner
        if (!url) { btn.disabled = false; btn.textContent = old ? 'Change' : 'Upload'; return; } // crop cancelled
        b[key] = url; forget(old); changed(); refresh();
      }
      catch (e) { err.textContent = e.message || 'Upload failed. Please try again.'; err.hidden = false; btn.disabled = false; btn.textContent = 'Upload'; }
    };
    const rm = row.querySelector('[data-rm]'); if (rm) rm.onclick = () => { forget(b[key]); b[key] = ''; changed(); refresh(); };
    wrap.appendChild(row);
    if (extra) { const n = document.createElement('p'); n.className = 'note'; n.textContent = extra; wrap.appendChild(n); }
  } else if (kind === 'area') {
    const t = document.createElement('textarea'); t.className = 'input'; t.value = b[key] || ''; t.maxLength = b.type === 'text' ? 2000 : 600;
    t.oninput = () => { b[key] = t.value; changed(); sum(); }; wrap.appendChild(t);
  } else if (kind === 'seg') {
    const s = document.createElement('div'); s.className = 'seg';
    extra.forEach(([v, l]) => { const x = document.createElement('button'); x.type = 'button'; x.textContent = l; x.setAttribute('aria-pressed', String((b[key] || (b.type === 'music' && key === 'size' ? (musicEmbed(b.url)?.tall ? 'l' : 'm') : '') || ((BLOCK_TYPES[b.type] && BLOCK_TYPES[b.type].make()) || {})[key] || extra[0][0]) === v)); x.onclick = () => { b[key] = v; s.querySelectorAll('button').forEach((y) => y.setAttribute('aria-pressed', String(y === x))); changed(); const th = wrap.parentNode && wrap.parentNode.querySelector('.imgpick .th'); if ((key === 'shape' || key === 'size') && th) thumbShape(b, th, 'photo' in b ? 'photo' : 'src'); }; s.appendChild(x); });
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
  } else if (kind === 'colors') {
    // Several colours in one compact row: a circle each (tap to pick), plus Reset once any is set.
    const w = document.createElement('div'); w.className = 'sw duo';
    const reset = document.createElement('button'); reset.type = 'button'; reset.className = 'reset'; reset.textContent = 'Reset';
    const shows = extra.map(([k, l]) => {
      const it = document.createElement('div'); it.className = 'duo-i';
      const pick = document.createElement('label'); pick.className = 'pick'; pick.title = l;
      const inp = document.createElement('input'); inp.type = 'color'; inp.setAttribute('aria-label', l + ' colour');
      inp.oninput = () => { b[k] = inp.value.toLowerCase(); paint(); changed(); sum(); };
      pick.appendChild(inp); const t = document.createElement('span'); t.textContent = l; it.append(pick, t); w.appendChild(it);
      return () => { const v = b[k] || ''; pick.setAttribute('aria-pressed', String(!!v)); if (v) pick.style.setProperty('--c', v); else pick.style.removeProperty('--c'); inp.value = v || '#888888'; };
    });
    const paint = () => { shows.forEach((f) => f()); reset.hidden = !extra.some(([k]) => b[k]); };
    reset.onclick = () => { extra.forEach(([k]) => { b[k] = ''; }); paint(); changed(); sum(); };
    w.appendChild(reset); wrap.appendChild(w); paint();
  } else if (kind === 'styles') {
    // B / I / U / S: each one turns on or off by itself
    const g = document.createElement('div'); g.className = 'seg styles';
    extra.forEach(([k, l, css, ch, dflt]) => {
      // dflt: on unless turned off (a heading's Bold)
      const on = () => (dflt ? b[k] !== false : b[k] === true);
      const x = document.createElement('button'); x.type = 'button'; x.setAttribute('aria-label', l); x.title = l;
      x.innerHTML = '<span style="' + css + '">' + ch + '</span>'; x.setAttribute('aria-pressed', String(on()));
      x.onclick = () => { b[k] = !on(); x.setAttribute('aria-pressed', String(on())); changed(); sum(); };
      g.appendChild(x);
    });
    const w = document.createElement('div'); w.appendChild(g); wrap.appendChild(w);
  } else if (kind === 'toggle') {
    wrap.style.flexDirection = 'row'; wrap.style.alignItems = 'center'; wrap.style.justifyContent = 'space-between';
    wrap.innerHTML = '<span style="font-size:15px;line-height:1.2">' + esc(label) + '</span><button class="switch" type="button" role="switch"></button>';
    // extra === false: the switch is off unless turned on (otherwise on unless turned off)
    const on = () => (extra === false ? b[key] === true : b[key] !== false);
    const sw = wrap.querySelector('button'); sw.setAttribute('aria-checked', String(on()));
    sw.onclick = () => { b[key] = !on(); sw.setAttribute('aria-checked', String(on())); changed(); };
  } else if (kind === 'tel') {
    // country code + number
    const row = document.createElement('div'); row.className = 'tel-row';
    const sel = document.createElement('select'); sel.className = 'input'; sel.setAttribute('aria-label', label + ' country code');
    CODES.forEach(([c, n]) => { const o = document.createElement('option'); o.value = n; o.textContent = c + ' ' + n; sel.appendChild(o); });
    const i = document.createElement('input'); i.className = 'input'; i.type = 'tel'; i.inputMode = 'tel'; i.maxLength = 20; if (extra) i.placeholder = extra;
    const h = document.createElement('p'); h.className = 'f-err'; h.style.color = 'var(--warn)'; h.hidden = true;
    const show = () => { const t = splitTel(b[key]); sel.value = t.cc; i.value = t.num; };
    const check = () => {
      const n = i.value.replace(/\D/g, '');
      const m = !n ? '' : sel.value === '+91' && n.length !== 10 ? 'Indian mobile numbers have 10 digits.' : n.length < 6 || n.length > 14 ? 'That number doesn’t look right.' : '';
      h.textContent = m; h.hidden = !m;
    };
    const save = () => {
      if (i.value.trim().startsWith('+')) { b[key] = i.value.trim(); show(); } // they typed the code themselves
      else b[key] = i.value.trim() ? sel.value + ' ' + i.value.trim() : '';
      changed(); sum(); check();
    };
    let left = !!i.value;
    i.oninput = () => { save(); if (!left) h.hidden = true; }; i.onblur = () => { left = true; check(); }; sel.onchange = save;
    show(); row.appendChild(sel); row.appendChild(i); wrap.appendChild(row); wrap.appendChild(h); check();
  } else {
    const i = document.createElement('input'); i.className = 'input'; i.value = b[key] || '';
    i.type = kind === 'email' ? 'email' : kind === 'tel' ? 'tel' : kind === 'url' ? 'url' : 'text';
    if (kind === 'url') { i.inputMode = 'url'; i.autocapitalize = 'none'; i.spellcheck = false; }
    i.maxLength = kind === 'url' ? 600 : 200; if (extra) i.placeholder = extra;
    const h = document.createElement('p'); h.className = 'f-err'; h.style.color = 'var(--warn)'; h.hidden = true;
    const check = () => { const m = hint(b, key); h.textContent = m; h.hidden = !m; };
    // email: warn once they leave the field, not while they're still typing
    i.oninput = () => { b[key] = i.value; changed(); sum(); if (kind !== 'email' || !hint(b, key)) check(); };
    if (kind === 'email') i.onblur = check;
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

function experienceEditor(b, body, sum) {
  const box = document.createElement('div'); box.className = 'stack'; box.style.gap = '14px';
  const t = document.createElement('div'); t.className = 'f'; t.innerHTML = '<label>Section title</label>';
  const ti = document.createElement('input'); ti.className = 'input'; ti.maxLength = 80; ti.placeholder = 'Experience'; ti.value = b.title || '';
  ti.oninput = () => { b.title = ti.value; changed(); sum(); }; t.appendChild(ti); box.appendChild(t);
  const list = document.createElement('div'); list.className = 'stack'; box.appendChild(list);
  const draw = () => {
    list.innerHTML = '';
    (b.items = b.items || []).forEach((it, i) => {
      const row = document.createElement('div'); row.className = 'mrow xrow';
      row.innerHTML = '<div class="f"><label>Role or title</label><input class="input" maxlength="80" placeholder="Designer"></div>'
        + '<div class="f"><label>Years</label><input class="input" maxlength="40" placeholder="2022 – now"></div>'
        + '<button class="ib" type="button" aria-label="Remove role">' + I.x + '</button>'
        + '<div class="f wide"><label>Company or organisation</label><input class="input" maxlength="80" placeholder="Company name"></div>'
        + '<div class="f wide"><label>What you did (optional)</label><input class="input" maxlength="400" placeholder="One line about the role"></div>';
      const [r, y, o, d] = [...row.querySelectorAll('input')], x = row.querySelector('.ib');
      r.value = it.role || ''; y.value = it.years || ''; o.value = it.org || ''; d.value = it.note || '';
      r.oninput = () => { it.role = r.value; changed(); sum(); }; y.oninput = () => { it.years = y.value; changed(); };
      o.oninput = () => { it.org = o.value; changed(); sum(); }; d.oninput = () => { it.note = d.value; changed(); };
      x.onclick = () => { b.items.splice(i, 1); changed(); sum(); draw(); };
      list.appendChild(row);
    });
    if (b.items.length < 40) {
      const add = document.createElement('button'); add.type = 'button'; add.className = 'ghost sm'; add.textContent = 'Add role'; add.style.alignSelf = 'flex-start';
      add.onclick = () => { b.items.push({ role: '', org: '', years: '', note: '' }); changed(); draw(); list.querySelector('.mrow:last-of-type input')?.focus(); };
      list.appendChild(add);
    }
  };
  draw(); body.appendChild(box);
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

// A photo's width and height (for the masonry layout); {} if it can't be read.
function photoSize(src) {
  return new Promise((ok) => { const i = new Image(); i.onload = () => ok(i.naturalWidth ? { w: i.naturalWidth, h: i.naturalHeight } : {}); i.onerror = () => ok({}); i.src = src; });
}
// Galleries saved before photo sizes were recorded: measure them once and save.
async function measureGalleries() {
  const todo = page.blocks.filter((b) => b.type === 'gallery').flatMap((b) => (b.images || []).filter((x) => x && x.src && !(x.w > 0)));
  if (!todo.length) return;
  await Promise.all(todo.map(async (x) => Object.assign(x, await photoSize(x.src))));
  if (todo.some((x) => x.w > 0)) changed();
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
        try {
          const src = await upload(f, 1200, false, cropFor(b, 'images', files.length > 1 ? 'Crop photo ' + (n + 1) + ' of ' + files.length : ''));
          if (src) { b.images.push({ src, alt: '', ...(await photoSize(src)) }); changed(); sum(); }
        }
        catch (e) { err.textContent = e.message || 'Upload failed.'; err.hidden = false; }
      }
      draw();
    };
  };
  b.images = b.images || [];
  draw(); body.appendChild(box);
}

/* ---------- drag to reorder ----------
   Grab a block's title bar and drag. With a mouse it starts once the pointer moves; on a touch screen,
   after holding still for a moment (so a normal swipe still scrolls the page). */
let drag = null, dragged = false;
function dragStart(e, el) {
  if (e.button !== 0 || e.target.closest('[data-a]') || page.blocks.length < 2) return;
  drag = { el, id: e.pointerId, y0: e.clientY, y: e.clientY, on: false, touch: e.pointerType !== 'mouse' };
  if (drag.touch) drag.timer = setTimeout(() => drag && dragOn(), 350);
  addEventListener('pointermove', dragMove); addEventListener('pointerup', dragEnd); addEventListener('pointercancel', dragEnd);
}
function dragOn() {
  const r = drag.el.getBoundingClientRect();
  drag.on = true; drag.grab = drag.y - r.top;
  drag.el.classList.add('dragging'); document.body.classList.add('drag-on');
  if (navigator.vibrate) navigator.vibrate(10);
}
function dragMove(e) {
  if (!drag || e.pointerId !== drag.id) return;
  drag.y = e.clientY;
  if (!drag.on) {
    if (Math.abs(drag.y - drag.y0) < 6) return;
    if (drag.touch) { dragStop(); return; } // moved before the hold: it's a scroll
    dragOn();
  }
  const el = drag.el, list = el.parentNode;
  const place = () => { const ty = parseFloat(el.dataset.ty || 0), top = el.getBoundingClientRect().top - ty; const v = drag.y - drag.grab - top; el.dataset.ty = v; el.style.transform = 'translateY(' + v + 'px)'; };
  place();
  const prev = el.previousElementSibling, next = el.nextElementSibling;
  if (prev && drag.y < prev.getBoundingClientRect().top + prev.offsetHeight / 2) { list.insertBefore(el, prev); place(); }
  else if (next && drag.y > next.getBoundingClientRect().top + next.offsetHeight / 2) { list.insertBefore(next, el); place(); }
  if (drag.y < 90) scrollBy(0, -10); else if (drag.y > innerHeight - 70) scrollBy(0, 10); // near the edges, scroll along
}
function dragStop() {
  clearTimeout(drag && drag.timer);
  removeEventListener('pointermove', dragMove); removeEventListener('pointerup', dragEnd); removeEventListener('pointercancel', dragEnd);
  drag = null;
}
function dragEnd() {
  if (!drag) return;
  const was = drag.on, list = drag.el.parentNode;
  drag.el.classList.remove('dragging'); drag.el.style.transform = ''; drag.el.dataset.ty = 0; document.body.classList.remove('drag-on');
  dragStop();
  if (!was) return;
  dragged = true; setTimeout(() => { dragged = false; }, 0); // not a tap: don't open the block
  const order = [...list.children].map((c) => c.dataset.id);
  const before = page.blocks.map((b) => b.id).join();
  page.blocks.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  if (page.blocks.map((b) => b.id).join() !== before) changed(true); else drawBlocks();
}
// while dragging on a touch screen, the page must not scroll under the finger
addEventListener('touchmove', (e) => { if (drag && drag.on) e.preventDefault(); }, { passive: false });

function drawBlocks() {
  const list = $('blocks'); list.innerHTML = '';
  page.blocks.forEach((b, i) => {
    // Fixed blocks can move but not be deleted: the restaurant's live menu (edited in the dashboard's Menu tab), and on a
    // membership card's page the member's name and points (their look can be changed here).
    const fixed = b.type in FIXED, settings = FIXED[b.type] === true;
    const t = b.type === 'ordermenu' ? { name: 'Menu' } : fixed ? { name: MS.SPOT_NAMES[b.type] } : BLOCK_TYPES[b.type]; if (!t) return;
    const el = document.createElement('div'); el.className = 'blk' + (fixed && !settings ? ' fixed' : ''); el.dataset.id = b.id;
    el.innerHTML = '<div class="blk-h"><div class="t"><b>' + esc(t.name) + '</b><small></small></div>'
      + '<button class="icon-btn mv" type="button" data-a="up" aria-label="Move up"' + (i === 0 ? ' disabled' : '') + '>' + I.up + '</button>'
      + '<button class="icon-btn mv" type="button" data-a="down" aria-label="Move down"' + (i === page.blocks.length - 1 ? ' disabled' : '') + '>' + I.down + '</button>'
      + (fixed && !settings ? '' : '<button class="icon-btn" type="button" data-a="edit" aria-label="Edit ' + esc(t.name) + '" aria-expanded="' + (open === b.id) + '">' + I.edit + '</button>')
      + (fixed ? '' : '<button class="icon-btn del" type="button" data-a="del" aria-label="Delete ' + esc(t.name) + '">' + I.del + '</button>') + '</div>'
      + '<div class="blk-b"' + (open === b.id ? '' : ' hidden') + '></div>';
    const small = el.querySelector('small'), body = el.querySelector('.blk-b');
    const sum = () => { small.textContent = b.type === 'ordermenu' ? 'Your dishes and ordering. Change dishes in the Menu tab.' : fixed ? MS.SPOT_NOTES[b.type] : summary(b); };
    sum();
    const fill = () => {
      body.innerHTML = '';
      if (b.type === 'socials') socialsEditor(b, body, sum);
      else if (b.type === 'gallery' || b.type === 'slider') {
        galleryEditor(b, body, sum);
        // layout settings under the photos
        (b.type === 'slider' ? SLIDER_FIELDS : GALLERY_FIELDS).forEach((f) => { const w = field(b, f, () => { fill(); sum(); }); w.setSum(sum); body.appendChild(w); });
      }
      else if (b.type === 'menu') menuEditor(b, body, sum);
      else if (b.type === 'experience') experienceEditor(b, body, sum);
      else (FIELDS[b.type] || []).forEach((f) => { const w = field(b, f, () => { fill(); sum(); }); w.setSum(sum); body.appendChild(w); });
      const foot = document.createElement('div'); foot.className = 'blk-f';
      foot.innerHTML = '<div class="save-acts"><button class="ghost" type="button" data-a="cancel">Cancel</button><button class="ghost go" type="button" data-a="save">Save</button></div>';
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
      else if (a.dataset.a === 'del' && !fixed) {
        if (!(await ask('Delete this ' + t.name.toLowerCase() + ' block?', '', 'Delete', true))) return;
        const at = page.blocks.indexOf(b); if (at < 0) return;
        [b.photo, b.src, b.pic, ...(b.images || []).map((x) => x.src)].forEach((u) => u && forget(u));
        page.blocks.splice(at, 1); changed(true);
      }
    }
    if (open === b.id) fill();
    head.addEventListener('click', (e) => { if (dragged) return; if (e.target.closest('[data-a]')) act(e); else if (!fixed || settings) toggle(); }); // the name opens it too
    head.addEventListener('pointerdown', (e) => dragStart(e, el));
    list.appendChild(el);
  });
  $('add').hidden = page.blocks.length >= MAX_BLOCKS;
}

// most-used first
const GALLERY_FIELDS = [['layout', 'seg', 'Layout', [['grid', 'Grid'], ['masonry', 'Masonry']]],
  ['cols', 'seg', 'Columns', [['auto', 'Auto'], ['1', '1'], ['2', '2'], ['3', '3']]]];
const SLIDER_FIELDS = [['size', 'seg', 'Size', [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']]],
  ['shape', 'seg', 'Shape', [['square', 'Square'], ['banner', 'Banner'], ['circle', 'Circle']]]];
const ADD_ORDER = ['link', 'imglink', 'product', 'menu', 'experience', 'socials', 'contact', 'vcard', 'text', 'heading', 'image', 'gallery', 'slider', 'video', 'music', 'map', 'profile', 'divider', 'spacer'];
const closeMenu = () => { $('menu-bg').classList.remove('open'); removeEventListener('keydown', menuKey); };
const menuKey = (e) => { if (e.key === 'Escape') closeMenu(); };
$('add').addEventListener('click', () => {
  const m = $('menu'); m.innerHTML = '';
  const kinds = [...ADD_ORDER, ...Object.keys(BLOCK_TYPES).filter((k) => !ADD_ORDER.includes(k))].filter((k) => BLOCK_TYPES[k] && !(R && k === 'menu')).map((k) => [k, BLOCK_TYPES[k].name]);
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
    theme: { bg: '#000000', accent: '', btn: 'fill', radius: 'pill', font: 'modern', align: 'center' },
    blocks: [['profile', { title: 'What you do · Your city', bio: 'A line or two about you and what you’re working on.' }], ['contact', {}], ['socials', soc('instagram', 'linkedin', 'x')],
      ['link', { label: 'My website', icon: 'website' }], ['link', { label: 'My latest work', sub: 'New this month', style: 'card' }], ['vcard', { label: 'Save my contact' }]] },
  { id: 'business', name: 'Business', note: 'Menu, hours and location',
    theme: { bg: '#f3eee6', accent: '#5a3a22', btn: 'fill', radius: 'round', font: 'elegant', align: 'center' },
    blocks: [['profile', { title: 'Café · Bandra, Mumbai', shape: 'square' }], ['text', { text: 'Open every day, 8am to 10pm.' }],
      ['link', { label: 'See the menu', icon: 'file' }], ['link', { label: 'Order online', icon: 'bag' }],
      ['product', { src: '@house-blend.webp', url: 'https://example.com', name: 'House blend coffee', sub: '250g · Medium roast', price: '₹650', desc: 'Roasted every week in Mumbai. Whole beans or ground for your brewer.', btn: 'Buy now' }],
      ['divider', {}], ['heading', { text: 'Find us' }],
      ['map', { label: 'Get directions', embed: true }], ['contact', {}], ['socials', soc('instagram')]] },
  { id: 'menu', name: 'Menu', note: 'A café or restaurant menu',
    theme: { bg: '#23402f', accent: '#f3eee6', btn: 'fill', radius: 'round', font: 'classic', align: 'center' },
    blocks: [['profile', { title: 'Café & kitchen · Open 8am to 10pm', shape: 'square' }],
      ['menu', { title: 'Coffee', items: [{ name: 'Espresso', price: '₹140', note: '' }, { name: 'Cappuccino', price: '₹180', note: '' }, { name: 'Cold brew', price: '₹220', note: 'Steeped for 18 hours' }] }],
      ['menu', { title: 'Food', items: [{ name: 'Butter croissant', price: '₹160', note: '' }, { name: 'Avocado toast', price: '₹320', note: 'Sourdough, chilli flakes, lime' }, { name: 'Banana bread', price: '₹180', note: '' }] }],
      ['link', { label: 'Order online', icon: 'bag' }], ['divider', {}], ['map', { label: 'Get directions', embed: true }], ['contact', {}], ['socials', soc('instagram')]] },
  { id: 'portfolio', name: 'Portfolio', note: 'Work, video and links',
    theme: { bg: '#ffffff', accent: '#111111', btn: 'outline', radius: 'square', font: 'mono', align: 'left' },
    blocks: [['profile', { title: 'Photographer · Mumbai', bio: 'Portraits, products and small weddings.' }], ['heading', { text: 'Selected work' }], ['gallery', {}], ['video', {}],
      ['heading', { text: 'Work with me' }], ['link', { label: 'Full portfolio', icon: 'link' }], ['link', { label: 'Book a shoot', icon: 'calendar', sub: 'Weekends open' }], ['socials', soc('instagram', 'behance', 'youtube')]] },
];
const STOCK = (LOCAL ? location.origin : STOCK_HOST) + STOCK_PATH;
const myName = () => (page.blocks.find((b) => b.type === 'profile' && b.name) || {}).name || (user && user.displayName) || 'Your name';
const tplBlocks = (t) => t.blocks.map(([type, f]) => {
  const b = { ...newBlock(type), ...JSON.parse(JSON.stringify(f)) };
  if (type === 'profile') b.name = myName();
  if (type === 'vcard') b.name = myName();
  if (typeof b.src === 'string' && b.src[0] === '@') b.src = STOCK + b.src.slice(1); // a picture the template comes with
  return b;
});
let tplFresh = false;
function openTemplates(fresh) {
  tplFresh = !!fresh;
  $('tpl-title').textContent = fresh ? 'Start with a template' : 'Templates';
  $('tpl-sub').textContent = fresh ? 'Pick a look to start from. You can change everything after.' : 'Using a template replaces the blocks and design on your page.';
  const list = $('tpl-list'); list.innerHTML = '';
  // Blank: no blocks and the default design, for building from scratch.
  const blank = document.createElement('button'); blank.type = 'button'; blank.className = 'tpl-card';
  blank.innerHTML = '<div class="tpl-ph tpl-blank-ph"><svg viewBox="0 0 512 512" aria-hidden="true"><path d="M256 112v288M400 256H112" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/></svg></div><b>Blank</b><small>Start from scratch</small>';
  blank.onclick = async () => {
    if (!tplFresh && !(await ask('Start with a blank page?', 'This removes all the blocks on your page and resets the design.', 'Start blank'))) return;
    page.blocks = []; page.theme = cleanTheme({}); open = null;
    closeTemplates(); changed(true);
    if (!$('tab-design').hidden) drawDesign();
  };
  list.appendChild(blank);
  TEMPLATES.forEach((t) => {
    const c = document.createElement('button'); c.type = 'button'; c.className = 'tpl-card';
    c.innerHTML = '<div class="tpl-ph"><iframe tabindex="-1" aria-hidden="true"></iframe></div><b>' + esc(t.name) + '</b><small>' + esc(t.note) + '</small>';
    const demo = { slug: page.slug, theme: t.theme, blocks: tplBlocks(t) };
    c.querySelector('iframe').srcdoc = '<!doctype html><html><head><meta charset="utf-8"><style>' + pageCss(t.theme) + '</style></head><body>' + pageBody(demo, { preview: true, placeholders: true, imageOk }) + '</body></html>';
    c.onclick = async () => {
      if (!tplFresh && !(await ask('Use the ' + t.name + ' template?', 'This replaces the blocks and design on your page.', 'Use template'))) return;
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
  if (!R && !C) { const ts = section('Template'); const tb = document.createElement('button'); tb.type = 'button'; tb.className = 'ghost'; tb.textContent = 'Browse templates'; tb.onclick = () => openTemplates(false); ts.appendChild(tb); } // templates would replace the menu spot
  const bgs = section('Background');
  swatches(bgs, BG_PRESETS, t.bg, upd('bg'));
  swatches(section('Button colour'), ['#ffffff', '#000000'], t.accent, upd('accent'), true);
  seg(section('Button style'), [['fill', 'Filled'], ['soft', 'Soft'], ['outline', 'Outline']], t.btn, upd('btn'));
  seg(section('Corners'), [['sharp', 'Sharp'], ['square', 'Square'], ['round', 'Rounded'], ['pill', 'Pill']], t.radius, upd('radius'));
  // Font: the same "Aa" tiles as the card designer
  const fg = document.createElement('div'); fg.className = 'font-grid';
  Object.entries(PAGE_FONTS).forEach(([k, f]) => { const x = document.createElement('button'); x.type = 'button'; x.dataset.font = k; x.setAttribute('aria-pressed', String(t.font === k));
    x.innerHTML = '<b>Aa</b><span>' + esc(f.name) + '</span>'; x.onclick = () => { fg.querySelectorAll('button').forEach((y) => y.setAttribute('aria-pressed', String(y === x))); t.font = k; changed(); }; fg.appendChild(x); });
  section('Font').appendChild(fg);
  seg(section('Alignment'), [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']], t.align, upd('align'));
}

/* ---------- share ---------- */

// A print-ready PNG: black on white, 1200px, with the standard 4-module quiet zone so it scans when printed.
function downloadQr(url, slug) {
  const q = window.qrcode(0, 'M'); q.addData(url); q.make();
  const n = q.getModuleCount(), quiet = 4, cell = Math.floor(1200 / (n + quiet * 2)), size = cell * (n + quiet * 2);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, size, size); x.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect((k + quiet) * cell, (r + quiet) * cell, cell, cell);
  c.toBlob((blob) => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'imprint-' + slug + '-qr.png';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, 'image/png');
}

async function drawStats() {
  const box = $('tab-stats');
  const url = 'https://' + SITE + page.slug;
  let qr = '';
  try { const q = window.qrcode(0, 'M'); q.addData(url); q.make(); qr = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch (_) {}
  box.innerHTML = '<div class="share"><div class="qr">' + qr + '</div><h3>' + esc(SITE + page.slug) + '</h3>'
    + '<p class="note">Write this link to your card with the imprint app.</p>'
    + '<div class="acts"><button class="ghost sm" type="button" id="copy">Copy link</button>' + (qr ? '<button class="ghost sm" type="button" id="dlqr">Download QR</button>' : '') + '<a class="ghost sm" href="/app/">Get the app</a></div></div>'
    + '<div class="group visits"><div class="row"><span>Visits, last 30 days</span><b id="st-30">…</b></div></div>'
    + (page.published ? '' : '<p class="note draft-note">Publish your page so people can open it.</p>');
  if ($('dlqr')) $('dlqr').onclick = () => downloadQr(url, page.slug);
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
  setTimeout(() => measureGalleries().catch(() => {}), 1500);
  const prefix = (LOCAL ? 'http://127.0.0.1:9199' : 'https://firebasestorage.googleapis.com') + '/v0/b/' + FIREBASE.storageBucket + '/o/' + encodeURIComponent('pages/' + user.uid + '/');
  mine = (u) => typeof u === 'string' && u.startsWith(prefix); // uploaded by this person (safe to delete)
  imageOk = (u) => mine(u) || (typeof u === 'string' && u.startsWith(STOCK));
  const url = (LOCAL ? location.origin + '/' : 'https://' + SITE) + slug;
  // #mine tells the pages domain (a different site, so it can't see this sign-in) that this browser is the owner: it then shows an Edit button.
  $('page-link').href = url + '#mine'; $('page-addr').textContent = SITE + slug;
  open = page.blocks.length && !page.blocks[0].name ? page.blocks[0].id : null;
  snap = open ? JSON.stringify(page.blocks[0]) : null;
  drawLive(); drawBlocks(); preview(true); savedLabel('');
  showView('editor');
}

// Restaurant mode: load restaurants/{R}. Only its owner can edit it.
async function loadRestaurant() {
  T = await import('/tappy-order/shared.js');
  R = await T.restaurantId(R); // ?r= may be the restaurant's address (old or current) rather than its id
  const s = await getDoc(doc(db, 'restaurants', R));
  // imprint admins may step in to fix any restaurant's page (it shows as Admin in the restaurant's History)
  const admin = s.exists() && s.data().uid !== user.uid && await getDoc(doc(db, 'admins', user.uid)).then((d) => d.exists(), () => false);
  if (!s.exists() || (s.data().uid !== user.uid && !admin)) {
    $('loading').innerHTML = 'You can only edit your own restaurant’s page. <a href="' + T.dashUrl() + '">Back to your dashboard</a>';
    return;
  }
  rest = { ...s.data(), id: R }; if (!rest.slug) rest.slug = R;
  page = { slug: R, blocks: T.pageBlocks(rest).filter((b) => b.type === 'ordermenu' || BLOCK_TYPES[b.type]), theme: cleanTheme(T.pageTheme(rest)), published: true };
  page.blocks.forEach((b) => { if (!b.id) b.id = newId(); });
  const prefix = (LOCAL ? 'http://127.0.0.1:9199' : 'https://firebasestorage.googleapis.com') + '/v0/b/' + FIREBASE.storageBucket + '/o/' + encodeURIComponent('pages/' + user.uid + '/');
  mine = (u) => typeof u === 'string' && u.startsWith(prefix);
  imageOk = T.imageOkFor(user.uid);
  $('page-link').href = T.restaurantUrl(rest.slug); $('page-addr').textContent = 'tappy.fyi/order/' + rest.slug;
  $('live').hidden = true; $('del-page').hidden = true;
  document.querySelector('#tabs [data-tab="stats"]').hidden = true;
  document.title = 'Page · ' + rest.name;
  open = null; snap = null;
  drawBlocks(); preview(true); savedLabel('');
  showView('editor');
}

// Membership mode: load clubs/{C}. Its owner, or an imprint admin (nothing records which one made a change).
async function loadClub() {
  [T, MS] = await Promise.all([import('/tappy-order/shared.js'), import('/tappy-member/shared.js')]);
  const al = await getDoc(doc(db, 'clubSlugs', C)).catch(() => null);
  if (al && al.exists()) C = al.data().cid; // ?c= may be the program's address rather than its id
  const s = await getDoc(doc(db, 'clubs', C)).catch(() => null); // unreadable unless it's yours (or you're an admin)
  const back = LOCAL ? '/tappy-member/' : '/member';
  if (!s || !s.exists()) { $('loading').innerHTML = 'You can only edit your own membership page. <a href="' + back + '">Back to your dashboard</a>'; return; }
  club = { ...s.data(), id: C }; if (!club.slug) club.slug = C;
  page = { slug: C, blocks: MS.memberBlocks(club).filter((b) => b.type in FIXED || BLOCK_TYPES[b.type]), theme: cleanTheme(MS.memberTheme(club)), published: true };
  page.blocks.forEach((b) => { if (!b.id) b.id = newId(); });
  const prefix = (LOCAL ? 'http://127.0.0.1:9199' : 'https://firebasestorage.googleapis.com') + '/v0/b/' + FIREBASE.storageBucket + '/o/' + encodeURIComponent('pages/' + user.uid + '/');
  mine = (u) => typeof u === 'string' && u.startsWith(prefix);
  imageOk = T.imageOkFor(user.uid);
  $('page-link').href = MS.demoUrl(club.slug); // the page with a sample member
  $('page-addr').textContent = 'tappy.fyi/member/' + club.slug;
  $('live').hidden = true; $('del-page').hidden = true;
  document.querySelector('#tabs [data-tab="stats"]').hidden = true;
  document.title = 'Card page · ' + club.name;
  open = null; snap = null;
  drawBlocks(); preview(true); savedLabel('');
  showView('editor');
}

let started = false;
onUser(async (u) => {
  if (started && u && user && u.uid === user.uid) return;
  user = u;
  if (C && !R) {
    if (!isMember(u)) { location.replace(LOCAL ? '/tappy-member/' : '/member'); return; }
    started = true;
    try { await loadClub(); } catch (e) { console.error(e); $('loading').textContent = 'Couldn’t load your page. Check your connection and refresh.'; }
    return;
  }
  if (R) {
    if (!isMember(u)) { location.replace(LOCAL ? '/tappy-order/' : '/order'); return; }
    started = true;
    try { await loadRestaurant(); } catch (e) { console.error(e); $('loading').textContent = 'Couldn’t load your page. Check your connection and refresh.'; }
    return;
  }
  if (!isMember(u)) {
    const name = new URLSearchParams(location.search).get('name');
    location.replace('/account/?next=' + encodeURIComponent('/editor/' + (name ? '?name=' + name : ''))); return;
  }
  started = true;
  try {
    const own = await getDoc(doc(db, 'pageOwners', u.uid));
    if (own.exists()) {
      try { localStorage.setItem('imprint-page', '1'); } catch (_) {} // the home page's Pages button then says "Edit your page"
      const slug = own.data().slug, want = (new URLSearchParams(location.search).get('name') || '').toLowerCase();
      await load(slug);
      if (want) history.replaceState(null, '', '/editor/');
      if (want && want !== slug) ask('You already have a page', 'Each account gets one page, and yours is ' + SITE + slug + '. To claim /' + want + ', sign in with a different account.', 'OK', false, true);
      return;
    }
  } catch (e) { console.error(e); }
  showView('claim');
  try { localStorage.removeItem('imprint-page'); } catch (_) {}
  api('page-claim', { warm: true }).catch(() => {}); // start the server early so the name check answers quickly
  const want = (new URLSearchParams(location.search).get('name') || '').toLowerCase();
  if (want) { $('claim-in').value = want; $('claim-in').dispatchEvent(new Event('input')); }
  $('claim-in').focus();
});
