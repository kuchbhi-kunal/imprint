// imprint pages: turns a page (theme + a list of blocks) into HTML.
// One file for both sides: the page function (backend/functions/page.mjs) uses it to serve
// ip.3ambuilds.com/<name>, and the editor (/editor/) uses it for the live preview, so they always match.
// Everything people type is escaped, links are limited to safe kinds (web, mail, phone, SMS), and videos,
// music and maps are rebuilt from an ID we pull out of the link, never embedded as given.

// Pages live on their own short address; the shop stays on imprint.3ambuilds.com.
export const PAGE_HOST = 'ip.3ambuilds.com';
export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/; // 3–30: letters, numbers, hyphens (not at the ends)
// Names that are site sections, files or likely future ones.
export const RESERVED = new Set(('about account admin api app apps assets auth blog cart checkout contact css dashboard docs '
  + 'download editor edit faq favicon fonts help home how-it-works imprint index js legal llms login logout new news '
  + 'order orders p page pages pay payment privacy refunds register reset robots search settings shipping shop signin '
  + 'signup sitemap static status store support team terms user users vendor video videos www 3am 3ambuilds netlify').split(' '));
export const slugProblem = (s) => {
  s = String(s || '');
  if (s.length < 3) return 'Use at least 3 characters.';
  if (s.length > 30) return 'Use 30 characters or fewer.';
  if (!SLUG_RE.test(s)) return 'Use lowercase letters, numbers and hyphens (not at the start or end).';
  if (RESERVED.has(s)) return 'That name is taken.';
  return '';
};

export const MAX_BLOCKS = 40;

export const SOCIALS = {
  instagram: { name: 'Instagram', base: 'https://instagram.com/' },
  linkedin: { name: 'LinkedIn', base: 'https://www.linkedin.com/in/' },
  x: { name: 'X', base: 'https://x.com/' },
  youtube: { name: 'YouTube', base: 'https://youtube.com/@' },
  facebook: { name: 'Facebook', base: 'https://facebook.com/' },
  github: { name: 'GitHub', base: 'https://github.com/' },
  behance: { name: 'Behance', base: 'https://behance.net/' },
  dribbble: { name: 'Dribbble', base: 'https://dribbble.com/' },
  threads: { name: 'Threads', base: 'https://threads.net/@' },
  spotify: { name: 'Spotify', base: '' },
  whatsapp: { name: 'WhatsApp', base: '' },
  telegram: { name: 'Telegram', base: 'https://t.me/' },
  email: { name: 'Email', base: '' },
  website: { name: 'Website', base: '' },
};

