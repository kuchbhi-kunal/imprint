// Tiny, cookie-free counters for the dashboard (visits, add to cart, checkout), plus Google Analytics if set.
import { GA_ID, LOCAL } from './config.js';

export function track(e, params) {
  try { navigator.sendBeacon('/.netlify/functions/track', new Blob([JSON.stringify({ e })], { type: 'application/json' })); } catch (_) {}
  if (window.gtag) window.gtag('event', { cart_add: 'add_to_cart', checkout: 'begin_checkout', visit: 'page_view' }[e] || e, params || {});
}

if (GA_ID && !LOCAL) {
  const s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
  document.head.appendChild(s);
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  // Never send private bits of the address (order link keys, password-reset codes) to Analytics.
  const clean = new URL(location.href);
  for (const k of ['key', 'oobCode', 'apiKey', 'mode', 'continueUrl']) clean.searchParams.delete(k);
  window.gtag('config', GA_ID, { page_location: clean.href, page_referrer: document.referrer ? new URL(document.referrer).origin + '/' : '' });
}

// One visit per browser session.
if (!sessionStorage.getItem('imprint-visit')) { sessionStorage.setItem('imprint-visit', '1'); track('visit'); }
