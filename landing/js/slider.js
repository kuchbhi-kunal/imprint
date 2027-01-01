// Image slider blocks (see sliderHtml in page-render.js): the arrows and dots under them, and the arrow keys.
// The photos swipe on their own (CSS scroll snap); this keeps the dots in step and moves on a tap.
// One set of listeners per document, so sliders drawn later (the editor preview, tappy order and member pages)
// work without setting each one up.
const ready = new WeakSet();

export function initSliders(doc = document) {
  if (!doc) return;
  if (!ready.has(doc)) {
    ready.add(doc);
    doc.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('[data-sl], [data-sl-go]');
      const s = b && b.closest('[data-slider]');
      if (!s) return;
      const t = s.querySelector('.sl-track');
      go(t, b.dataset.slGo !== undefined ? +b.dataset.slGo : current(t) + (b.dataset.sl === 'next' ? 1 : -1));
    });
    doc.addEventListener('keydown', (e) => {
      const t = e.target;
      if (!t.classList || !t.classList.contains('sl-track') || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      e.preventDefault();
      go(t, current(t) + (e.key === 'ArrowRight' ? 1 : -1));
    });
    // scroll doesn't bubble: listen while it passes down (capture) and follow any slider's track
    doc.addEventListener('scroll', (e) => {
      const t = e.target;
      if (!t.classList || !t.classList.contains('sl-track') || t._slRaf) return;
      t._slRaf = (doc.defaultView || window).requestAnimationFrame(() => { t._slRaf = 0; mark(t); });
    }, true);
  }
  doc.querySelectorAll('[data-slider] .sl-track').forEach((t) => mark(t));
}

// The photo nearest the middle of the track.
function current(t) {
  const mid = t.scrollLeft + t.clientWidth / 2;
  let best = 0, gap = Infinity;
  [...t.children].forEach((c, i) => { const d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid); if (d < gap) { gap = d; best = i; } });
  return best;
}
function go(t, i) {
  const items = t.children;
  i = Math.max(0, Math.min(items.length - 1, i));
  const c = items[i], win = t.ownerDocument.defaultView || window;
  const still = win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  t.scrollTo({ left: c.offsetLeft - (t.clientWidth - c.offsetWidth) / 2, behavior: still ? 'auto' : 'smooth' });
  mark(t, i);
}
function mark(t, i = current(t)) {
  const s = t.closest('[data-slider]'); if (!s) return;
  s.querySelectorAll('[data-sl-go]').forEach((d, k) => { if (k === i) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); });
  const prev = s.querySelector('[data-sl="prev"]'), next = s.querySelector('[data-sl="next"]');
  if (prev) prev.disabled = i <= 0;
  if (next) next.disabled = i >= t.children.length - 1;
}

// On a live page (tappy.fyi/<name>) the sliders are already there.
if (typeof document !== 'undefined' && document.querySelector('[data-slider]')) initSliders(document);