const ICONS = {
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.4" cy="6.6" r="1" fill="currentColor" stroke="none"/>',
  linkedin: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7.5 10.5v6M7.5 7.5v.01M11 16.5v-6M11 13.2c0-1.7 1.1-2.7 2.5-2.7s2.5 1 2.5 2.7v3.3"/>',
  x: '<path d="M4 4l16 16M20 4L4 20"/>',
  youtube: '<rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="M10 9.3v5.4l4.6-2.7z" fill="currentColor" stroke="none"/>',
  facebook: '<path d="M14 21v-7.5h2.6l.4-3H14V8.7c0-.9.3-1.5 1.6-1.5H17V4.5c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.1H8.2v3H11V21"/>',
  github: '<path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21"/>',
  behance: '<path d="M3 6h5.5a2.8 2.8 0 0 1 0 5.6H3zM3 11.6h6a3.2 3.2 0 0 1 0 6.4H3zM14.5 7h5M13.8 14h7a3.5 3.5 0 0 0-7 0 3.5 3.5 0 0 0 6.5 1.8"/>',
  dribbble: '<circle cx="12" cy="12" r="9"/><path d="M8.6 3.7c3 4 5.2 9.2 6.2 16.6M3.2 10.4c5.2.4 10.2-.6 14.5-4.4M5.6 18.4c3.2-4.2 8.5-5.6 15.3-4.2"/>',
  threads: '<path d="M16.5 11.2c-.6-2.6-2.4-3.7-4.6-3.7-2.8 0-4.4 2-4.4 4.6 0 2.7 1.7 4.6 4.7 4.6 2.4 0 4.2-1.4 4.2-3.4 0-2.1-1.8-3-4-3-2.3 0-3.4 1.1-3.4 2.4 0 1.2 1 2 2.4 2 2 0 3.2-1.5 3.2-4.4 0-4.4-2.4-7.3-6.5-7.3C5.6 3 3 6.6 3 12s2.6 9 7.9 9c3.8 0 6.4-1.6 7.6-4.2"/>',
  spotify: '<circle cx="12" cy="12" r="9"/><path d="M7.5 9.5c3.2-1 6.8-.7 9.5.8M8 12.6c2.6-.7 5.4-.4 7.6.8M8.6 15.4c2-.5 4-.3 5.7.6"/>',
  whatsapp: '<path d="M4 20l1.3-4A8 8 0 1 1 8.4 19z"/><path d="M9 8.6c0 3.4 2.9 6.4 6.4 6.4l.9-1.6-1.9-1-1 .8a4.5 4.5 0 0 1-2.4-2.4l.8-1-1-1.9z"/>',
  telegram: '<path d="M21 4L3 11l6 2.2M21 4l-3 16-6.5-5M21 4L9 13.2V19l3-3.5"/>',
  email: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 6.5l8.5 6.5 8.5-6.5"/>',
  website: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z"/>',
  sms: '<path d="M4 5h16v11H9l-5 4z"/>',
  contact: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c1.2-3.5 3.9-5.3 7-5.3s5.8 1.8 7 5.3"/>',
  map: '<path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.6 0l3-3a4 4 0 0 0-5.6-5.6l-1 1"/><path d="M14 10a4 4 0 0 0-5.6 0l-3 3a4 4 0 0 0 5.6 5.6l1-1"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  bag: '<path d="M5.5 7.5h13l-1.1 12.5H6.6L5.5 7.5z"/><path d="M9 7.5V6.5a3 3 0 0 1 6 0v1"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 13h6M9 17h6"/>',
  play: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l6-3.5z"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>',
};
// Icons a link button can show (editor dropdown). 'auto' picks one from the address.
export const LINK_ICONS = [['auto', 'Automatic'], ['none', 'No icon'], ['link', 'Link'], ['website', 'Website'], ['bag', 'Shop'], ['calendar', 'Calendar'], ['file', 'Document'], ['play', 'Video'], ['star', 'Star'], ['heart', 'Heart'], ['map', 'Location'], ['phone', 'Phone'], ['email', 'Email'], ['sms', 'Message'], ['whatsapp', 'WhatsApp'], ['instagram', 'Instagram'], ['linkedin', 'LinkedIn'], ['x', 'X'], ['youtube', 'YouTube'], ['facebook', 'Facebook'], ['github', 'GitHub'], ['behance', 'Behance'], ['dribbble', 'Dribbble'], ['threads', 'Threads'], ['spotify', 'Spotify'], ['telegram', 'Telegram']];
export function autoIcon(u) {
  u = String(u || '').toLowerCase();
  if (u.startsWith('mailto:')) return 'email';
  if (u.startsWith('tel:')) return 'phone';
  if (u.startsWith('sms:')) return 'sms';
  const h = (u.match(/^https?:\/\/([^/?#]+)/) || [])[1] || '';
  const is = (...d) => d.some((x) => h === x || h.endsWith('.' + x));
  if (is('instagram.com')) return 'instagram'; if (is('linkedin.com')) return 'linkedin'; if (is('x.com', 'twitter.com')) return 'x';
  if (is('youtube.com', 'youtu.be')) return 'youtube'; if (is('facebook.com', 'fb.com')) return 'facebook'; if (is('github.com')) return 'github';
  if (is('behance.net')) return 'behance'; if (is('dribbble.com')) return 'dribbble'; if (is('threads.net', 'threads.com')) return 'threads';
  if (is('spotify.com')) return 'spotify'; if (is('wa.me', 'whatsapp.com')) return 'whatsapp'; if (is('t.me', 'telegram.me')) return 'telegram';
  if (is('maps.google.com', 'maps.app.goo.gl', 'maps.apple.com') || /google\.[a-z.]+\/maps/.test(u)) return 'map';
  return 'link';
}
export const icon = (n, cls = 'ic') => '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[n] || ICONS.link) + '</svg>';

/* ---------- cleaning what people type ---------- */
export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = (s, max) => String(s == null ? '' : s).slice(0, max);
const lines = (s) => esc(s).replace(/\r?\n/g, '<br>');
const digits = (s) => String(s || '').replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '').slice(0, 20);

// Web links (adds https:// if missing), mail, phone and SMS only. Anything else becomes ''.
export function safeUrl(u) {
  u = String(u || '').trim();
  if (!u) return '';
  if (/^(mailto|tel|sms):/i.test(u)) return u.replace(/[\s<>"']/g, '').slice(0, 300);
  if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u.replace(/^\/+/, '');
  try {
    const x = new URL(u);
    if (!/^https?:$/.test(x.protocol) || !x.hostname.includes('.')) return '';
    return x.href.slice(0, 600);
  } catch (_) { return ''; }
}
const prettyUrl = (u) => String(u || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');

// Social: a full link or just the handle.
export function socialUrl(net, v) {
  v = String(v || '').trim();
  if (!v) return '';
  if (net === 'email') return /@/.test(v) ? 'mailto:' + v.replace(/^mailto:/i, '').replace(/[\s<>"']/g, '') : '';
  if (net === 'whatsapp') { const d = digits(v).replace(/^\+/, ''); return /^\d{8,15}$/.test(d) ? 'https://wa.me/' + (d.length === 10 ? '91' + d : d) : safeUrl(v); }
  if (/^https?:\/\/|\./i.test(v) && !/^@/.test(v)) return safeUrl(v);
  const base = (SOCIALS[net] || {}).base;
  return base ? safeUrl(base + v.replace(/^@/, '')) : '';
}
const telUrl = (p) => { const d = digits(p); return d.replace(/\D/g, '').length >= 6 ? 'tel:' + (/^\d{10}$/.test(d) ? '+91' + d : d) : ''; };
const waUrl = (p) => { const d = digits(p).replace(/^\+/, ''); return /^\d{8,15}$/.test(d) ? 'https://wa.me/' + (d.length === 10 ? '91' + d : d) : ''; };

// Videos and music: pull out the ID and build the embed ourselves.
export function videoEmbed(u) {
  u = String(u || '');
  let m = u.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/i);
  if (m) return 'https://www.youtube-nocookie.com/embed/' + m[1];
  m = u.match(/vimeo\.com\/(?:video\/)?(\d{6,12})/i);
  if (m) return 'https://player.vimeo.com/video/' + m[1];
  return '';
}
export function musicEmbed(u) {
  const m = String(u || '').match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]{10,40})/i);
  return m ? { src: 'https://open.spotify.com/embed/' + m[1].toLowerCase() + '/' + m[2], tall: !/^(track|episode)$/i.test(m[1]) } : null;
}

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (c, d) => (HEX.test(String(c || '')) ? String(c).toLowerCase() : d);
function lum(c) {
  const n = parseInt(c.slice(1), 16), ch = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
const onColor = (bg) => (lum(bg) > 0.4 ? '#111111' : '#ffffff');

export const BG_PRESETS = ['#000000', '#ffffff', '#f3eee6'];
export const DEFAULT_THEME = { bg: '#000000', accent: '', btn: 'fill', radius: 'round', font: 'sans', align: 'center' };
export function cleanTheme(t) {
  t = t || {};
  return {
    bg: hex(t.bg, DEFAULT_THEME.bg),
    accent: hex(t.accent, ''),
    btn: ['fill', 'soft', 'outline'].includes(t.btn) ? t.btn : 'fill',
    radius: ['square', 'round', 'pill'].includes(t.radius) ? t.radius : 'round',
    font: ['sans', 'serif', 'mono'].includes(t.font) ? t.font : 'sans',
    align: ['center', 'left'].includes(t.align) ? t.align : 'center',
    bgImg: typeof t.bgImg === 'string' && t.bgImg.length < 1000 ? t.bgImg : '', // an uploaded picture behind the page
    tint: ['none', 'light', 'strong'].includes(t.tint) ? t.tint : 'light', // how much of the background colour covers it
  };
}

/* ---------- blocks ---------- */
export const BLOCK_TYPES = {
  profile: { name: 'Profile', hint: 'Photo, name, title and a short bio', make: () => ({ photo: '', name: '', title: '', bio: '', shape: 'circle' }) },
  link: { name: 'Link button', hint: 'A button to any website', make: () => ({ label: '', url: '', sub: '', icon: 'auto', pic: '', style: 'row' }) },
  menu: { name: 'Menu', hint: 'Items with prices', make: () => ({ title: '', items: [{ name: '', price: '', note: '' }] }) },
  socials: { name: 'Social icons', hint: 'Instagram, LinkedIn, X and more', make: () => ({ items: [{ net: 'instagram', value: '' }] }) },
  contact: { name: 'Call, WhatsApp, email', hint: 'Buttons to reach you', make: () => ({ phone: '', whatsapp: '', email: '', sms: '' }) },
  vcard: { name: 'Save contact', hint: 'Adds you to their phone’s contacts', make: () => ({ label: 'Save contact', name: '', org: '', title: '', phone: '', email: '', url: '', address: '' }) },
  heading: { name: 'Heading', hint: 'A section title', make: () => ({ text: '' }) },
  text: { name: 'Text', hint: 'A paragraph', make: () => ({ text: '' }) },
  image: { name: 'Image', hint: 'A photo, optionally linked', make: () => ({ src: '', alt: '', link: '' }) },
  imglink: { name: 'Image link', hint: 'A picture that opens a link', make: () => ({ src: '', url: '', label: '' }) },
  gallery: { name: 'Gallery', hint: 'Several photos in a grid', make: () => ({ images: [] }) },
  video: { name: 'Video', hint: 'YouTube or Vimeo', make: () => ({ url: '' }) },
  music: { name: 'Spotify', hint: 'A song, album, playlist or podcast', make: () => ({ url: '' }) },
  map: { name: 'Location', hint: 'An address with directions', make: () => ({ label: '', address: '', embed: true }) },
  divider: { name: 'Divider', hint: 'A line between blocks', make: () => ({ size: 'thin', color: '' }) },
  spacer: { name: 'Space', hint: 'Empty room between blocks', make: () => ({ size: 'm' }) },
};
export const newId = () => Math.random().toString(36).slice(2, 10);
export const newBlock = (type) => ({ id: newId(), type, ...BLOCK_TYPES[type].make() });

function btn(b, href, label, sub, ic, extra = '') {
  if (!href || !label) return '';
  const ext = /^https?:/i.test(href);
  return '<a class="btn" href="' + esc(href) + '" data-b="' + esc(b.id) + '"' + (ext ? ' target="_blank" rel="noopener nofollow"' : '') + extra + '>'
    + (ic ? icon(ic) : '') + '<span class="bt"><span>' + esc(label) + '</span>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span></a>';
}

// opts.imageOk(url) says whether an image address is one of ours (uploaded through the editor).
function block(b, page, opts) {
  const ok = opts.imageOk || (() => false);
  switch (b.type) {
    case 'profile': {
      const photo = ok(b.photo) ? '<img class="av ' + (b.shape === 'square' ? 'sq' : '') + '" src="' + esc(b.photo) + '" alt="" width="104" height="104">' : '';
      if (!photo && !b.name && !b.title && !b.bio) return '';
      return '<header class="b profile">' + photo + (b.name ? '<h1>' + esc(str(b.name, 80)) + '</h1>' : '')
        + (b.title ? '<p class="sub">' + esc(str(b.title, 120)) + '</p>' : '') + (b.bio ? '<p class="bio">' + lines(str(b.bio, 600)) + '</p>' : '') + '</header>';
    }
    case 'link': {
      const u = safeUrl(b.url);
      if (!u) return '';
      const label = str(b.label, 80) || prettyUrl(u), sub = str(b.sub, 120), pic = ok(b.pic) ? b.pic : '';
      const ic = !b.icon || b.icon === 'none' ? '' : b.icon === 'auto' ? autoIcon(u) : ICONS[b.icon] ? b.icon : '';
      const ext = /^https?:/i.test(u) ? ' target="_blank" rel="noopener nofollow"' : '';
      const text = '<span class="bt"><span>' + esc(label) + '</span>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>';
      if (b.style === 'card') {
        return '<a class="b card feat" href="' + esc(u) + '" data-b="' + esc(b.id) + '"' + ext + '>' + (pic ? '<img src="' + esc(pic) + '" alt="" loading="lazy">' : '')
          + '<span class="ct">' + (ic && !pic ? icon(ic) : '') + text + '</span></a>';
      }
      return '<div class="b"><a class="btn' + (pic ? ' has-th' : '') + '" href="' + esc(u) + '" data-b="' + esc(b.id) + '"' + ext + '>'
        + (pic ? '<img class="th" src="' + esc(pic) + '" alt="" loading="lazy">' : ic ? icon(ic) : '') + text + '</a></div>';
    }
    case 'menu': {
      const items = (Array.isArray(b.items) ? b.items : []).filter((x) => x && x.name).slice(0, 60);
      if (!items.length) return '';
      return '<section class="b mnu">' + (b.title ? '<h2>' + esc(str(b.title, 80)) + '</h2>' : '') + items.map((x) => '<div class="mi"><div class="mn"><span>' + esc(str(x.name, 80)) + '</span>'
        + (x.price ? '<span class="mp">' + esc(str(x.price, 20)) + '</span>' : '') + '</div>' + (x.note ? '<p>' + esc(str(x.note, 200)) + '</p>' : '') + '</div>').join('') + '</section>';
    }
    case 'socials': {
      const items = (Array.isArray(b.items) ? b.items : []).slice(0, 16).map((it, i) => {
        const u = SOCIALS[it.net] ? socialUrl(it.net, it.value) : '';
        return u ? '<a class="soc" href="' + esc(u) + '" data-b="' + esc(b.id) + '" data-i="' + i + '" aria-label="' + esc(SOCIALS[it.net].name) + '"' + (/^https?:/.test(u) ? ' target="_blank" rel="noopener nofollow"' : '') + '>' + icon(it.net) + '</a>' : '';
      }).join('');
      return items ? '<div class="b socials">' + items + '</div>' : '';
    }
    case 'contact': {
      // round icon buttons (Call, WhatsApp, Email, Message)
      const ico = (href, label, ic) => (href ? '<a class="cico" href="' + esc(href) + '" data-b="' + esc(b.id) + '" aria-label="' + label + '" title="' + label + '"' + (/^https?:/i.test(href) ? ' target="_blank" rel="noopener nofollow"' : '') + '>' + icon(ic) + '</a>' : '');
      const out = [ico(telUrl(b.phone), 'Call', 'phone'), ico(waUrl(b.whatsapp), 'WhatsApp', 'whatsapp'),
        ico(/@/.test(b.email || '') ? 'mailto:' + String(b.email).trim().replace(/[\s<>"']/g, '') : '', 'Email', 'email'),
        ico(telUrl(b.sms).replace(/^tel:/, 'sms:'), 'Message', 'sms')].filter(Boolean);
      return out.length ? '<div class="b contact">' + out.join('') + '</div>' : '';
    }
    case 'vcard': {
      if (!b.name && !b.phone && !b.email) return '';
      const href = opts.preview ? '#' : '/.netlify/functions/page-vcard?slug=' + encodeURIComponent(page.slug || '') + '&b=' + encodeURIComponent(b.id);
      return '<div class="b">' + btn(b, href, str(b.label, 60) || 'Save contact', '', 'contact', ' download') + '</div>';
    }
    case 'heading': return b.text ? '<h2 class="b">' + esc(str(b.text, 120)) + '</h2>' : '';
    case 'text': return b.text ? '<p class="b text">' + lines(str(b.text, 2000)) + '</p>' : '';
    case 'image': {
      if (!ok(b.src)) return '';
      const img = '<img src="' + esc(b.src) + '" alt="' + esc(str(b.alt, 200)) + '" loading="lazy">';
      const u = safeUrl(b.link);
      return '<figure class="b img">' + (u ? '<a href="' + esc(u) + '" data-b="' + esc(b.id) + '" target="_blank" rel="noopener nofollow">' + img + '</a>' : img) + '</figure>';
    }
    case 'imglink': {
      const u = safeUrl(b.url);
      if (!ok(b.src) || !u) return '';
      const label = str(b.label, 80);
      return '<a class="b card" href="' + esc(u) + '" data-b="' + esc(b.id) + '" target="_blank" rel="noopener nofollow"><img src="' + esc(b.src) + '" alt="' + esc(label) + '" loading="lazy">' + (label ? '<span>' + esc(label) + '</span>' : '') + '</a>';
    }
    case 'gallery': {
      const imgs = (Array.isArray(b.images) ? b.images : []).filter((x) => ok(x && x.src)).slice(0, 12);
      if (!imgs.length) return '';
      return '<div class="b gallery g' + Math.min(imgs.length, 3) + '">' + imgs.map((x) => '<img src="' + esc(x.src) + '" alt="' + esc(str(x.alt, 200)) + '" loading="lazy">').join('') + '</div>';
    }
    case 'video': {
      const src = videoEmbed(b.url);
      return src ? '<div class="b embed video"><iframe src="' + esc(src) + '" title="Video" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>' : '';
    }
    case 'music': {
      const m = musicEmbed(b.url);
      return m ? '<div class="b embed music' + (m.tall ? ' tall' : '') + '"><iframe src="' + esc(m.src) + '" title="Spotify" loading="lazy" allow="encrypted-media; fullscreen"></iframe></div>' : '';
    }
    case 'map': {
      const a = str(b.address, 300).trim();
      if (!a) return '';
      const q = encodeURIComponent(a);
      return '<div class="b map">' + (b.embed !== false ? '<iframe src="https://www.google.com/maps?q=' + q + '&amp;output=embed" title="Map" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>' : '')
        + btn(b, 'https://www.google.com/maps/search/?api=1&query=' + q, str(b.label, 80) || 'Get directions', a, 'map') + '</div>';
    }
    case 'divider': {
      const h = { thin: 1, medium: 2, thick: 4 }[b.size] || 1, c = hex(b.color, '');
      return '<hr class="b"' + (h > 1 || c ? ' style="' + (h > 1 ? 'height:' + h + 'px;' : '') + (c ? 'background:' + c : '') + '"' : '') + '>';
    }
    case 'spacer': return '<div class="b sp ' + (['s', 'm', 'l'].includes(b.size) ? b.size : 'm') + '" aria-hidden="true"></div>';
    default: return '';
  }
}

// imageOk(url) says whether the background picture is one of ours; without it, no picture is used.
export function pageCss(theme, imageOk) {
  const t = cleanTheme(theme);
  const img = t.bgImg && imageOk && imageOk(t.bgImg) && /^[A-Za-z0-9%._~:\/?#&=+-]+$/.test(t.bgImg) ? t.bgImg : '';
  const n = parseInt(t.bg.slice(1), 16), a = { none: 0, light: 0.35, strong: 0.65 }[t.tint];
  const veil = 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  const fg = onColor(t.bg), light = fg === '#111111';
  const accent = t.accent || fg, onAccent = onColor(accent);
  const r = { square: '6px', round: '16px', pill: '999px' }[t.radius];
  const font = { sans: '"Suisse Intl", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', serif: 'Georgia, "Times New Roman", serif', mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace' }[t.font];
  const mute = light ? 'rgba(0,0,0,.6)' : 'rgba(255,255,255,.65)';
  const line = light ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.14)';
  const soft = light ? 'rgba(0,0,0,.06)' : 'rgba(255,255,255,.1)';
  const btnCss = {
    fill: 'background:' + accent + ';color:' + onAccent + ';',
    soft: 'background:' + soft + ';color:' + fg + ';',
    outline: 'background:transparent;color:' + fg + ';box-shadow:inset 0 0 0 1.5px ' + (t.accent || (light ? 'rgba(0,0,0,.8)' : 'rgba(255,255,255,.85)')) + ';',
  }[t.btn];
  return `@font-face{font-family:"Suisse Intl";src:url(/fonts/SuisseIntl-Regular.woff2) format("woff2");font-weight:400;font-display:swap}
@font-face{font-family:"Suisse Intl";src:url(/fonts/SuisseIntl-SemiBold.woff2) format("woff2");font-weight:600;font-display:swap}
*{box-sizing:border-box;margin:0;-webkit-tap-highlight-color:transparent}
html{background:${t.bg}}
${img ? `body::before{content:"";position:fixed;inset:0;z-index:-1;background:linear-gradient(${veil},${veil}),url("${img}") center/cover no-repeat}` : ''}
body{min-height:100vh;min-height:100dvh;background:${img ? 'transparent' : t.bg};color:${fg};font-family:${font};font-size:16px;line-height:1.45;-webkit-font-smoothing:antialiased;display:flex;flex-direction:column}
main{width:100%;max-width:480px;margin:0 auto;padding:48px 20px 28px;display:flex;flex-direction:column;gap:12px;text-align:${t.align};flex:1;overflow-wrap:anywhere;min-width:0}
a{color:inherit}
.profile{display:flex;flex-direction:column;align-items:${t.align === 'center' ? 'center' : 'flex-start'};gap:6px;margin-bottom:10px}
.av{width:104px;height:104px;border-radius:50%;object-fit:cover;margin-bottom:10px;background:${soft}}
.av.sq{border-radius:${t.radius === 'square' ? '8px' : '24px'}}
h1{font-size:26px;font-weight:600;letter-spacing:-.02em;line-height:1.15}
.sub{color:${mute};font-size:16px}
.bio{margin-top:6px;font-size:15px;color:${mute};max-width:400px}
h2{font-size:19px;font-weight:600;letter-spacing:-.01em;margin-top:14px}
.text{font-size:15px;color:${mute}}
.btn{display:flex;align-items:center;justify-content:${t.align === 'center' ? 'center' : 'flex-start'};gap:10px;min-height:56px;padding:10px 20px;border-radius:${r};${btnCss}text-decoration:none;font-weight:600;font-size:16px;transition:transform .15s,opacity .15s;position:relative}
.btn:active{transform:scale(.98);opacity:.85}
.btn .ic{width:20px;height:20px;flex:none}
.bt{display:flex;flex-direction:column;align-items:${t.align === 'center' ? 'center' : 'flex-start'};min-width:0}
.bt small{font-weight:400;font-size:13px;opacity:.7;margin-top:2px;overflow-wrap:anywhere}
.contact{display:flex;flex-wrap:wrap;gap:14px;justify-content:${t.align === 'center' ? 'center' : 'flex-start'};margin:6px 0}
.cico{width:60px;height:60px;border-radius:${t.radius === 'square' ? '14px' : '50%'};display:grid;place-items:center;${btnCss}text-decoration:none;transition:transform .15s,opacity .15s}.cico:active{transform:scale(.94);opacity:.85}.cico .ic{width:26px;height:26px}
.socials{display:flex;flex-wrap:wrap;gap:6px;justify-content:${t.align === 'center' ? 'center' : 'flex-start'};margin:4px 0}
.soc{width:48px;height:48px;border-radius:50%;display:grid;place-items:center;color:${fg};transition:background .15s}
.soc:hover{background:${soft}}.soc .ic{width:24px;height:24px}
.img img,.gallery img{display:block;width:100%;border-radius:${t.radius === 'pill' ? '22px' : r};object-fit:cover;background:${soft}}
.card{display:block;overflow:hidden;border-radius:${t.radius === 'pill' ? '22px' : r};background:${soft};color:${fg};text-decoration:none;transition:transform .15s,opacity .15s}.card:active{transform:scale(.98);opacity:.85}
.card img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover}.card>span:not(.ct){display:block;padding:14px 18px;font-weight:600;font-size:16px}
.ph{opacity:.45;pointer-events:none}.ph-box{display:grid;place-items:center;aspect-ratio:16/9;border-radius:${t.radius === 'pill' ? '22px' : r};background:${soft};color:${mute};font-size:14px}.ph-box.short{aspect-ratio:auto;height:120px}.ph-box.sq{aspect-ratio:1}
.ph-card .ph-box{border-radius:0}
.btn.has-th{padding-left:64px;padding-right:64px;min-height:64px}.btn .th{position:absolute;left:8px;top:50%;transform:translateY(-50%);width:48px;height:48px;object-fit:cover;border-radius:${t.radius === 'pill' ? '50%' : t.radius === 'square' ? '4px' : '10px'}}
.feat .ct{display:flex;align-items:center;gap:10px;justify-content:${t.align === 'center' ? 'center' : 'flex-start'};padding:16px 18px;font-weight:600}.feat .ct .ic{width:20px;height:20px;flex:none}.feat .bt small{font-weight:400;font-size:13px;opacity:.7;margin-top:2px}
.mnu{display:flex;flex-direction:column;text-align:left}.mnu h2{text-align:${t.align};margin:14px 0 4px}.mi{padding:12px 0;border-bottom:1px solid ${line}}.mi:last-child{border-bottom:0}.mn{display:flex;justify-content:space-between;align-items:baseline;gap:14px;font-weight:600}.mp{white-space:nowrap;font-variant-numeric:tabular-nums}.mi p{font-size:14px;color:${mute};margin-top:2px}
.gallery{display:grid;gap:8px}.gallery.g2{grid-template-columns:1fr 1fr}.gallery.g3{grid-template-columns:1fr 1fr 1fr}.gallery img{aspect-ratio:1}
.embed{border-radius:${t.radius === 'pill' ? '22px' : r};overflow:hidden;background:${soft}}
.embed iframe{display:block;width:100%;border:0}
.video iframe{aspect-ratio:16/9;height:auto}
.music iframe{height:152px}.music.tall iframe{height:352px}
.map{display:flex;flex-direction:column;gap:8px}
.map iframe{width:100%;height:200px;border:0;border-radius:${t.radius === 'pill' ? '22px' : r};background:${soft};filter:${light ? 'none' : 'grayscale(.2)'}}
hr{border:0;height:1px;background:${line};margin:10px 0;border-radius:2px}
.sp.s{height:8px}.sp.m{height:24px}.sp.l{height:56px}
.empty{color:${mute};text-align:center;padding:80px 0;font-size:15px}
footer{text-align:center;padding:8px 20px calc(12px + env(safe-area-inset-bottom));font-size:12px;color:${mute}}
footer a{text-decoration:none;font-weight:600;color:${fg};display:inline-block;padding:12px 2px}
footer svg{width:10px;height:13px;vertical-align:-2px;margin-right:4px}`;
}

const MARK = '<svg viewBox="330 280 362 462" fill="none" stroke="currentColor" stroke-width="40" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M513 298H412Q348 298 348 362V650"/><path d="M612 298Q675 306 675 368V660Q675 725 610 725H486Q420 725 420 660V572"/><path d="M420 452V428Q420 380 466 380H566Q602 380 602 418V600Q602 642 560 642H526Q494 642 494 612V510"/><rect x="456" y="478" width="70" height="56" rx="9" fill="currentColor" stroke="none"/></svg>';

// Editor preview only: a faint stand-in for a block that isn't filled in yet, so a fresh
// template still shows its layout. Never used on the public page.
function placeholder(b) {
  const box = (label, cls) => '<div class="b ph-box' + (cls ? ' ' + cls : '') + '"><span>' + label + '</span></div>';
  switch (b.type) {
    case 'link': {
      const t = '<span class="bt"><span>' + esc(str(b.label, 80) || 'Link button') + '</span>' + (b.sub ? '<small>' + esc(str(b.sub, 120)) + '</small>' : '') + '</span>';
      const ic = b.icon && b.icon !== 'none' && b.icon !== 'auto' && ICONS[b.icon] ? icon(b.icon) : '';
      return b.style === 'card' ? '<div class="b card feat ph"><div class="ph-box"><span>Picture</span></div><span class="ct">' + t + '</span></div>' : '<div class="b ph"><span class="btn">' + ic + t + '</span></div>';
    }
    case 'vcard': return '<div class="b ph"><span class="btn">' + icon('contact') + '<span class="bt"><span>' + esc(str(b.label, 60) || 'Save contact') + '</span></span></span></div>';
    case 'contact': return '<div class="b contact ph">' + ['phone', 'whatsapp', 'email', 'sms'].map((k) => '<span class="cico">' + icon(k) + '</span>').join('') + '</div>';
    case 'socials': {
      const nets = (Array.isArray(b.items) ? b.items : []).map((x) => x && x.net).filter((n) => SOCIALS[n]).slice(0, 16);
      return '<div class="b socials ph">' + (nets.length ? nets : ['instagram', 'linkedin', 'x']).map((n) => '<span class="soc">' + icon(n) + '</span>').join('') + '</div>';
    }
    case 'image': return box('Image');
    case 'imglink': return '<div class="b card ph-card"><div class="ph-box"><span>Image</span></div>' + (b.label ? '<span>' + esc(str(b.label, 80)) + '</span>' : '') + '</div>';
    case 'gallery': return '<div class="b gallery g3">' + '<div class="ph-box sq"></div>'.repeat(3) + '</div>';
    case 'video': return box('Video');
    case 'music': return box('Spotify', 'short');
    case 'map': return (b.embed !== false ? box('Map', 'short') : '') + '<div class="b ph"><span class="btn">' + icon('map') + '<span class="bt"><span>' + esc(str(b.label, 60) || 'Get directions') + '</span></span></span></div>';
    default: return '';
  }
}

export function pageBody(page, opts = {}) {
  const blocks = (Array.isArray(page.blocks) ? page.blocks : []).slice(0, MAX_BLOCKS);
  const html = blocks.map((b) => (b && BLOCK_TYPES[b.type] ? (block(b, page, opts) || (opts.preview ? placeholder(b) : '')) : '')).join('');
  return '<main>' + (html || '<p class="empty">' + (opts.preview ? 'Add a block to start your page.' : 'This page is empty.') + '</p>') + '</main>'
    + '<footer>' + MARK + 'Made with <a href="https://imprint.3ambuilds.com/?ref=page" data-b="imprint">imprint</a> · <a href="https://imprint.3ambuilds.com/?ref=page" data-b="imprint">Get your NFC card</a></footer>';
}

// Who the page is about, for the browser tab and link previews.
export function pageMeta(page) {
  const p = (page.blocks || []).find((b) => b && b.type === 'profile') || {};
  const t = (page.blocks || []).find((b) => b && b.type === 'text');
  return {
    title: str(p.name, 80) || page.slug || 'imprint',
    description: str(p.title || p.bio || (t && t.text) || 'On imprint', 200).replace(/\s+/g, ' '),
    image: p.photo || '',
  };
}

// The whole public page. opts.live adds the small visit/click counter.
export function renderPage(page, opts = {}) {
  const m = pageMeta(page);
  const url = 'https://' + PAGE_HOST + '/' + page.slug;
  const t = cleanTheme(page.theme);
  const beacon = opts.live ? `<script>(function(){var s=${JSON.stringify(page.slug)},k="iv-"+s,send=function(o){o.slug=s;try{navigator.sendBeacon("/.netlify/functions/page-hit",JSON.stringify(o))}catch(e){}};try{if(!sessionStorage.getItem(k)){sessionStorage.setItem(k,"1");send({kind:"view"})}}catch(e){send({kind:"view"})}document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("[data-b]");if(a)send({kind:"click",b:a.getAttribute("data-b")})},true)})()</script>` : '';
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
    + '<title>' + esc(m.title) + '</title><meta name="description" content="' + esc(m.description) + '">'
    + '<meta name="theme-color" content="' + t.bg + '"><link rel="canonical" href="' + esc(url) + '">'
    + '<meta property="og:type" content="profile"><meta property="og:title" content="' + esc(m.title) + '"><meta property="og:description" content="' + esc(m.description) + '"><meta property="og:url" content="' + esc(url) + '">'
    + (m.image && (opts.imageOk || (() => false))(m.image) ? '<meta property="og:image" content="' + esc(m.image) + '">' : '')
    + '<meta name="twitter:card" content="summary">'
    + '<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="preload" href="/fonts/SuisseIntl-Regular.woff2" as="font" type="font/woff2" crossorigin>'
    + '<style>' + pageCss(page.theme, opts.imageOk) + '</style></head><body>' + pageBody(page, opts) + beacon + '</body></html>';
}

// A contact card (.vcf) from a Save contact block.
export function vcard(b) {
  const v = (s) => String(s || '').replace(/[\r\n]+/g, ' ').replace(/([,;\\])/g, '\\$1').slice(0, 200);
  const name = String(b.name || '').trim();
  const parts = name.split(/\s+/);
  const last = parts.length > 1 ? parts.pop() : '';
  const out = ['BEGIN:VCARD', 'VERSION:3.0', 'N:' + v(last) + ';' + v(parts.join(' ')) + ';;;', 'FN:' + v(name || b.org || 'Contact')];
  if (b.org) out.push('ORG:' + v(b.org));
  if (b.title) out.push('TITLE:' + v(b.title));
  const tel = digits(b.phone); if (tel.replace(/\D/g, '').length >= 6) out.push('TEL;TYPE=CELL:' + (/^\d{10}$/.test(tel) ? '+91' + tel : tel));
  if (/@/.test(b.email || '')) out.push('EMAIL:' + v(String(b.email).trim()));
  const u = safeUrl(b.url); if (/^https?:/.test(u)) out.push('URL:' + u);
  if (b.address) out.push('ADR;TYPE=WORK:;;' + v(b.address) + ';;;;');
  out.push('END:VCARD');
  return out.join('\r\n') + '\r\n';
}
