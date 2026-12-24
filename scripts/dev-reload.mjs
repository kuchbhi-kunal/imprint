// Local only: reloads open pages after a file in landing/ changes.
// Writes landing/dev-stamp.txt, which /js/nav.js and the local page function poll on localhost.
// When the shared page renderer changes, it also touches the page functions so `netlify dev` reloads them.
// Run: node scripts/dev-reload.mjs   (next to `netlify dev`)
import { watch, writeFileSync, utimesSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const landing = join(root, 'landing'), stamp = join(landing, 'dev-stamp.txt');
const fns = ['page.mjs', 'page-claim.mjs', 'page-vcard.mjs', 'page-hit.mjs', 'lib/pages.mjs'].map((f) => join(root, 'backend/functions', f));
let t, renderer = false;
writeFileSync(stamp, String(Date.now()));
watch(landing, { recursive: true }, (_, file) => {
  if (!file || file === 'dev-stamp.txt' || file.endsWith('.apk') || file.includes('.DS_Store')) return;
  if (file.endsWith('page-render.js')) renderer = true;
  clearTimeout(t);
  t = setTimeout(() => {
    if (renderer) { const now = new Date(); fns.forEach((f) => { try { utimesSync(f, now, now); } catch {} }); renderer = false; }
    // give netlify dev a moment to reload the functions before pages refresh
    setTimeout(() => writeFileSync(stamp, String(Date.now())), 1200);
    console.log('changed:', file);
  }, 150);
});
console.log('watching landing/ — open pages on localhost reload after changes');
