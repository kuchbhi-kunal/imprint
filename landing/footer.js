/**
 * <imprint-footer> — the "imprint" mark shown at the bottom of every page opened from an imprint card.
 *
 * Two ways to use it:
 *
 * 1. Script tag (plain HTML pages)
 *      <script src="https://imprint.3ambuilds.com/footer.js" defer></script>
 *      <imprint-footer></imprint-footer>
 *
 * 2. Import (React, Vue, Svelte, any bundler or <script type="module">)
 *      import 'https://imprint.3ambuilds.com/footer.js';   // or a local copy: import './footer.js';
 *      ...
 *      <imprint-footer></imprint-footer>
 *
 * Options (attributes):
 *   theme           picked automatically from the background behind the footer (light or dark).
 *                   Force it with theme="light" (dark mark, for light pages) or theme="dark" (white mark).
 *   href="..."      where the footer links to (default: https://imprint.3ambuilds.com/)
 *   href=""         no link
 *   new-tab         open the link in a new tab:  <imprint-footer new-tab></imprint-footer>
 *
 * Styles live in a shadow root, so the host page's CSS can't break it (and it can't break the page).
 */
(function () {
  // Safe to import during server-side rendering: only registers in a browser.
  if (typeof window === 'undefined' || !window.customElements) return;
  if (customElements.get('imprint-footer')) return;

  var DEFAULT_HREF = 'https://imprint.3ambuilds.com/';

  var MARK =
    '<svg viewBox="330 280 362 462" fill="none" stroke="currentColor" stroke-width="32" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M513 298H412Q348 298 348 362V650"/>' +
    '<path d="M612 298Q675 306 675 368V660Q675 725 610 725H486Q420 725 420 660V572"/>' +
    '<path d="M420 452V428Q420 380 466 380H566Q602 380 602 418V600Q602 642 560 642H526Q494 642 494 612V510"/>' +
    '<rect x="456" y="478" width="70" height="56" rx="9" fill="currentColor" stroke="none"/>' +
    '</svg>';

  var CSS =
    ':host{display:block;width:100%;padding:32px 16px calc(24px + env(safe-area-inset-bottom));box-sizing:border-box;' +
    '--fg:#fff}' +
    ':host(.on-light){--fg:#000}' +
    '.tag{display:flex;align-items:center;justify-content:center;gap:8px;width:max-content;margin:0 auto;' +
    'color:var(--fg);opacity:.55;text-decoration:none;transition:opacity .2s ease;' +
    'font:600 17px/1 -apple-system,BlinkMacSystemFont,"SF Pro Text","Inter","Segoe UI",Roboto,sans-serif;' +
    'letter-spacing:-.2px;-webkit-font-smoothing:antialiased}' +
    'a.tag:hover{opacity:1}' +
    'svg{width:15px;height:auto;display:block}';

  /* ---------- background detection ---------- */

  var probe;
  /** Any CSS colour → [r, g, b, a] (0-255, a 0-1), or null. A 1px canvas normalises every colour syntax. */
  function rgba(color) {
    if (!color) return null;
    if (!probe) probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!probe) return null;
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = 'rgba(0,0,0,0)';
    probe.fillStyle = color;
    probe.fillRect(0, 0, 1, 1);
    var d = probe.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  }

  /** WCAG relative luminance (0 = black, 1 = white). */
  function luminance(c) {
    var ch = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * ch(c[0]) + 0.7152 * ch(c[1]) + 0.0722 * ch(c[2]);
  }
  // Below this, white text has more contrast than black.
  var isDark = function (c) { return luminance(c) < 0.179; };

  /** Is the background behind `el` light? */
  function onLight(el) {
    for (var n = el; n; n = n.parentElement || (n.getRootNode && n.getRootNode().host) || null) {
      var cs = getComputedStyle(n);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') {
        // Image or gradient: can't read the pixels, so go by the text colour here (light text = dark background).
        var text = rgba(cs.color);
        return text ? isDark(text) : true;
      }
      var bg = rgba(cs.backgroundColor);
      if (bg && bg[3] >= 0.5) return !isDark(bg);
    }
    // Nothing painted: the browser's own canvas, which is dark only under a dark color-scheme.
    var scheme = getComputedStyle(document.documentElement).colorScheme || '';
    var dark = /dark/.test(scheme) && (!/light/.test(scheme) || matchMedia('(prefers-color-scheme: dark)').matches);
    return !dark;
  }

  /* Re-check every footer when the page's look may have changed. */
  var all = new Set();
  var queued = false;
  function recheckAll() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; all.forEach(function (f) { f.updateTone(); }); });
  }
  function watchPage() {
    if (watchPage.done) return;
    watchPage.done = true;
    var mo = new MutationObserver(recheckAll);
    var opts = { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'theme'] };
    mo.observe(document.documentElement, opts);
    if (document.body) mo.observe(document.body, opts);
    else document.addEventListener('DOMContentLoaded', function () { mo.observe(document.body, opts); recheckAll(); });
    window.addEventListener('load', recheckAll);
    var mq = matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', recheckAll);
    // Colours can also change without any attribute changing (a stylesheet loads late, a rule is edited,
    // a theme file is swapped), so also re-check once a second while the tab is visible. It's a few
    // getComputedStyle reads, so it costs next to nothing.
    setInterval(function () { if (!document.hidden && all.size) recheckAll(); }, 1000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) recheckAll(); });
  }

  var attr = function (s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;'); };

  class ImprintFooter extends HTMLElement {
    static get observedAttributes() { return ['href', 'new-tab', 'theme']; }
    connectedCallback() {
      this.render();
      all.add(this);
      watchPage();
      this.updateTone();
      recheckAll(); // again after layout/styles settle
    }
    disconnectedCallback() { all.delete(this); }
    attributeChangedCallback(name) {
      if (!this.shadowRoot) return;
      if (name === 'theme') this.updateTone();
      else this.render();
    }
    updateTone() {
      var theme = this.getAttribute('theme');
      var light = theme === 'light' ? true : theme === 'dark' ? false : onLight(this.parentElement || this);
      this.classList.toggle('on-light', light);
    }
    render() {
      var root = this.shadowRoot || this.attachShadow({ mode: 'open' });
      var href = this.hasAttribute('href') ? this.getAttribute('href') : DEFAULT_HREF;
      var newTab = this.hasAttribute('new-tab');
      var inner = MARK + '<span>imprint</span>';
      var tag = href
        ? '<a class="tag" href="' + attr(href) + '"' +
          (newTab ? ' target="_blank" rel="noopener"' : '') +
          ' aria-label="Made with imprint">' + inner + '</a>'
        : '<div class="tag" aria-label="Made with imprint">' + inner + '</div>';
      root.innerHTML = '<style>' + CSS + '</style>' + tag;
      this.setAttribute('role', 'contentinfo');
    }
  }

  customElements.define('imprint-footer', ImprintFooter);
})();
