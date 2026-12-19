// GET /.netlify/functions/page-vcard?slug=<name>&b=<block id>
// The "Save contact" button: a .vcf contact card that phones open straight into Contacts.
import { db } from './lib/firebase.mjs';
import { SLUG_RE, vcard } from '../../landing/js/page-render.js';

export default async (req) => {
  const q = new URL(req.url).searchParams;
  const slug = q.get('slug') || '', id = q.get('b') || '';
  if (!SLUG_RE.test(slug)) return new Response('Not found', { status: 404 });
  const snap = await db().collection('pages').doc(slug).get();
  const p = snap.exists ? snap.data() : null;
  const b = p && p.published === true && (p.blocks || []).find((x) => x && x.type === 'vcard' && x.id === id);
  if (!b) return new Response('Not found', { status: 404 });
  const file = (String(b.name || slug).replace(/[^\w .-]+/g, '').trim() || slug).slice(0, 60) + '.vcf';
  return new Response(vcard(b), {
    headers: {
      'content-type': 'text/vcard; charset=utf-8',
      'content-disposition': 'attachment; filename="' + file + '"',
      'cache-control': 'public, max-age=0, must-revalidate',
      'netlify-cdn-cache-control': 'public, durable, max-age=30, stale-while-revalidate=86400',
    },
  });
};
