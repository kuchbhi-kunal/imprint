// Small motion helpers, shared by the homepage (bundled into home.js) and the account page.
// 1. Segmented controls (.seg): a pill slides to the selected button instead of jumping.
// 2. Dropdowns (details.faq-item, details.acc): open and close with a smooth height animation.
(function () {
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

  /* ---------- 1. sliding pill ---------- */
  function seg(el) {
    if (el.dataset.thumb) return;
    el.dataset.thumb = '1';
    var thumb = document.createElement('span');
    thumb.className = 'seg-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    el.insertBefore(thumb, el.firstChild);
    el.classList.add('has-thumb');
    function place(animate) {
      var b = el.querySelector('button[aria-pressed="true"]');
      if (!b || !b.offsetWidth) { thumb.style.opacity = b ? thumb.style.opacity : '0'; return; }
      thumb.style.transition = animate && !reduce ? '' : 'none';
      thumb.style.opacity = '1';
      thumb.style.width = b.offsetWidth + 'px';
      thumb.style.height = b.offsetHeight + 'px';
      thumb.style.transform = 'translate(' + b.offsetLeft + 'px,' + b.offsetTop + 'px)';
      if (!animate || reduce) { void thumb.offsetWidth; thumb.style.transition = ''; }
    }
    place(false);
    new MutationObserver(function () { place(true); }).observe(el, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
    if (window.ResizeObserver) new ResizeObserver(function () { place(false); }).observe(el);
  }

  /* ---------- 2. smooth dropdowns ---------- */
  function smooth(d) {
    if (d.dataset.smooth) return;
    d.dataset.smooth = '1';
    var s = d.querySelector('summary'), anim = null;
    s.addEventListener('click', function (e) {
      if (reduce || !d.animate) return;
      e.preventDefault();
      var opening = !d.open || d.dataset.closing === '1';
      var from = d.offsetHeight;
      if (anim) anim.cancel();
      d.style.overflow = 'hidden';
      if (opening) { d.dataset.closing = ''; d.open = true; }
      var to = opening ? d.scrollHeight : s.offsetHeight;
      if (opening) d.style.height = from + 'px';
      if (!opening) d.dataset.closing = '1';
      anim = d.animate({ height: [from + 'px', to + 'px'] }, { duration: opening ? 320 : 260, easing: EASE });
      var body = Array.prototype.filter.call(d.children, function (c) { return c !== s; });
      body.forEach(function (c) { c.animate({ opacity: opening ? [0, 1] : [1, 0], transform: opening ? ['translateY(-4px)', 'none'] : ['none', 'translateY(-4px)'] }, { duration: opening ? 320 : 260, easing: EASE, fill: 'forwards' }).onfinish = function () { this.cancel(); }; });
      anim.onfinish = function () {
        if (!opening) d.open = false;
        d.dataset.closing = '';
        d.style.height = d.style.overflow = '';
        anim = null;
      };
    });
  }

  window.imprintSeg = seg; // for segmented controls drawn later (the page editor)
  function init() {
    document.querySelectorAll('.seg').forEach(seg);
    document.querySelectorAll('details.faq-item, details.acc').forEach(smooth);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
