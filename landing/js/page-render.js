// imprint pages: turns a page (theme + a list of blocks) into HTML.
// One file for both sides: the page function (backend/functions/page.mjs) uses it to serve
// tappy.fyi/<name>, and the editor (/editor/) uses it for the live preview, so they always match.
// Everything people type is escaped, links are limited to safe kinds (web, mail, phone, SMS), and videos,
// music and maps are rebuilt from an ID we pull out of the link, never embedded as given.

// Pages live on their own short address; the shop stays on imprint.3ambuilds.com.
export const PAGE_HOST = 'tappy.fyi';
// Pictures templates come with, served by the shop site (landing/media/pages/).
export const STOCK_HOST = 'https://imprint.3ambuilds.com', STOCK_PATH = '/media/pages/';
export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/; // 3–30: letters, numbers, hyphens (not at the ends)
// Names that are site sections, files or likely future ones.
export const RESERVED = new Set(('tappy about account admin api app apps assets auth blog cart checkout contact css dashboard docs '
  + 'download editor edit faq favicon fonts help home how-it-works imprint index js legal llms login logout m member members new news '
  + 'order orders p page pages pay payment privacy refunds register reset robots search settings shipping shop signin '
  + 'signup sitemap soumyaeow static status store support team terms user users vendor video videos www 3am 3ambuilds netlify').split(' '));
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

