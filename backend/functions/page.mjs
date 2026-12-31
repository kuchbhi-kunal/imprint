// GET tappy.fyi/<name>  (rewritten to /.netlify/functions/page?slug=<name> in landing/_redirects)
// Serves an imprint page. Pages are cached at the edge for 30 seconds, so edits show up within half a minute.
import { db, usingEmulators } from './lib/firebase.mjs';
import { imageOkFor } from './lib/pages.mjs';
import { renderPage, RESERVED, SLUG_RE, PAGE_HOST, esc } from '../../landing/js/page-render.js';

// Local only (emulators): reload the page when scripts/dev-reload.mjs reports a change.
const DEV_RELOAD = "<script>let l;setInterval(async()=>{const v=await fetch('/dev-stamp.txt',{cache:'no-store'}).then(r=>r.ok?r.text():null).catch(()=>null);if(v&&l&&v!==l)location.reload();if(v)l=v},1000)</script>";

// Folders of the website itself: send /about to /about/ instead of treating it as a page name.
// The pages address before tappy.fyi. IP_FORWARD: forward it to tappy.fyi (switch on only once https://tappy.fyi works).
const OLD_HOST = 'ip.3ambuilds.com', IP_FORWARD = false;

const SITE_DIRS = new Set(['about', 'account', 'admin', 'app', 'cart', 'contact', 'editor', 'order', 'privacy', 'refunds', 'reset', 'shipping', 'terms']);

const html = (status, body, cdnSeconds) => new Response(body, {
  status,
  headers: {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'public, max-age=0, must-revalidate',
    'netlify-cdn-cache-control': 'public, durable, max-age=' + cdnSeconds + ', stale-while-revalidate=86400',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-frame-options': 'SAMEORIGIN',
  },
});

function notFound(slug, shop) {
  const free = slug && SLUG_RE.test(slug) && !RESERVED.has(slug);
  return html(404, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>imprint</title><meta name="robots" content="noindex"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/css/site.css">
<style>main{min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:14px;padding:24px}main .primary{width:auto;padding:0 28px;margin-top:10px}main p{text-wrap:balance}</style></head>
<body><main><p class="eyebrow">imprint pages</p><h1>${free ? 'This page isn’t set up yet.' : 'Page not found.'}</h1>
<p class="muted">${free ? PAGE_HOST + '/' + esc(slug) + ' is available. Make it yours.' : 'Check the link and try again.'}</p>
<a class="primary" href="${free ? shop + '/editor/?name=' + encodeURIComponent(slug) : shop + '/'}">${free ? 'Create your page' : 'Go to imprint'}</a></main></body></html>`, 10);
}

// The shop's own 404 page, for names that aren't live pages on imprint.3ambuilds.com.
async function siteNotFound(req) {
  let body = '<!doctype html><title>Not found · imprint</title><p>Page not found. <a href="/">Go to imprint</a></p>';
  try { const r = await fetch(new URL('/404.html', req.url)); if (r.ok) body = await r.text(); } catch (_) {}
  return html(404, body, 60);
}

export default async (req) => {
  // The name comes from ?slug= (local dev) or, on Netlify, from the original path (/<name>), since the rewrite keeps the visitor's URL.
  const u = new URL(req.url);
  let raw = u.searchParams.get('slug') || '';
  if (!raw && !u.pathname.startsWith('/.netlify/')) { try { raw = decodeURIComponent(u.pathname.slice(1)); } catch (_) { raw = ''; } }
  const name = raw.replace(/\/+$/, '');
  const host = (req.headers.get('x-forwarded-host') || req.headers.get('host') || '').toLowerCase();
  // The old pages address. Until tappy.fyi works (DNS + HTTPS), ip.3ambuilds.com keeps serving pages itself;
  // then IP_FORWARD turns on (with the ip catch-all in _redirects) and it forwards to tappy.fyi forever.
  if (host === OLD_HOST && IP_FORWARD) return Response.redirect('https://' + PAGE_HOST + u.pathname, 301);
  // Only the pages domain offers unclaimed names; the shop's domain shows its normal 404.
  // Local dev: open tappy.localhost:8888/<name> (or ip.localhost) to act as tappy.fyi.
  const localIp = /^(tappy|ip)\.localhost/.test(host);
  const onPageHost = host === PAGE_HOST || host === OLD_HOST || localIp;
  const shop = localIp ? 'http://' + host.replace(/^(tappy|ip)\./, '') : 'https://imprint.3ambuilds.com';
  const lower = name.toLowerCase();
  if (SITE_DIRS.has(lower)) return Response.redirect(shop + '/' + lower + '/', 301);
  if (!onPageHost && (!SLUG_RE.test(lower) || RESERVED.has(lower))) return siteNotFound(req);
  if (name !== lower && SLUG_RE.test(lower)) return Response.redirect(new URL('/' + lower, req.url), 301);
  if (!SLUG_RE.test(name) || RESERVED.has(name)) return notFound(name, shop);
  const snap = await db().collection('pages').doc(name).get();
  const p = snap.exists ? snap.data() : null;
  if (!p || p.published !== true) return onPageHost ? notFound(name, shop) : siteNotFound(req);
  // A live page opened on the shop's domain moves to its short address (local dev has no second host, so it renders here).
  if (host === 'imprint.3ambuilds.com') return Response.redirect('https://' + (IP_FORWARD ? PAGE_HOST : OLD_HOST) + '/' + name, 301);
  const out = renderPage({ slug: name, theme: p.theme, blocks: p.blocks }, { live: true, imageOk: imageOkFor(p.uid) });
  return html(200, usingEmulators ? out.replace('</body>', DEV_RELOAD + '</body>') : out, 30);
};
