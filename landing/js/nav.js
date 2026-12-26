// Cart count + account link in the top bar, on every page that has #cart-count / #account-link.
import { count, onChange } from './cart.js';
import './track.js';

const badge = document.getElementById('cart-count');
async function paint() { if (badge) { const n = await count().catch(() => 0); badge.textContent = n ? String(n) : ''; } }
paint(); onChange(paint);

// Phones: the text links (Design, Pages, App) move into a menu behind a ☰ button, next to the account and cart icons.
// Built here so every page with the shared top bar gets it; without JS the links simply stay in the bar.
const bar = document.querySelector('body > nav');
// Signed in (hint kept by fb.js): "Pages" opens your editor instead of the Pages section.
try {
  if (bar && localStorage.getItem('imprint-member') === '1') {
    bar.querySelectorAll('a[href="/#pages"], a[href="#pages"]').forEach((a) => { a.href = '/editor/'; });
    // The Pages section's button: "Edit your page" once you have one (hint kept by the editor).
    if (localStorage.getItem('imprint-page') === '1') document.querySelectorAll('.pages-cta').forEach((a) => { a.textContent = 'Edit your page'; });
  }
} catch (_) {}
const links = bar ? [...bar.querySelectorAll('.nav-links a, .nav-right .nav-text')] : [];
const icons = bar && bar.querySelector('.nav-icons, .nav-right');
if (bar && links.length && icons) {
  const MENU = '<svg viewBox="0 0 512 512" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-miterlimit="10" stroke-width="32" d="M80 160h352M80 256h352M80 352h352"/></svg>';
  const CLOSE = '<svg viewBox="0 0 512 512" aria-hidden="true"><path fill="currentColor" d="M289.94 256l95-95A24 24 0 00351 127l-95 95-95-95a24 24 0 00-34 34l95 95-95 95a24 24 0 1034 34l95-95 95 95a24 24 0 0034-34z"/></svg>';
  const css = document.createElement('style');
  css.textContent = `
    .menu-btn, .menu-panel { display: none; }
    @media (max-width: 820px) {
      nav.has-menu .nav-links, nav.has-menu .nav-right .nav-text { display: none !important; }
      nav.has-menu .nav-icons { margin-left: auto; }
      nav.has-menu .menu-btn { display: inline-flex; border: 0; background: none; cursor: pointer; padding: 0; }
      nav.has-menu .menu-btn svg { width: 22px; height: 22px; }
      nav.has-menu.open .menu-btn { background: var(--surface); }
      nav.has-menu.open .menu-panel { display: block; }
      .menu-panel { position: absolute; left: 0; right: 0; top: 100%; background: #000; border-bottom: 0.5px solid var(--separator); padding: 6px 0 12px; }
      .menu-panel a { display: flex; align-items: center; min-height: 52px; font-size: 20px; font-weight: 500; letter-spacing: -0.3px; color: var(--secondary); text-decoration: none; border-bottom: 0.5px solid var(--separator); }
      .menu-panel .wrap > a:last-of-type { border-bottom: 0; }
      .menu-panel a:hover, .menu-panel a[aria-current] { color: var(--text); }
      .menu-panel .menu-small { display: flex; flex-wrap: wrap; gap: 4px 18px; padding: 14px 0 4px; margin-top: 6px; border-top: 0.5px solid var(--separator); }
      .menu-panel .menu-small a { min-height: 36px; font-size: 14px; font-weight: 400; letter-spacing: 0; border: 0; }
      .menu-panel .menu-small .by { flex-basis: 100%; }
      .menu-panel .menu-small .by b { color: var(--text); font-weight: 500; }
    }`;
  document.head.appendChild(css);
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'icon-btn menu-btn'; btn.setAttribute('aria-label', 'Menu'); btn.setAttribute('aria-expanded', 'false');
  btn.innerHTML = MENU;
  icons.appendChild(btn);
  const panel = document.createElement('div');
  panel.className = 'menu-panel'; panel.id = 'menu-panel';
  panel.innerHTML = '<div class="wrap" style="display:block;height:auto"></div>';
  links.forEach((a) => { const c = document.createElement('a'); c.href = a.getAttribute('href'); c.textContent = a.textContent.trim(); if (a.hasAttribute('aria-current')) c.setAttribute('aria-current', a.getAttribute('aria-current')); panel.firstChild.appendChild(c); });
  // the footer's small links, under the main ones
  const small = document.createElement('div'); small.className = 'menu-small';
  [['https://3ambuilds.com', 'A product of 3AM Builds', 'by'], ['/about/', 'About'], ['/contact/', 'Contact'], ['/terms/', 'Terms'], ['/privacy/', 'Privacy'], ['/refunds/', 'Returns & refunds'], ['/shipping/', 'Shipping']]
    .forEach(([h, t, c]) => { const a = document.createElement('a'); a.href = h; a.textContent = t; if (c) { a.className = c; a.innerHTML = 'A product of <b>&nbsp;3AM Builds</b>'; } if (location.pathname === h) a.setAttribute('aria-current', 'page'); small.appendChild(a); });
  panel.firstChild.appendChild(small);
  bar.appendChild(panel);
  bar.classList.add('has-menu');
  const set = (on) => { bar.classList.toggle('open', on); btn.setAttribute('aria-expanded', String(on)); btn.setAttribute('aria-label', on ? 'Close menu' : 'Menu'); btn.innerHTML = on ? CLOSE : MENU; };
  btn.addEventListener('click', (e) => { e.stopPropagation(); set(!bar.classList.contains('open')); });
  panel.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
  document.addEventListener('click', (e) => { if (!bar.contains(e.target)) set(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
}

// Local only: reload when a file changes (scripts/dev-reload.mjs writes /dev-stamp.txt).
if (/(^|\.)localhost$|^127\.0\.0\.1$/.test(location.hostname)) {
  let last = null;
  setInterval(async () => {
    const v = await fetch('/dev-stamp.txt', { cache: 'no-store' }).then((r) => (r.ok ? r.text() : null)).catch(() => null);
    if (v && last && v !== last) location.reload();
    if (v) last = v;
  }, 1000);
}