// Ionicons 7 (MIT), the set the site and app use. Threads, Spotify and Telegram
// aren't in Ionicons, so those three are Simple Icons (CC0) scaled to the same box.
const ICONS = {
  instagram: '<path d="M349.33 69.33a93.62 93.62 0 0193.34 93.34v186.66a93.62 93.62 0 01-93.34 93.34H162.67a93.62 93.62 0 01-93.34-93.34V162.67a93.62 93.62 0 0193.34-93.34h186.66m0-37.33H162.67C90.8 32 32 90.8 32 162.67v186.66C32 421.2 90.8 480 162.67 480h186.66C421.2 480 480 421.2 480 349.33V162.67C480 90.8 421.2 32 349.33 32z"/><path d="M377.33 162.67a28 28 0 1128-28 27.94 27.94 0 01-28 28zM256 181.33A74.67 74.67 0 11181.33 256 74.75 74.75 0 01256 181.33m0-37.33a112 112 0 10112 112 112 112 0 00-112-112z"/>',
  linkedin: '<path d="M444.17 32H70.28C49.85 32 32 46.7 32 66.89v374.72C32 461.91 49.85 480 70.28 480h373.78c20.54 0 35.94-18.21 35.94-38.39V66.89C480.12 46.7 464.6 32 444.17 32zm-273.3 373.43h-64.18V205.88h64.18zM141 175.54h-.46c-20.54 0-33.84-15.29-33.84-34.43 0-19.49 13.65-34.42 34.65-34.42s33.85 14.82 34.31 34.42c-.01 19.14-13.31 34.43-34.66 34.43zm264.43 229.89h-64.18V296.32c0-26.14-9.34-44-32.56-44-17.74 0-28.24 12-32.91 23.69-1.75 4.2-2.22 9.92-2.22 15.76v113.66h-64.18V205.88h64.18v27.77c9.34-13.3 23.93-32.44 57.88-32.44 42.13 0 74 27.77 74 87.64z"/>',
  x: '<g transform="translate(32 32) scale(28)"><path d="M9.333 6.929L14.546 1H13.31L8.783 6.147 5.169 1H1l5.466 7.783L1 15h1.235l4.779-5.436L10.83 15H15L9.333 6.929zM7.641 8.852l-.554-.776L2.68 1.911h1.898l3.557 4.977.552.776 4.623 6.47h-1.897L7.641 8.851z" fill="currentColor"/></g>',
  youtube: '<path d="M508.64 148.79c0-45-33.1-81.2-74-81.2C379.24 65 322.74 64 265 64h-18c-57.6 0-114.2 1-169.6 3.6C36.6 67.6 3.5 104 3.5 149 1 184.59-.06 220.19 0 255.79q-.15 53.4 3.4 106.9c0 45 33.1 81.5 73.9 81.5 58.2 2.7 117.9 3.9 178.6 3.8q91.2.3 178.6-3.8c40.9 0 74-36.5 74-81.5 2.4-35.7 3.5-71.3 3.4-107q.34-53.4-3.26-106.9zM207 353.89v-196.5l145 98.2z"/>',
  facebook: '<path d="M480 257.35c0-123.7-100.3-224-224-224s-224 100.3-224 224c0 111.8 81.9 204.47 189 221.29V322.12h-56.89v-64.77H221V208c0-56.13 33.45-87.16 84.61-87.16 24.51 0 50.15 4.38 50.15 4.38v55.13H327.5c-27.81 0-36.51 17.26-36.51 35v42h62.12l-9.92 64.77H291v156.54c107.1-16.81 189-109.48 189-221.31z" fill-rule="evenodd"/>',
  github: '<path d="M256 32C132.3 32 32 134.9 32 261.7c0 101.5 64.2 187.5 153.2 217.9a17.56 17.56 0 003.8.4c8.3 0 11.5-6.1 11.5-11.4 0-5.5-.2-19.9-.3-39.1a102.4 102.4 0 01-22.6 2.7c-43.1 0-52.9-33.5-52.9-33.5-10.2-26.5-24.9-33.6-24.9-33.6-19.5-13.7-.1-14.1 1.4-14.1h.1c22.5 2 34.3 23.8 34.3 23.8 11.2 19.6 26.2 25.1 39.6 25.1a63 63 0 0025.6-6c2-14.8 7.8-24.9 14.2-30.7-49.7-5.8-102-25.5-102-113.5 0-25.1 8.7-45.6 23-61.6-2.3-5.8-10-29.2 2.2-60.8a18.64 18.64 0 015-.5c8.1 0 26.4 3.1 56.6 24.1a208.21 208.21 0 01112.2 0c30.2-21 48.5-24.1 56.6-24.1a18.64 18.64 0 015 .5c12.2 31.6 4.5 55 2.2 60.8 14.3 16.1 23 36.6 23 61.6 0 88.2-52.4 107.6-102.3 113.3 8 7.1 15.2 21.1 15.2 42.5 0 30.7-.3 55.5-.3 63 0 5.4 3.1 11.5 11.4 11.5a19.35 19.35 0 004-.4C415.9 449.2 480 363.1 480 261.7 480 134.9 379.7 32 256 32z"/>',
  behance: '<path d="M344.1 233.6c-28.9 0-32.9 28.8-32.9 28.8h61.4s.4-28.8-28.5-28.8zM204.8 262.4h-54.4v50h51.7c7.8-.2 22.4-2.4 22.4-24.3 0-26-19.7-25.7-19.7-25.7z"/><path d="M256 32C132.3 32 32 132.3 32 256s100.3 224 224 224 224-100.3 224-224S379.7 32 256 32zm47.2 137.6h77.1v23h-77.1v-23zm-39 120.8c0 57-59.4 55.2-59.4 55.2h-97.2v-187h97.2c29.6 0 52.9 16.3 52.9 49.8S229.2 244 229.2 244c37.6 0 35 46.4 35 46.4zm144.2-3.1h-96.9c0 34.7 32.9 32.5 32.9 32.5 31.1 0 30-20.1 30-20.1h32.9c0 53.4-64 49.7-64 49.7-76.7 0-71.8-71.5-71.8-71.5s-.1-71.8 71.8-71.8c75.7.1 65.1 81.2 65.1 81.2z"/><path d="M218 211.3c0-19.4-13.2-19.4-13.2-19.4h-54.4v41.7h51c8.8 0 16.6-2.9 16.6-22.3z"/>',
  dribbble: '<path d="M256 32C132.33 32 32 132.33 32 256s100.33 224 224 224 224-100.22 224-224S379.67 32 256 32zm142.22 103.25a186.36 186.36 0 0144 108.38c-40.37-2.1-88.67-2.1-127.4 1.52-4.9-12.37-9.92-24.5-15.4-36.17 44.66-19.36 79.08-44.8 98.8-73.73zM256 69.33a185.81 185.81 0 01119.12 42.94c-20.3 25.66-52.15 48-91.82 64.86C261.6 137 236.63 102.47 210 75.28a187.51 187.51 0 0146-5.95zm-84.47 20.42c26.95 26.83 52.27 61 74.44 101C203.85 203.62 155.55 211 104 211c-9.8 0-19.36-.35-28.81-.94a186.78 186.78 0 0196.34-120.31zM69.68 247.13c10.62.47 21.35.7 32.2.59 58.8-.7 113.52-9.92 160.54-25q6.65 13.83 12.6 28.35a115.43 115.43 0 00-16.69 5c-64.28 27-114.91 70.51-142.33 123.13A186 186 0 0169.33 256c0-3 .12-5.95.35-8.87zM256 442.67a185.57 185.57 0 01-114.45-39.32c24.85-49.23 69.18-90 125.07-115.27 5.25-2.45 12.25-4.43 20.3-6.18q10 27.64 17.85 57.4A678 678 0 01322 430.42a185.06 185.06 0 01-66 12.25zm100.92-29.75a672.61 672.61 0 00-17.39-92.05c-4-15.17-8.51-29.87-13.41-44.22 36.63-3 80.5-2.57 115.38 0a186.5 186.5 0 01-84.58 136.27z"/>',
  threads: '<path transform="translate(32 32) scale(18.667)" d="M12.186 24h-.007c-3.581-.024-6.334-1.205-8.184-3.509C2.35 18.44 1.5 15.586 1.472 12.01v-.017c.03-3.579.879-6.43 2.525-8.482C5.845 1.205 8.6.024 12.18 0h.014c2.746.02 5.043.725 6.826 2.098 1.677 1.29 2.858 3.13 3.509 5.467l-2.04.569c-1.104-3.96-3.898-5.984-8.304-6.015-2.91.022-5.11.936-6.54 2.717C4.307 6.504 3.616 8.914 3.589 12c.027 3.086.718 5.496 2.057 7.164 1.43 1.783 3.631 2.698 6.54 2.717 2.623-.02 4.358-.631 5.8-2.045 1.647-1.613 1.618-3.593 1.09-4.798-.31-.71-.873-1.3-1.634-1.75-.192 1.352-.622 2.446-1.284 3.272-.886 1.102-2.14 1.704-3.73 1.79-1.202.065-2.361-.218-3.259-.801-1.063-.689-1.685-1.74-1.752-2.964-.065-1.19.408-2.285 1.33-3.082.88-.76 2.119-1.207 3.583-1.291a13.853 13.853 0 0 1 3.02.142c-.126-.742-.375-1.332-.75-1.757-.513-.586-1.308-.883-2.359-.89h-.029c-.844 0-1.992.232-2.721 1.32L7.734 7.847c.98-1.454 2.568-2.256 4.478-2.256h.044c3.194.02 5.097 1.975 5.287 5.388.108.046.216.094.321.142 1.49.7 2.58 1.761 3.154 3.07.797 1.82.871 4.79-1.548 7.158-1.85 1.81-4.094 2.628-7.277 2.65Zm1.003-11.69c-.242 0-.487.007-.739.021-1.836.103-2.98.946-2.916 2.143.067 1.256 1.452 1.839 2.784 1.767 1.224-.065 2.818-.543 3.086-3.71a10.5 10.5 0 0 0-2.215-.221z"/>',
  spotify: '<path transform="translate(32 32) scale(18.667)" d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/>',
  whatsapp: '<path d="M414.73 97.1A222.14 222.14 0 00256.94 32C134 32 33.92 131.58 33.87 254a220.61 220.61 0 0029.78 111L32 480l118.25-30.87a223.63 223.63 0 00106.6 27h.09c122.93 0 223-99.59 223.06-222A220.18 220.18 0 00414.73 97.1zM256.94 438.66h-.08a185.75 185.75 0 01-94.36-25.72l-6.77-4-70.17 18.32 18.73-68.09-4.41-7A183.46 183.46 0 0171.53 254c0-101.73 83.21-184.5 185.48-184.5a185 185 0 01185.33 184.64c-.04 101.74-83.21 184.52-185.4 184.52zm101.69-138.19c-5.57-2.78-33-16.2-38.08-18.05s-8.83-2.78-12.54 2.78-14.4 18-17.65 21.75-6.5 4.16-12.07 1.38-23.54-8.63-44.83-27.53c-16.57-14.71-27.75-32.87-31-38.42s-.35-8.56 2.44-11.32c2.51-2.49 5.57-6.48 8.36-9.72s3.72-5.56 5.57-9.26.93-6.94-.46-9.71-12.54-30.08-17.18-41.19c-4.53-10.82-9.12-9.35-12.54-9.52-3.25-.16-7-.2-10.69-.2a20.53 20.53 0 00-14.86 6.94c-5.11 5.56-19.51 19-19.51 46.28s20 53.68 22.76 57.38 39.3 59.73 95.21 83.76a323.11 323.11 0 0031.78 11.68c13.35 4.22 25.5 3.63 35.1 2.2 10.71-1.59 33-13.42 37.63-26.38s4.64-24.06 3.25-26.37-5.11-3.71-10.69-6.48z" fill-rule="evenodd"/>',
  telegram: '<path transform="translate(32 32) scale(18.667)" d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/>',
  email: '<rect x="48" y="96" width="416" height="320" rx="40" ry="40" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32" d="M112 160l144 112 144-112"/>',
  website: '<path d="M256 48C141.13 48 48 141.13 48 256s93.13 208 208 208 208-93.13 208-208S370.87 48 256 48z" fill="none" stroke="currentColor" stroke-miterlimit="10" stroke-width="32"/><path d="M256 48c-58.07 0-112.67 93.13-112.67 208S197.93 464 256 464s112.67-93.13 112.67-208S314.07 48 256 48z" fill="none" stroke="currentColor" stroke-miterlimit="10" stroke-width="32"/><path d="M117.33 117.33c38.24 27.15 86.38 43.34 138.67 43.34s100.43-16.19 138.67-43.34M394.67 394.67c-38.24-27.15-86.38-43.34-138.67-43.34s-100.43 16.19-138.67 43.34" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/><path fill="none" stroke="currentColor" stroke-miterlimit="10" stroke-width="32" d="M256 48v416M464 256H48"/>',
  phone: '<path d="M451 374c-15.88-16-54.34-39.35-73-48.76-24.3-12.24-26.3-13.24-45.4.95-12.74 9.47-21.21 17.93-36.12 14.75s-47.31-21.11-75.68-49.39-47.34-61.62-50.53-76.48 5.41-23.23 14.79-36c13.22-18 12.22-21 .92-45.3-8.81-18.9-32.84-57-48.9-72.8C119.9 44 119.9 47 108.83 51.6A160.15 160.15 0 0083 65.37C67 76 58.12 84.83 51.91 98.1s-9 44.38 23.07 102.64 54.57 88.05 101.14 134.49S258.5 406.64 310.85 436c64.76 36.27 89.6 29.2 102.91 23s22.18-15 32.83-31a159.09 159.09 0 0013.8-25.8C465 391.17 468 391.17 451 374z" fill="none" stroke="currentColor" stroke-miterlimit="10" stroke-width="32"/>',
  sms: '<path d="M87.49 380c1.19-4.38-1.44-10.47-3.95-14.86a44.86 44.86 0 00-2.54-3.8 199.81 199.81 0 01-33-110C47.65 139.09 140.73 48 255.83 48 356.21 48 440 117.54 459.58 209.85a199 199 0 014.42 41.64c0 112.41-89.49 204.93-204.59 204.93-18.3 0-43-4.6-56.47-8.37s-26.92-8.77-30.39-10.11a31.09 31.09 0 00-11.12-2.07 30.71 30.71 0 00-12.09 2.43l-67.83 24.48a16 16 0 01-4.67 1.22 9.6 9.6 0 01-9.57-9.74 15.85 15.85 0 01.6-3.29z" fill="none" stroke="currentColor" stroke-linecap="round" stroke-miterlimit="10" stroke-width="32"/>',
  contact: '<path d="M258.9 48C141.92 46.42 46.42 141.92 48 258.9c1.56 112.19 92.91 203.54 205.1 205.1 117 1.6 212.48-93.9 210.88-210.88C462.44 140.91 371.09 49.56 258.9 48zm126.42 327.25a4 4 0 01-6.14-.32 124.27 124.27 0 00-32.35-29.59C321.37 329 289.11 320 256 320s-65.37 9-90.83 25.34a124.24 124.24 0 00-32.35 29.58 4 4 0 01-6.14.32A175.32 175.32 0 0180 259c-1.63-97.31 78.22-178.76 175.57-179S432 158.81 432 256a175.32 175.32 0 01-46.68 119.25z"/><path d="M256 144c-19.72 0-37.55 7.39-50.22 20.82s-19 32-17.57 51.93C191.11 256 221.52 288 256 288s64.83-32 67.79-71.24c1.48-19.74-4.8-38.14-17.68-51.82C293.39 151.44 275.59 144 256 144z"/>',
  map: '<path d="M256 48c-79.5 0-144 61.39-144 137 0 87 96 224.87 131.25 272.49a15.77 15.77 0 0025.5 0C304 409.89 400 272.07 400 185c0-75.61-64.5-137-144-137z" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/><circle cx="256" cy="192" r="48" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/>',
  link: '<path d="M208 352h-64a96 96 0 010-192h64M304 160h64a96 96 0 010 192h-64M163.29 256h187.42" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="36"/>',
  calendar: '<rect fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="32" x="48" y="80" width="416" height="384" rx="48"/><circle cx="296" cy="232" r="24"/><circle cx="376" cy="232" r="24"/><circle cx="296" cy="312" r="24"/><circle cx="376" cy="312" r="24"/><circle cx="136" cy="312" r="24"/><circle cx="216" cy="312" r="24"/><circle cx="136" cy="392" r="24"/><circle cx="216" cy="392" r="24"/><circle cx="296" cy="392" r="24"/><path fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="32" stroke-linecap="round" d="M128 48v32M384 48v32"/><path fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="32" d="M464 160H48"/>',
  bag: '<path d="M80 176a16 16 0 00-16 16v216c0 30.24 25.76 56 56 56h272c30.24 0 56-24.51 56-54.75V192a16 16 0 00-16-16zM160 176v-32a96 96 0 0196-96h0a96 96 0 0196 96v32" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/><path d="M160 224v16a96 96 0 0096 96h0a96 96 0 0096-96v-16" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/>',
  file: '<path d="M416 221.25V416a48 48 0 01-48 48H144a48 48 0 01-48-48V96a48 48 0 0148-48h98.75a32 32 0 0122.62 9.37l141.26 141.26a32 32 0 019.37 22.62z" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="32"/><path d="M256 56v120a32 32 0 0032 32h120M176 288h160M176 368h160" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/>',
  play: '<path d="M448 256c0-106-86-192-192-192S64 150 64 256s86 192 192 192 192-86 192-192z" fill="none" stroke="currentColor" stroke-miterlimit="10" stroke-width="32"/><path d="M216.32 334.44l114.45-69.14a10.89 10.89 0 000-18.6l-114.45-69.14a10.78 10.78 0 00-16.32 9.31v138.26a10.78 10.78 0 0016.32 9.31z"/>',
  star: '<path d="M480 208H308L256 48l-52 160H32l140 96-54 160 138-100 138 100-54-160z" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="32"/>',
  heart: '<path d="M352.92 80C288 80 256 144 256 144s-32-64-96.92-64c-52.76 0-94.54 44.14-95.08 96.81-1.1 109.33 86.73 187.08 183 252.42a16 16 0 0018 0c96.26-65.34 184.09-143.09 183-252.42-.54-52.67-42.32-96.81-95.08-96.81z" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/>',
  go: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="48" d="M112 244l144-144 144 144M256 120v292"/>', // drawn rotated 45° as ↗ on link buttons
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
export const icon = (n, cls = 'ic') => '<svg class="' + cls + '" viewBox="0 0 512 512" fill="currentColor" aria-hidden="true">' + (ICONS[n] || ICONS.link) + '</svg>';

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
// A link button's own icon tile colours (optional). With only a background, the icon picks black or white to stay readable.
const tileStyle = (b) => {
  const bg = hex(b.tileBg, ''), fg = hex(b.tileFg, '') || (bg ? onColor(bg) : '');
  return bg || fg ? ' style="' + (bg ? 'background:' + bg + ';' : '') + (fg ? 'color:' + fg : '') + '"' : '';
};

export const BG_PRESETS = ['#000000', '#ffffff', '#f3eee6'];
export const DEFAULT_THEME = { bg: '#000000', accent: '', btn: 'fill', radius: 'round', font: 'modern', align: 'center' };
// The same six fonts as the card designer. body: the whole page; head: names and headings (Bold only changes those).
const SUISSE = '"Suisse Intl", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
// adjust: scales a font whose letters run small next to Suisse Intl at the same font-size (size-adjust), so text sizes match across fonts
const FACE = (fam, file, w, adjust) => '@font-face{font-family:"' + fam + '";src:url(/fonts/' + file + ') format("woff2");font-weight:' + w + ';font-display:swap' + (adjust ? ';size-adjust:' + adjust + '%' : '') + '}';
export const PAGE_FONTS = {
  modern: { name: 'Modern', body: SUISSE },
  classic: { name: 'Classic', body: '"Instrument Serif", Georgia, serif', face: FACE('Instrument Serif', 'InstrumentSerif-Regular.woff2', 400, 114), headWeight: 400 },
  elegant: { name: 'Elegant', body: '"Cormorant Garamond", Georgia, serif', face: FACE('Cormorant Garamond', 'CormorantGaramond-VF.woff2', '500 600', 124), bodyWeight: 500 },
  mono: { name: 'Mono', body: '"JetBrains Mono", ui-monospace, Menlo, monospace', face: FACE('JetBrains Mono', 'JetBrainsMono-VF.woff2', '400 600') },
  bold: { name: 'Bold', body: SUISSE, head: '"Archivo Black", ' + SUISSE, face: FACE('Archivo Black', 'ArchivoBlack-Regular.woff2', 400), headWeight: 400 },
  friendly: { name: 'Friendly', body: '"Nunito", ' + SUISSE, face: FACE('Nunito', 'Nunito-VF.woff2', '600 800'), bodyWeight: 600, headWeight: 800 },
  // more fonts (OFL). Script fonts (handwritten, script) only style names and headings: body text stays readable.
  inter: { name: 'Neutral', body: '"Inter", ' + SUISSE, face: FACE('Inter', 'Inter-VF.woff2', '400 700') },
  allo: { name: 'Allo', body: '"Allo", ' + SUISSE, face: FACE('Allo', 'Allo-VF.woff2', '400 800') },
  jakarta: { name: 'Startup', body: '"Plus Jakarta Sans", ' + SUISSE, face: FACE('Plus Jakarta Sans', 'PlusJakartaSans-VF.woff2', '400 800'), headWeight: 700 },
  fraunces: { name: 'Editorial', body: '"Fraunces", Georgia, serif', face: FACE('Fraunces', 'Fraunces-VF.woff2', '400 700', 105) },
  newsreader: { name: 'Literary', body: '"Newsreader", Georgia, serif', face: FACE('Newsreader', 'Newsreader-VF.woff2', '400 700', 113) },
  bodoni: { name: 'Fashion', body: '"Bodoni Moda", Georgia, serif', face: FACE('Bodoni Moda', 'BodoniModa-VF.woff2', '400 700', 108) },
  playfair: { name: 'Luxury', body: '"Playfair Display", Georgia, serif', face: FACE('Playfair Display', 'PlayfairDisplay-VF.woff2', '400 800') },
  caslon: { name: 'Heritage', body: '"Libre Caslon Text", Georgia, serif', face: FACE('Libre Caslon Text', 'LibreCaslonText-400.woff2', '400') + FACE('Libre Caslon Text', 'LibreCaslonText-700.woff2', '700'), headWeight: 700 },
  cinzel: { name: 'Engraved', body: '"Cinzel", Georgia, serif', face: FACE('Cinzel', 'Cinzel-VF.woff2', '400 700') },
  marcellus: { name: 'Carved', body: '"Marcellus", Georgia, serif', face: FACE('Marcellus', 'Marcellus-Regular.woff2', '400'), headWeight: 400 },
  syne: { name: 'Creative', body: '"Syne", ' + SUISSE, face: FACE('Syne', 'Syne-VF.woff2', '400 800'), headWeight: 700 },
  bricolage: { name: 'Quirky', body: '"Bricolage Grotesque", ' + SUISSE, face: FACE('Bricolage Grotesque', 'BricolageGrotesque-VF.woff2', '400 800'), headWeight: 700 },
  caveat: { name: 'Handwritten', body: SUISSE, head: '"Caveat", cursive', face: FACE('Caveat', 'Caveat-VF.woff2', '400 700', 120), headWeight: 700 },
  pinyon: { name: 'Script', body: SUISSE, head: '"Pinyon Script", cursive', face: FACE('Pinyon Script', 'PinyonScript-Regular.woff2', '400', 125), headWeight: 400 },
};
const OLD_FONTS = { sans: 'modern', serif: 'classic' }; // pages saved before there were six
export function cleanTheme(t) {
  t = t || {};
  return {
    bg: hex(t.bg, DEFAULT_THEME.bg),
    accent: hex(t.accent, ''),
    btn: ['fill', 'soft', 'outline'].includes(t.btn) ? t.btn : 'fill',
    radius: ['sharp', 'square', 'round', 'pill'].includes(t.radius) ? t.radius : 'round',
    font: PAGE_FONTS[OLD_FONTS[t.font] || t.font] ? OLD_FONTS[t.font] || t.font : 'modern',
    align: ['center', 'left', 'right'].includes(t.align) ? t.align : 'center',
  };
}

/* ---------- blocks ---------- */
export const BLOCK_TYPES = {
  profile: { name: 'Profile', hint: 'Photo, name, title and a short bio', make: () => ({ photo: '', name: '', nameFont: '', title: '', titleFont: '', bio: '', bioFont: '', shape: 'circle', size: 's' }) },
  link: { name: 'Link button', hint: 'A button to any website', make: () => ({ label: '', url: '', sub: '', icon: 'auto', pic: '', style: 'row' }) },
  product: { name: 'Product card', hint: 'A product with a picture, price and a button', make: () => ({ src: '', name: '', sub: '', price: '', desc: '', btn: 'Buy now', url: '' }) },
  menu: { name: 'Menu', hint: 'Items with prices', make: () => ({ title: '', items: [{ name: '', price: '', note: '' }] }) },
  experience: { name: 'Experience', hint: 'Roles, where and when', make: () => ({ title: 'Experience', items: [{ role: '', org: '', years: '', note: '' }] }) },
  socials: { name: 'Social icons', hint: 'Instagram, LinkedIn, X and more', make: () => ({ items: [{ net: 'instagram', value: '' }] }) },
  contact: { name: 'Contact buttons', hint: 'Call, WhatsApp, email and message buttons', make: () => ({ phone: '', whatsapp: '', email: '', sms: '' }) },
  vcard: { name: 'Contact card', hint: 'Adds you to their phone’s contacts', make: () => ({ label: 'Save contact', name: '', org: '', title: '', phone: '', email: '', url: '', address: '' }) },
  heading: { name: 'Heading', hint: 'A section title', make: () => ({ text: '', font: '', size: 'm', bold: true, italic: false, underline: false, strike: false, caps: 'normal', spacing: 'normal', align: '', color: '' }) },
  text: { name: 'Text', hint: 'A paragraph', make: () => ({ text: '', font: '', size: 'm', bold: false, italic: false, underline: false, strike: false, align: '', color: '' }) },
  image: { name: 'Image', hint: 'A photo, optionally linked', make: () => ({ src: '', alt: '', link: '' }) },
  imglink: { name: 'Image link', hint: 'A picture that opens a link', make: () => ({ src: '', url: '', label: '' }) },
  gallery: { name: 'Gallery', hint: 'Several photos in a grid', make: () => ({ images: [], layout: 'grid', cols: 'auto' }) },
  slider: { name: 'Image slider', hint: 'Photos to swipe through, one at a time', make: () => ({ images: [], size: 'm', shape: 'square' }) },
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

// Image slider: photos in a row that snap one at a time. Square and round photos sit in the middle with the ones
// before and after peeking in at the sides; a banner fills the width. Size: how wide a square or round photo is
// (small, medium, large), or a banner's height (3:1, 16:9, 4:3). With two or more photos, arrows and dots go under it;
// /js/slider.js makes them work (the photos swipe without it).
const SL_ARROW = (d) => '<svg viewBox="0 0 512 512" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="48" d="' + (d === 'prev' ? 'M328 112L184 256l144 144' : 'M184 112l144 144-144 144') + '"/></svg>';
function sliderHtml(b, items) {
  const shape = ['square', 'circle', 'banner'].includes(b.shape) ? b.shape : 'square', size = ['s', 'm', 'l'].includes(b.size) ? b.size : 'm';
  const n = items.length;
  return '<div class="b slider sl-' + shape + ' sl-' + size + '" data-slider><div class="sl-track" tabindex="0" role="group" aria-label="Photos' + (n > 1 ? ', ' + n + ' of them' : '') + '">'
    + items.map((x) => '<div class="sl-item">' + x + '</div>').join('') + '</div>'
    + (n > 1 ? '<div class="sl-nav"><button class="sl-arrow" type="button" data-sl="prev" aria-label="Previous photo" disabled>' + SL_ARROW('prev') + '</button><div class="sl-dots">'
      + items.map((_, i) => '<button type="button" data-sl-go="' + i + '" aria-label="Photo ' + (i + 1) + ' of ' + n + '"' + (i ? '' : ' aria-current="true"') + '></button>').join('')
      + '</div><button class="sl-arrow" type="button" data-sl="next" aria-label="Next photo">' + SL_ARROW('next') + '</button></div>' : '') + '</div>';
}

// opts.imageOk(url) says whether an image address is one of ours (uploaded through the editor).
function block(b, page, opts) {
  const ok = opts.imageOk || (() => false);
  switch (b.type) {
    case 'profile': {
      // photo size: small (default, 104px), medium 144px, large 192px. Shape: round, square, or banner, a full-width landscape picture
      // whose size sets its height: small 3:1, medium 16:9, large 4:3
      const banner = b.shape === 'banner' || b.size === 'banner', size = ['m', 'l'].includes(b.size) ? ' ' + b.size : '';
      const photo = !ok(b.photo) ? '' : banner ? '<img class="av banner' + size + '" src="' + esc(b.photo) + '" alt="" width="1200" height="675">'
        : '<img class="av' + (b.shape === 'square' ? ' sq' : '') + size + '" src="' + esc(b.photo) + '" alt="" width="104" height="104">';
      if (!photo && !b.name && !b.title && !b.bio) return '';
      // each line can have its own font (nameFont, titleFont, bioFont); empty = the page font
      const [fn, sn] = fieldFont(b.nameFont, true), [ft, stt] = fieldFont(b.titleFont), [fb, sb] = fieldFont(b.bioFont);
      return [...new Set([fn, ft, fb])].join('') + '<header class="b profile">' + photo + (b.name ? '<h1' + sn + '>' + esc(str(b.name, 80)) + '</h1>' : '')
        + (b.title ? '<p class="sub"' + stt + '>' + esc(str(b.title, 120)) + '</p>' : '') + (b.bio ? '<p class="bio"' + sb + '>' + lines(str(b.bio, 600)) + '</p>' : '') + '</header>';
    }
    case 'link': {
      const u = safeUrl(b.url);
      if (!u) return '';
      const label = str(b.label, 80) || prettyUrl(u), sub = str(b.sub, 120), pic = ok(b.pic) ? b.pic : '';
      const ic = !b.icon || b.icon === 'none' ? '' : b.icon === 'auto' ? autoIcon(u) : ICONS[b.icon] ? b.icon : '';
      const ext = /^https?:/i.test(u) ? ' target="_blank" rel="noopener nofollow"' : '';
      const text = '<span class="bt"><span>' + esc(label) + '</span>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>';
      if (b.style === 'card') {
        // Picture on top, or the icon centred on a banner in the icon background colour; then the title row with an arrow.
        const top = pic ? '<img src="' + esc(pic) + '" alt="" loading="lazy">' : ic ? '<span class="cb"' + tileStyle(b) + '>' + icon(ic) + '</span>' : '';
        return '<a class="b card feat" href="' + esc(u) + '" data-b="' + esc(b.id) + '"' + ext + '>' + top
          + '<span class="ct">' + text + icon('go', 'ic go') + '</span></a>';
      }
      // A left-aligned row: picture or icon in a tile, the label, and an arrow.
      const tile = pic ? '<span class="tile"><img src="' + esc(pic) + '" alt="" loading="lazy"></span>' : ic ? '<span class="tile"' + tileStyle(b) + '>' + icon(ic) + '</span>' : '';
      return '<div class="b"><a class="btn row' + (tile ? '' : ' bare') + '" href="' + esc(u) + '" data-b="' + esc(b.id) + '"' + ext + '>'
        + tile + text + icon('go', 'ic go') + '</a></div>';
    }
    case 'experience': {
      // a titled list of roles: role and years on one line, the organisation under it, then an optional note
      const items = (Array.isArray(b.items) ? b.items : []).filter((x) => x && (x.role || x.org)).slice(0, 40);
      if (!items.length) return '';
      return '<section class="b exp">' + (b.title ? '<h2>' + esc(str(b.title, 80)) + '</h2>' : '') + items.map((x) => '<div class="xi"><div class="xr"><span class="xt">' + esc(str(x.role || x.org, 80)) + '</span>'
        + (x.years ? '<span class="xy">' + esc(str(x.years, 40)) + '</span>' : '') + '</div>' + (x.role && x.org ? '<p class="xo">' + esc(str(x.org, 80)) + '</p>' : '')
        + (x.note ? '<p class="xn">' + lines(str(x.note, 400)) + '</p>' : '') + '</div>').join('') + '</section>';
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
    case 'heading': {
      if (!b.text) return '';
      const [face, st] = textStyle(b, true);
      return face + '<h2 class="b"' + st + '>' + esc(str(b.text, 120)) + '</h2>';
    }
    case 'text': {
      if (!b.text) return '';
      const [face, st] = textStyle(b, false);
      return face + '<p class="b text"' + st + '>' + lines(str(b.text, 2000)) + '</p>';
    }
    case 'image': {
      if (!ok(b.src)) return '';
      // shape: original (as uploaded), rect (4:3 landscape) or square, cropped to fill; caption under it
      const shape = b.shape === 'rect' || b.shape === 'square' ? ' ' + b.shape : '';
      const img = '<img src="' + esc(b.src) + '" alt="' + esc(str(b.alt, 200)) + '" loading="lazy">';
      const u = safeUrl(b.link), cap = str(b.caption, 200), ca = ['left', 'center', 'right'].includes(b.capAlign) ? ' style="text-align:' + b.capAlign + '"' : '';
      return '<figure class="b img' + shape + '">' + (u ? '<a href="' + esc(u) + '" data-b="' + esc(b.id) + '" target="_blank" rel="noopener nofollow">' + img + '</a>' : img)
        + (cap ? '<figcaption' + ca + '>' + esc(cap) + '</figcaption>' : '') + '</figure>';
    }
    case 'product': {
      const name = str(b.name, 80), pic = ok(b.src) ? b.src : '';
      if (!name && !pic) return '';
      const sub = str(b.sub, 120), price = str(b.price, 40), desc = str(b.desc, 600), u = safeUrl(b.url), label = str(b.btn, 40) || 'Buy now';
      const ext = u && /^https?:/i.test(u) ? ' target="_blank" rel="noopener nofollow"' : '';
      return '<section class="b prod' + (pic ? '' : ' no-img') + '"><div class="pt">' + (name ? '<h3>' + esc(name) + '</h3>' : '') + (sub ? '<p class="ps">' + esc(sub) + '</p>' : '')
        + (price ? '<p class="pp">' + esc(price) + '</p>' : '') + (desc ? '<p class="pd">' + esc(desc) + '</p>' : '')
        + (u ? '<a class="btn pb" href="' + esc(u) + '" data-b="' + esc(b.id) + '"' + ext + '>' + esc(label) + '</a>' : '') + '</div>' // the button only shows once it has a link, in the preview too
        + (pic ? '<img src="' + esc(pic) + '" alt="' + esc(name) + '" loading="lazy">' : '') + '</section>';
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
      // Grid: equal square tiles.
      // Masonry: a grid of squares where a tall photo takes two squares stacked and a wide one two side by side
      // (from the photo's saved size), gaps filled in. With 1 column, photos keep their own shape.
      // Columns: 1–3, or auto (grid: up to 3, by photo count; masonry: 2).
      const mas = b.layout === 'masonry';
      const cols = ['1', '2', '3'].includes(String(b.cols)) ? +b.cols : mas ? Math.min(imgs.length, 2) : Math.min(imgs.length, 3);
      const span = (x) => {
        const r = x.w > 0 && x.h > 0 ? x.w / x.h : 1;
        return !mas || cols < 2 ? '' : r < 0.8 ? ' class="tall"' : r > 1.3 ? ' class="wide"' : '';
      };
      const cls = (mas ? 'mas c' : 'g') + cols;
      const grid = '<div class="gallery ' + cls + '">' + imgs.map((x) => '<img' + span(x) + ' src="' + esc(x.src) + '" alt="' + esc(str(x.alt, 200)) + '" loading="lazy">').join('') + '</div>';
      return mas ? '<div class="b galw">' + grid + '</div>' : grid.replace('<div class="gallery', '<div class="b gallery');
    }
    case 'slider': {
      const imgs = (Array.isArray(b.images) ? b.images : []).filter((x) => ok(x && x.src)).slice(0, 12);
      if (!imgs.length) return '';
      return sliderHtml(b, imgs.map((x, i) => '<img src="' + esc(x.src) + '" alt="' + esc(str(x.alt, 200)) + '"' + (i > 2 ? ' loading="lazy"' : '') + ' draggable="false">'));
    }
    case 'video': {
      let src = videoEmbed(b.url);
      // Autoplay: browsers only allow it muted, so it starts silent and the visitor taps for sound.
      if (src && b.autoplay === true) src += /vimeo/.test(src) ? '?autoplay=1&muted=1&playsinline=1' : '?autoplay=1&mute=1&playsinline=1';
      return src ? '<div class="b embed video"><iframe src="' + esc(src) + '" title="Video" loading="lazy" allow="autoplay; accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>' : '';
    }
    case 'music': {
      const m = musicEmbed(b.url);
      // size: s = Spotify's compact 80px player, m = 152px, l = 352px. Unset: 152 for songs, 352 for albums/playlists.
      const msz = ['s', 'm', 'l'].includes(b.size) ? b.size : m.tall ? 'l' : 'm';
      return m ? '<div class="b embed music ms-' + msz + '"><iframe src="' + esc(m.src) + '" title="Spotify" loading="lazy" allow="encrypted-media; fullscreen"></iframe></div>' : '';
    }
    case 'map': {
      const a = str(b.address, 300).trim();
      if (!a) return '';
      const q = encodeURIComponent(a);
      return '<div class="b map">' + (b.embed !== false ? '<iframe src="https://www.google.com/maps?q=' + q + '&amp;output=embed" title="Map" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>' : '')
        + btn(b, 'https://www.google.com/maps/search/?api=1&query=' + q, str(b.label, 80) || 'Get directions', '', 'map') + '</div>'; // just the button text, no address under it
    }
    case 'divider': {
      const h = { thin: 1, medium: 2, thick: 4 }[b.size] || 1, c = hex(b.color, '');
      return '<hr class="b"' + (h > 1 || c ? ' style="' + (h > 1 ? 'height:' + h + 'px;' : '') + (c ? 'background:' + c : '') + '"' : '') + '>';
    }
    case 'spacer': return '<div class="b sp ' + (['s', 'm', 'l'].includes(b.size) ? b.size : 'm') + '" aria-hidden="true"></div>';
    default: return '';
  }
}

// The colours a theme works out to, for pages built on top of these blocks (tappy.fyi/order uses them for its menu).
export function pageVars(theme) {
  const t = cleanTheme(theme);
  const fg = onColor(t.bg), light = fg === '#111111';
  const accent = t.accent || fg;
  return {
    t, fg, light, accent, onAccent: onColor(accent),
    r: { sharp: '0', square: '6px', round: '16px', pill: '999px' }[t.radius],
    mute: light ? 'rgba(0,0,0,.6)' : 'rgba(255,255,255,.65)',
    line: light ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.14)',
    soft: light ? 'rgba(0,0,0,.06)' : 'rgba(255,255,255,.1)',
  };
}

export function pageCss(theme) {
  const { t, fg, light, accent, onAccent, r } = pageVars(theme);
  const F = PAGE_FONTS[t.font], font = F.body;
  // Type scale for blocks: 17px main text and buttons, 15px secondary text (bio, notes, captions), 13px small print.
  // Headings sit above it (name 26px, section titles 19px); the Text and Heading blocks' own Size option can override.
  const flex = t.align === 'center' ? 'center' : t.align === 'right' ? 'flex-end' : 'flex-start'; // page alignment for flex rows
  const { mute, line, soft } = pageVars(theme);
  // outline (not box-shadow) so it paints over pictures and coloured areas inside the card
  const ring = 'outline:1.5px solid ' + (t.accent || (light ? 'rgba(0,0,0,.8)' : 'rgba(255,255,255,.85)')) + ';outline-offset:-1.5px;';
  const btnCss = {
    fill: 'background:' + accent + ';color:' + onAccent + ';',
    soft: 'background:' + soft + ';color:' + fg + ';',
    outline: 'background:transparent;color:' + fg + ';' + ring,
  }[t.btn];
  // cards (image, product, map) follow the button style: outlined when buttons are outlined
  const boxCss = t.btn === 'outline' ? 'background:transparent;' + ring : 'background:' + soft + ';';
  return `@font-face{font-family:"Suisse Intl";src:url(/fonts/SuisseIntl-Regular.woff2) format("woff2");font-weight:400;font-display:swap}
@font-face{font-family:"Suisse Intl";src:url(/fonts/SuisseIntl-Medium.woff2) format("woff2");font-weight:500;font-display:swap}
@font-face{font-family:"Suisse Intl";src:url(/fonts/SuisseIntl-SemiBold.woff2) format("woff2");font-weight:600;font-display:swap}
${F.face || ''}
*{box-sizing:border-box;margin:0;-webkit-tap-highlight-color:transparent}
html{background:${t.bg}}
body{min-height:100vh;min-height:100dvh;background:${t.bg};color:${fg};font-family:${font};font-size:17px;line-height:1.35;-webkit-font-smoothing:antialiased;display:flex;flex-direction:column}
main{width:100%;max-width:480px;margin:0 auto;padding:48px 20px 28px;display:flex;flex-direction:column;gap:12px;text-align:${t.align};flex:1;overflow-wrap:anywhere;min-width:0}
a{color:inherit}
.profile{display:flex;flex-direction:column;align-items:${flex};gap:6px;margin-bottom:10px}
.av{width:104px;height:104px;border-radius:50%;object-fit:cover;margin-bottom:10px;background:${soft}}
.av.m{width:144px;height:144px}.av.l{width:192px;height:192px}
.av.banner{width:100%;height:auto;aspect-ratio:3/1;margin-bottom:14px;border-radius:${t.radius === 'sharp' ? '0' : t.radius === 'square' ? '8px' : '20px'}}
.av.banner.m{aspect-ratio:16/9}.av.banner.l{aspect-ratio:4/3}.av.sq{border-radius:${t.radius === 'sharp' ? '0' : t.radius === 'square' ? '8px' : '23%'}}
h1{font-size:26px;font-weight:600;letter-spacing:-.02em;line-height:1.15}
.sub{color:${mute};font-size:17px}
.bio{margin-top:6px;font-size:15px;color:${mute};max-width:400px}
h2{font-size:19px;font-weight:600;letter-spacing:-.01em;line-height:1.2;margin-top:14px}
.text{font-size:15px;color:${mute}}
.btn{display:flex;align-items:center;justify-content:${flex};gap:10px;min-height:56px;padding:10px 20px;border-radius:${r};${btnCss}text-decoration:none;font-weight:500;font-size:17px;transition:transform .15s,opacity .15s;position:relative}
.btn:active{transform:scale(.98);opacity:.85}
.prod{display:grid;grid-template-columns:38% minmax(0,1fr);border-radius:${t.radius === 'pill' ? '22px' : r};${boxCss}overflow:hidden;text-align:left}.prod.no-img{grid-template-columns:1fr}
.prod .pt{padding:16px 16px 18px;display:flex;flex-direction:column;gap:2px;min-width:0}.prod h3{font-size:17px;font-weight:600;line-height:1.2}.prod .ps{font-size:15px;color:${mute}}
.prod .pp{font-size:17px;font-weight:600;margin-top:4px}.prod .pd{font-size:15px;color:${mute};margin-top:4px;white-space:pre-line}
.prod .pb{min-height:40px;padding:8px 16px;font-size:15px;align-self:flex-start;justify-content:center;margin-top:10px}
.prod img{width:100%;height:100%;min-height:150px;object-fit:cover;display:block;grid-column:1;grid-row:1}.prod .pt{grid-column:2;grid-row:1}.prod.no-img .pt{grid-column:1}.prod .ph-box{grid-column:1;grid-row:1}
.btn .ic{width:20px;height:20px;flex:none}
.bt{display:flex;flex-direction:column;align-items:${flex};min-width:0}
.bt small{font-weight:400;font-size:13px;opacity:.7;margin-top:2px;overflow-wrap:anywhere}
.contact{display:flex;flex-wrap:wrap;gap:14px;justify-content:${flex};margin:6px 0}
.cico{width:60px;height:60px;border-radius:${t.radius === 'sharp' ? '0' : t.radius === 'square' ? '14px' : '50%'};display:grid;place-items:center;${btnCss}text-decoration:none;transition:transform .15s,opacity .15s}.cico:active{transform:scale(.94);opacity:.85}.cico .ic{width:26px;height:26px}
.socials{display:flex;flex-wrap:wrap;gap:8px;justify-content:${flex};margin:4px 0}
.soc{width:56px;height:56px;border-radius:50%;display:grid;place-items:center;color:${fg};transition:background .15s}
.soc:hover{background:${soft}}.soc .ic{width:30px;height:30px}
.img img,.gallery img{display:block;width:100%;border-radius:${t.radius === 'pill' ? '22px' : r};object-fit:cover;background:${soft}}.img.rect img{aspect-ratio:4/3;object-fit:cover}.img.square img{aspect-ratio:1;object-fit:cover}.img figcaption{font-size:15px;color:${mute};margin-top:8px;text-align:${t.align}}
.card{display:block;overflow:hidden;border-radius:${t.radius === 'pill' ? '22px' : r};${boxCss}color:${fg};text-decoration:none;transition:transform .15s,opacity .15s}.card:active{transform:scale(.98);opacity:.85}
.card img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover}.card>span:not(.ct):not(.cb){display:block;padding:14px 18px;font-weight:500;font-size:17px}
.ph{opacity:.45;pointer-events:none}.ph-box{display:grid;place-items:center;aspect-ratio:16/9;border-radius:${t.radius === 'pill' ? '22px' : r};background:${soft};color:${mute};font-size:13px}.ph-box.short{aspect-ratio:auto;height:120px}.ph-box.sq{aspect-ratio:1}
.ph-card .ph-box{border-radius:0}
.prod .ph-box{aspect-ratio:auto;border-radius:0;min-height:150px}
.btn.row{justify-content:flex-start;text-align:left;gap:14px;min-height:64px;padding:10px 18px 10px 10px}.btn.row.bare{padding-left:20px}.btn.row .bt{flex:1;align-items:flex-start;font-weight:500}.tile{width:44px;height:44px;flex:none;display:grid;place-items:center;border-radius:${t.radius === 'pill' ? '50%' : t.radius === 'sharp' ? '0' : t.radius === 'square' ? '4px' : '10px'};background:color-mix(in srgb,currentColor 8%,transparent);overflow:hidden}.tile img{width:100%;height:100%;object-fit:cover}.btn .ic.go{width:18px;height:18px;opacity:.6;transform:rotate(45deg)}
.feat{${btnCss}}.feat .cb{display:grid;place-items:center;height:132px;background:color-mix(in srgb,currentColor 6%,transparent)}.feat .cb .ic{width:36px;height:36px}.feat .ct{display:flex;align-items:center;gap:12px;justify-content:flex-start;text-align:left;padding:16px 18px;font-weight:500}.feat .ct .bt{flex:1;align-items:flex-start}.feat .ct .ic.go{width:18px;height:18px;flex:none;opacity:.6;transform:rotate(45deg)}.feat .bt small{font-weight:400;font-size:13px;opacity:.7;margin-top:2px}
.exp{display:flex;flex-direction:column;text-align:left}.exp h2{text-align:${t.align};margin:14px 0 4px}.xi{padding:12px 0;border-bottom:1px solid ${line}}.xi:last-child{border-bottom:0}.xr{display:flex;justify-content:space-between;align-items:baseline;gap:14px}.xt{font-weight:500}.xy{font-size:15px;color:${mute};white-space:nowrap;font-variant-numeric:tabular-nums}.xo{font-size:15px;color:${mute};margin-top:2px}.xn{font-size:15px;color:${mute};margin-top:6px}
.mnu{display:flex;flex-direction:column;text-align:left}.mnu h2{text-align:${t.align};margin:14px 0 4px}.mi{padding:12px 0;border-bottom:1px solid ${line}}.mi:last-child{border-bottom:0}.mn{display:flex;justify-content:space-between;align-items:baseline;gap:14px;font-weight:600}.mp{white-space:nowrap;font-variant-numeric:tabular-nums}.mi p{font-size:15px;color:${mute};margin-top:2px}
.slider{display:flex;flex-direction:column;gap:12px;container-type:inline-size;margin:2px 0}
.sl-track{position:relative;display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;overscroll-behavior-x:contain;outline:none}.sl-track::-webkit-scrollbar{display:none}
.sl-track:focus-visible{outline:2px solid ${fg};outline-offset:3px;border-radius:8px}
.sl-item{flex:none;scroll-snap-align:center;overflow:hidden;background:${soft}}.sl-item img{display:block;width:100%;height:100%;object-fit:cover;user-select:none;-webkit-user-select:none}
.sl-s{--w:46}.sl-m{--w:62}.sl-l{--w:78}
.sl-square .sl-item,.sl-circle .sl-item{width:calc(var(--w) * 1cqw);aspect-ratio:1}
.sl-square .sl-track,.sl-circle .sl-track{padding:0 calc((100cqw - var(--w) * 1cqw) / 2)}
.sl-square .sl-item{border-radius:${t.radius === 'pill' ? '22px' : r}}.sl-circle .sl-item{border-radius:50%}
.sl-banner .sl-item{width:100cqw;aspect-ratio:3/1;border-radius:${t.radius === 'sharp' ? '0' : t.radius === 'square' ? '8px' : '20px'}}.sl-banner.sl-m .sl-item{aspect-ratio:16/9}.sl-banner.sl-l .sl-item{aspect-ratio:4/3}
.sl-nav{display:flex;align-items:center;justify-content:center;gap:14px}
.sl-arrow{width:36px;height:36px;border-radius:50%;border:0;display:grid;place-items:center;background:${soft};color:${fg};cursor:pointer;padding:0;transition:opacity .15s}.sl-arrow svg{width:16px;height:16px}.sl-arrow:disabled{opacity:.3;cursor:default}
.sl-dots{display:flex;align-items:center;gap:7px}.sl-dots button{width:7px;height:7px;border-radius:4px;border:0;padding:0;background:${line};cursor:pointer;transition:width .2s,background .2s}
.sl-dots button[aria-current]{width:18px;background:${fg}}
.sl-arrow:focus-visible,.sl-dots button:focus-visible{outline:2px solid ${fg};outline-offset:2px}
@media (prefers-reduced-motion:reduce){.sl-dots button{transition:none}}
.gallery{display:grid;gap:8px}.gallery.g2{grid-template-columns:1fr 1fr}.gallery.g3{grid-template-columns:1fr 1fr 1fr}.gallery img{aspect-ratio:1}
.galw{container-type:inline-size}.gallery.mas{grid-auto-flow:dense}.gallery.mas img{aspect-ratio:auto;height:100%}.gallery.mas.c1 img{height:auto}
.gallery.mas.c2{grid-template-columns:1fr 1fr;grid-auto-rows:calc((100cqw - 8px) / 2)}.gallery.mas.c3{grid-template-columns:1fr 1fr 1fr;grid-auto-rows:calc((100cqw - 16px) / 3)}.gallery.mas .tall{grid-row:span 2}.gallery.mas .wide{grid-column:span 2}
.embed{border-radius:${t.radius === 'pill' ? '22px' : r};overflow:hidden;background:${soft}}
.embed iframe{display:block;width:100%;border:0}
.video iframe{aspect-ratio:16/9;height:auto}
.music.ms-s iframe{height:80px}.music.ms-m iframe{height:152px}.music.ms-l iframe{height:352px}
.map{display:flex;flex-direction:column;gap:8px}
.map iframe{outline-offset:0 !important;width:100%;height:200px;border:0;border-radius:${t.radius === 'pill' ? '22px' : r};${boxCss}filter:${light ? 'none' : 'grayscale(.2)'}}
hr{border:0;height:1px;background:${line};margin:10px 0;border-radius:2px}
.sp.s{height:8px}.sp.m{height:24px}.sp.l{height:56px}
.empty{color:${mute};text-align:center;padding:80px 0;font-size:15px}
h1,h2,h3{font-family:${F.head || font}${F.headWeight ? ';font-weight:' + F.headWeight : ''}}
${F.bodyWeight ? 'main{font-weight:' + F.bodyWeight + '}' : ''}
.ip-edit{position:fixed;z-index:20;top:max(12px,env(safe-area-inset-top));right:12px;display:inline-flex;align-items:center;height:36px;padding:0 16px;border-radius:999px;background:rgba(0,0,0,.78);color:#fff;font:600 14px/1 ${SUISSE};text-decoration:none;-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);box-shadow:0 0 0 .5px rgba(255,255,255,.18),0 4px 16px rgba(0,0,0,.18)}
footer{text-align:center;padding:8px 20px calc(12px + env(safe-area-inset-bottom));font-family:${SUISSE};font-size:17px;font-weight:600;letter-spacing:-.01em}
footer a{text-decoration:none;color:${fg};display:inline-flex;align-items:center;gap:7px;padding:12px 4px;opacity:.75}
footer a:hover{opacity:1}
footer svg{width:14px;height:17.5px;flex:none}`;
}

const MARK = '<svg viewBox="330 280 362 462" fill="none" stroke="currentColor" stroke-width="40" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M513 298H412Q348 298 348 362V650"/><path d="M612 298Q675 306 675 368V660Q675 725 610 725H486Q420 725 420 660V572"/><path d="M420 452V428Q420 380 466 380H566Q602 380 602 418V600Q602 642 560 642H526Q494 642 494 612V510"/><rect x="456" y="478" width="70" height="56" rx="9" fill="currentColor" stroke="none"/></svg>';

// Template picker only (opts.placeholders): a faint stand-in for a block that isn't
// filled in yet, so people see the layout. Never used on the public page.
function placeholder(b) {
  const box = (label, cls) => '<div class="b ph-box' + (cls ? ' ' + cls : '') + '"><span>' + label + '</span></div>';
  switch (b.type) {
    case 'product': return '<section class="b prod ph"><div class="pt"><h3>' + esc(str(b.name, 80) || 'Product name') + '</h3><p class="ps">' + esc(str(b.sub, 120) || 'Subtitle') + '</p>'
      + (b.price ? '<p class="pp">' + esc(str(b.price, 40)) + '</p>' : '') + '<span class="btn pb">' + esc(str(b.btn, 40) || 'Buy now') + '</span></div><div class="ph-box"><span>Picture</span></div></section>';
    case 'link': {
      const t = '<span class="bt"><span>' + esc(str(b.label, 80) || 'Link button') + '</span>' + (b.sub ? '<small>' + esc(str(b.sub, 120)) + '</small>' : '') + '</span>';
      const ic = b.icon && b.icon !== 'none' && b.icon !== 'auto' && ICONS[b.icon] ? icon(b.icon) : '';
      return b.style === 'card' ? '<div class="b card feat ph">' + (ic ? '<span class="cb"' + tileStyle(b) + '>' + ic + '</span>' : '<div class="ph-box"><span>Picture</span></div>') + '<span class="ct">' + t + icon('go', 'ic go') + '</span></div>' : '<div class="b ph"><span class="btn row' + (ic ? '' : ' bare') + '">' + (ic ? '<span class="tile"' + tileStyle(b) + '>' + ic + '</span>' : '') + t + icon('go', 'ic go') + '</span></div>';
    }
    case 'experience': return '<section class="b exp ph">' + (b.title ? '<h2>' + esc(str(b.title, 80)) + '</h2>' : '') + '<div class="xi"><div class="xr"><span class="xt">Role</span><span class="xy">2022 – now</span></div><p class="xo">Company</p></div></section>';
    case 'vcard': return '<div class="b ph"><span class="btn">' + icon('contact') + '<span class="bt"><span>' + esc(str(b.label, 60) || 'Save contact') + '</span></span></span></div>';
    case 'contact': return '<div class="b contact ph">' + ['phone', 'whatsapp', 'email', 'sms'].map((k) => '<span class="cico">' + icon(k) + '</span>').join('') + '</div>';
    case 'socials': {
      const nets = (Array.isArray(b.items) ? b.items : []).map((x) => x && x.net).filter((n) => SOCIALS[n]).slice(0, 16);
      return '<div class="b socials ph">' + (nets.length ? nets : ['instagram', 'linkedin', 'x']).map((n) => '<span class="soc">' + icon(n) + '</span>').join('') + '</div>';
    }
    case 'image': return box('Image');
    case 'imglink': return '<div class="b card ph-card"><div class="ph-box"><span>Image</span></div>' + (b.label ? '<span>' + esc(str(b.label, 80)) + '</span>' : '') + '</div>';
    case 'gallery': return '<div class="b gallery g3">' + '<div class="ph-box sq"></div>'.repeat(3) + '</div>';
    case 'slider': return sliderHtml(b, ['', '', ''].map(() => '<div class="ph-box" style="width:100%;height:100%;aspect-ratio:auto;border-radius:0"></div>')).replace('<div class="b slider', '<div class="b ph slider');
    case 'video': return box('Video');
    case 'music': return box('Spotify', 'short');
    case 'map': return (b.embed !== false ? box('Map', 'short') : '') + '<div class="b ph"><span class="btn">' + icon('map') + '<span class="bt"><span>' + esc(str(b.label, 60) || 'Get directions') + '</span></span></span></div>';
    default: return '';
  }
}

export const SPOTS = new Set(['ordermenu', 'membername', 'memberpoints']);
export function pageBody(page, opts = {}) {
  const blocks = (Array.isArray(page.blocks) ? page.blocks : []).slice(0, MAX_BLOCKS);
  // Spots aren't blocks: the page around them fills them in. tappy.fyi/order puts the restaurant's live menu in
  // 'ordermenu' (opts.menu); tappy.fyi/member puts the member's name and points in 'membername' and 'memberpoints' (opts.spot).
  const html = blocks.map((b) => (b && SPOTS.has(b.type) ? (opts.spot ? opts.spot(b) : b.type === 'ordermenu' ? opts.menu || '' : '')
    : b && BLOCK_TYPES[b.type] ? (block(b, page, opts) || (opts.placeholders ? placeholder(b) : '')) : '')).join('');
  return '<main>' + (html || '<p class="empty">' + (opts.preview ? 'Add a block to start your page.' : 'This page is empty.') + '</p>') + '</main>'
    + '<footer><a href="https://imprint.3ambuilds.com/?ref=page" data-b="imprint" aria-label="Made with imprint">' + MARK + 'imprint</a></footer>';
}

// Who the page is about, for the browser tab and link previews.
export function pageMeta(page) {
  const p = (page.blocks || []).find((b) => b && b.type === 'profile') || {};
  return {
    title: str(p.name, 80) || page.slug || 'imprint',
    image: p.photo || '',
  };
}

// The whole public page. opts.live adds the small visit/click counter.
export function renderPage(page, opts = {}) {
  const m = pageMeta(page);
  const url = 'https://' + PAGE_HOST + '/' + page.slug;
  const t = cleanTheme(page.theme);
  const beacon = opts.live ? `<script>(function(){var s=${JSON.stringify(page.slug)},k="iv-"+s,send=function(o){o.slug=s;try{navigator.sendBeacon("/.netlify/functions/page-hit",JSON.stringify(o))}catch(e){}};try{if(!sessionStorage.getItem(k)){sessionStorage.setItem(k,"1");send({kind:"view"})}}catch(e){send({kind:"view"})}document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("[data-b]");if(a)send({kind:"click",b:a.getAttribute("data-b")})},true);var mine=false;try{if(location.hash==="#mine"){localStorage.setItem("tappy-mine",s);history.replaceState(null,"",location.pathname+location.search)}mine=localStorage.getItem("tappy-mine")===s}catch(e){}if(mine){var b=document.createElement("a");b.className="ip-edit";b.textContent="Edit page";b.href=(/localhost$/.test(location.hostname)?"http://localhost:"+location.port:"https://imprint.3ambuilds.com")+"/editor/";document.body.appendChild(b)}})()</script>` : '';
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
    + '<title>' + esc(m.title) + '</title>'
    + '<meta name="theme-color" content="' + t.bg + '"><link rel="canonical" href="' + esc(url) + '">'
    + '<meta property="og:type" content="profile"><meta property="og:title" content="' + esc(m.title) + '"><meta property="og:url" content="' + esc(url) + '">'
    + (m.image && (opts.imageOk || (() => false))(m.image) ? '<meta property="og:image" content="' + esc(m.image) + '">' : '')
    + '<meta name="twitter:card" content="summary">'
    + '<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="preload" href="/fonts/SuisseIntl-Regular.woff2" as="font" type="font/woff2" crossorigin>'
    + '<style>' + pageCss(page.theme) + '</style></head><body>' + pageBody(page, opts) + beacon
    + ((page.blocks || []).some((b) => b && b.type === 'slider') ? '<script type="module" src="/js/slider.js"></script>' : '') + '</body></html>';
}

// A contact card (.vcf) from a Contact card block.
// Optional styling for Text and Heading blocks; nothing set = the page's normal look.
// Headings are bold unless turned off; text is regular unless turned on.
// Returns [the font's @font-face if it needs one, the style="" attribute].
export function textStyle(b, heading) {
  const F = PAGE_FONTS[b.font], st = [];
  if (F) st.push('font-family:' + (F.head || F.body));
  const px = (heading ? { s: 17, l: 26, xl: 30 } : { s: 13, l: 17, xl: 19 })[b.size]; if (px) st.push('font-size:' + px + 'px');
  if (heading) { if (b.bold === false) st.push('font-weight:400'); else if (F) st.push('font-weight:' + (F.headWeight || 600)); }
  else if (b.bold === true) st.push('font-weight:700');
  if (b.italic === true) st.push('font-style:italic');
  const deco = [b.underline === true && 'underline', b.strike === true && 'line-through'].filter(Boolean);
  if (deco.length) st.push('text-decoration:' + deco.join(' ') + ';text-underline-offset:3px');
  if (heading && b.caps === 'upper') st.push('text-transform:uppercase');
  const ls = { wide: '.08em', wider: '.18em' }[b.spacing]; if (heading && ls) st.push('letter-spacing:' + ls);
  if (['left', 'center', 'right'].includes(b.align)) st.push('text-align:' + b.align);
  const c = hex(b.color, ''); if (c) st.push('color:' + c);
  return [F && F.face ? '<style>' + F.face + '</style>' : '', st.length ? ' style="' + esc(st.join(';')) + '"' : ''];
}

// A font picked for one line of the profile block. Returns [@font-face style tag or '', style="" attribute or ''].
function fieldFont(key, heading) {
  const F = PAGE_FONTS[key];
  if (!F) return ['', ''];
  const st = 'font-family:' + (F.head || F.body) + (heading ? ';font-weight:' + (F.headWeight || 600) : F.bodyWeight ? ';font-weight:' + F.bodyWeight : '');
  return [F.face ? '<style>' + F.face + '</style>' : '', ' style="' + esc(st) + '"'];
}

// photo: an optional JPEG, base64, for the contact's picture. slug: the page it was saved from (goes in the notes).
export function vcard(b, photo, slug) {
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
  // notes on the saved contact: where it came from (\n is a line break inside the note)
  if (slug && SLUG_RE.test(slug)) out.push('NOTE:Source: https://' + PAGE_HOST + '/' + slug + '\\nBy: imprint.3ambuilds.com');
  // and the page link as a website too (iPhones often drop notes, never websites), labelled "imprint page" on iPhone
  if (slug && SLUG_RE.test(slug)) out.push('item1.URL:https://' + PAGE_HOST + '/' + slug, 'item1.X-ABLabel:imprint page');
  // long lines are folded: a line break plus a space, as the format requires
  if (photo) out.push(('PHOTO;ENCODING=b;TYPE=JPEG:' + photo).replace(/(.{74})(?=.)/g, '$1\r\n '));
  out.push('END:VCARD');
  return out.join('\r\n') + '\r\n';
}
