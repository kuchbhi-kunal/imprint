/**
 * <imprint-footer> — the "imprint" mark shown at the bottom of every page opened from an imprint card.
 *
 * Three ways to use it:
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
 * 3. iframe (site builders that only allow embeds)
 *      <iframe src="https://imprint.3ambuilds.com/footer.html" title="imprint"
 *              style="width:100%;height:80px;border:0;color-scheme:normal"></iframe>
 *    For light pages: footer.html?theme=light
 *
 * Options (attributes):
 *   theme="light"   dark mark for light pages (default suits dark pages)
 *   href="..."      where the footer links to (default: https://imprint.3ambuilds.com/)
 *   href=""         no link
 *   target="..."    link target, e.g. "_blank" (new tab) or "_top" (used by footer.html)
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
    ':host([theme="light"]){--fg:#000}' +
    '.tag{display:flex;align-items:center;justify-content:center;gap:8px;width:max-content;margin:0 auto;' +
    'color:var(--fg);opacity:.55;text-decoration:none;transition:opacity .2s ease;' +
    'font:600 17px/1 -apple-system,BlinkMacSystemFont,"SF Pro Text","Inter","Segoe UI",Roboto,sans-serif;' +
    'letter-spacing:-.2px;-webkit-font-smoothing:antialiased}' +
    'a.tag:hover{opacity:1}' +
    'svg{width:15px;height:auto;display:block}';

  var attr = function (s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;'); };

  class ImprintFooter extends HTMLElement {
    static get observedAttributes() { return ['href', 'target']; }
    connectedCallback() { this.render(); }
    attributeChangedCallback() { if (this.shadowRoot) this.render(); }
    render() {
      var root = this.shadowRoot || this.attachShadow({ mode: 'open' });
      var href = this.hasAttribute('href') ? this.getAttribute('href') : DEFAULT_HREF;
      var target = this.getAttribute('target');
      var inner = MARK + '<span>imprint</span>';
      var tag = href
        ? '<a class="tag" href="' + attr(href) + '"' +
          (target ? ' target="' + attr(target) + '"' + (target === '_blank' ? ' rel="noopener"' : '') : '') +
          ' aria-label="Made with imprint">' + inner + '</a>'
        : '<div class="tag" aria-label="Made with imprint">' + inner + '</div>';
      root.innerHTML = '<style>' + CSS + '</style>' + tag;
      this.setAttribute('role', 'contentinfo');
    }
  }

  customElements.define('imprint-footer', ImprintFooter);
})();
