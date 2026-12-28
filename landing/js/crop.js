// "Crop photo" sheet, shown after a picture is chosen and before it uploads.
//   cropPhoto(bmp, { ratio, choices, round, title }) -> Promise<{ x, y, w, h } in source pixels, or null if cancelled>
// ratio: width / height of the frame (fixed when the page decides the shape, e.g. 1 for a round photo).
// choices: [[label, ratio or 0 for the picture's own shape], ...] to let the person pick the shape instead.
// Drag to move, slider / wheel / pinch to zoom. Esc cancels, Cmd/Ctrl+Enter uses the photo.

const CSS = `
.crop-bg .sheet.crop { max-width: 720px; padding: 0; display: flex; flex-direction: column; overflow: hidden; }
.crop-h { display: flex; align-items: center; justify-content: space-between; padding: 16px 16px 16px 24px; border-bottom: 1px solid var(--separator); }
.crop-h h3 { margin: 0; font-size: 19px; font-weight: 600; }
.crop-x { width: 34px; height: 34px; border-radius: 50%; border: 0; background: var(--surface-2); color: var(--text); display: grid; place-items: center; cursor: pointer; }
.crop-x:hover { background: var(--surface-3); }
.crop-x svg { width: 18px; height: 18px; }
.crop-body { padding: 20px 24px 8px; display: flex; flex-direction: column; gap: 16px; }
.crop-stage { position: relative; height: min(52dvh, 420px); border-radius: 16px; overflow: hidden; background: #0c0c0e; touch-action: none; cursor: grab; user-select: none; -webkit-user-select: none; }
.crop-stage.grab { cursor: grabbing; }
.crop-stage img { position: absolute; left: 0; top: 0; transform-origin: 0 0; max-width: none; pointer-events: none; }
.crop-frame { position: absolute; border: 2px solid #fff; box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.55); pointer-events: none; }
.crop-frame.round { border-radius: 50%; }
.crop-row { display: flex; align-items: center; gap: 16px; }
.crop-zoom { flex: 1; display: flex; align-items: center; gap: 12px; color: var(--secondary); }
.crop-zoom button { width: 32px; height: 32px; border: 0; border-radius: 50%; background: none; color: var(--secondary); font-size: 22px; line-height: 1; cursor: pointer; }
.crop-zoom button:hover { color: var(--text); background: var(--surface-2); }
.crop-zoom input { flex: 1; -webkit-appearance: none; appearance: none; height: 4px; border-radius: 2px; background: var(--surface-3); outline: none; }
.crop-zoom input::-webkit-slider-thumb { -webkit-appearance: none; width: 24px; height: 24px; border-radius: 50%; background: #fff; border: 0; cursor: pointer; box-shadow: 0 1px 4px rgba(0,0,0,.4); }
.crop-zoom input::-moz-range-thumb { width: 24px; height: 24px; border-radius: 50%; background: #fff; border: 0; cursor: pointer; }
.crop-zoom input:focus-visible::-webkit-slider-thumb { outline: 2px solid #fff; outline-offset: 3px; }
.crop-prev { flex: none; height: 64px; max-width: 200px; border-radius: 10px; overflow: hidden; background: #0c0c0e; outline: 1px solid var(--separator); }
.crop-prev.round { border-radius: 50%; }
.crop-prev canvas { display: block; width: 100%; height: 100%; }
.crop-shapes { align-self: flex-start; }
.crop-f { display: flex; align-items: center; gap: 10px; padding: 16px 24px calc(16px + env(safe-area-inset-bottom)); border-top: 1px solid var(--separator); margin-top: 12px; }
.crop-f .crop-reset { margin-right: auto; background: none; color: var(--secondary); padding: 0 10px; }
.crop-f .crop-reset:hover { color: var(--text); background: var(--surface-2); }
.crop-f .crop-reset svg { width: 16px; height: 16px; }
.crop-f .primary { width: auto; height: 44px; padding: 0 22px; font-size: 15px; }
@media (max-width: 639px) {
  .crop-body { padding: 16px 16px 4px; }
  .crop-h { padding: 12px 12px 12px 20px; }
  .crop-stage { height: min(46dvh, 360px); }
  .crop-prev { display: none; }
  .crop-f { padding: 12px 16px calc(12px + env(safe-area-inset-bottom)); }
}
`;

const X = '<svg viewBox="0 0 512 512" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="40" d="M368 368L144 144M368 144L144 368"/></svg>';
const UNDO = '<svg viewBox="0 0 512 512" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="36" d="M112 160l-64 64 64 64"/><path d="M64 224h294c58.76 0 106 49.33 106 108v20" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="36"/></svg>';

let el;
function build() {
  if (el) return el;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  el = document.createElement('div'); el.className = 'sheet-bg crop-bg'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'crop-title');
  el.innerHTML = `<div class="sheet crop">
    <div class="crop-h"><h3 id="crop-title">Crop photo</h3><button class="crop-x" type="button" data-c="cancel" aria-label="Close">${X}</button></div>
    <div class="crop-body">
      <div class="crop-stage"><img alt=""><div class="crop-frame"></div></div>
      <div class="seg crop-shapes" hidden></div>
      <div class="crop-row">
        <div class="crop-zoom"><button type="button" data-c="out" aria-label="Zoom out">−</button><input type="range" min="0" max="1000" value="0" aria-label="Zoom"><button type="button" data-c="in" aria-label="Zoom in">+</button></div>
        <div class="crop-prev"><canvas></canvas></div>
      </div>
    </div>
    <div class="crop-f">
      <button class="ghost crop-reset" type="button" data-c="reset">${UNDO}Reset</button>
      <button class="ghost" type="button" data-c="cancel">Cancel</button>
      <button class="primary" type="button" data-c="ok">Use photo</button>
    </div></div>`;
  document.body.appendChild(el);
  return el;
}

export function cropPhoto(bmp, opts = {}) {
  const root = build();
  const stage = root.querySelector('.crop-stage'), img = stage.querySelector('img'), frame = root.querySelector('.crop-frame');
  const range = root.querySelector('input[type=range]'), prev = root.querySelector('.crop-prev'), pc = prev.querySelector('canvas');
  const shapes = root.querySelector('.crop-shapes');
  const W = bmp.width, H = bmp.height, own = W / H;
  root.querySelector('#crop-title').textContent = opts.title || 'Crop photo';
  frame.classList.toggle('round', !!opts.round); prev.classList.toggle('round', !!opts.round);

  // the picture, drawn once into a canvas so the <img> doesn't need a second decode
  const src = document.createElement('canvas'); const big = Math.min(1, 2400 / Math.max(W, H));
  src.width = Math.round(W * big); src.height = Math.round(H * big); src.getContext('2d').drawImage(bmp, 0, 0, src.width, src.height);
  img.src = src.toDataURL('image/jpeg', 0.9); img.width = W; img.height = H;

  let ratio = opts.ratio || own, f, s, smin, x, y; // f: frame box in stage px; s: image scale; x, y: image offset
  const choices = opts.ratio ? null : opts.choices;
  shapes.hidden = !choices;
  if (choices) {
    shapes.innerHTML = choices.map(([l, r], i) => `<button type="button" data-r="${r}" aria-pressed="${i === 0}">${l}</button>`).join('');
    ratio = choices[0][1] || own;
  }

  const layout = (keep) => {
    const sw = stage.clientWidth, sh = stage.clientHeight, pad = sw < 500 ? 16 : 28;
    let fw = sw - pad * 2, fh = fw / ratio; if (fh > sh - pad * 2) { fh = sh - pad * 2; fw = fh * ratio; }
    const old = f && keep ? { cx: (f.x + f.w / 2 - x) / s, cy: (f.y + f.h / 2 - y) / s, z: s / smin } : null;
    f = { x: (sw - fw) / 2, y: (sh - fh) / 2, w: fw, h: fh };
    Object.assign(frame.style, { left: f.x + 'px', top: f.y + 'px', width: fw + 'px', height: fh + 'px' });
    smin = Math.max(fw / W, fh / H);
    if (old) { s = smin * old.z; x = f.x + f.w / 2 - old.cx * s; y = f.y + f.h / 2 - old.cy * s; }
    else { s = smin; x = f.x + (fw - W * s) / 2; y = f.y + (fh - H * s) / 2; }
    prev.style.aspectRatio = String(ratio); pc.width = Math.round(64 * Math.min(ratio, 200 / 64) * 2); pc.height = 128;
    draw();
  };
  const clamp = () => {
    s = Math.min(Math.max(s, smin), smin * 5);
    x = Math.min(f.x, Math.max(x, f.x + f.w - W * s)); y = Math.min(f.y, Math.max(y, f.y + f.h - H * s));
  };
  const rect = () => ({ x: Math.max(0, (f.x - x) / s), y: Math.max(0, (f.y - y) / s), w: Math.min(W, f.w / s), h: Math.min(H, f.h / s) });
  const draw = () => {
    clamp();
    img.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
    range.value = String(Math.round(Math.log(s / smin) / Math.log(5) * 1000));
    const r = rect(), k = src.width / W;
    pc.getContext('2d').drawImage(src, r.x * k, r.y * k, r.w * k, r.h * k, 0, 0, pc.width, pc.height);
  };
  const zoomTo = (ns, cx = f.x + f.w / 2, cy = f.y + f.h / 2) => { ns = Math.min(Math.max(ns, smin), smin * 5); x = cx - (cx - x) * ns / s; y = cy - (cy - y) * ns / s; s = ns; draw(); };

  // drag and pinch
  const pts = new Map(); let last = null;
  const down = (e) => { stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); stage.classList.add('grab'); last = null; };
  const move = (e) => {
    if (!pts.has(e.pointerId)) return;
    const p = pts.get(e.pointerId), dx = e.clientX - p.x, dy = e.clientY - p.y; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) { x += dx; y += dy; draw(); return; }
    const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), r = stage.getBoundingClientRect();
    if (last) zoomTo(s * d / last, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
    last = d;
  };
  const up = (e) => { pts.delete(e.pointerId); last = null; if (!pts.size) stage.classList.remove('grab'); };
  const wheel = (e) => { e.preventDefault(); const r = stage.getBoundingClientRect(); zoomTo(s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), e.clientX - r.left, e.clientY - r.top); };
  stage.onpointerdown = down; stage.onpointermove = move; stage.onpointerup = stage.onpointercancel = up; stage.onwheel = wheel;
  range.oninput = () => zoomTo(smin * Math.pow(5, range.value / 1000));
  shapes.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    shapes.querySelectorAll('button').forEach((y) => y.setAttribute('aria-pressed', String(y === b)));
    ratio = +b.dataset.r || own; layout(false);
  };
  const ro = new ResizeObserver(() => layout(true));

  return new Promise((done) => {
    const finish = (v) => {
      root.classList.remove('open'); document.removeEventListener('keydown', key, true); ro.disconnect();
      document.body.style.overflow = ''; img.removeAttribute('src'); done(v);
    };
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(null); }
      else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); finish(rect()); }
    };
    root.onclick = (e) => {
      const c = e.target.closest('[data-c]')?.dataset.c;
      if (e.target === root || c === 'cancel') finish(null);
      else if (c === 'ok') finish(rect());
      else if (c === 'reset') { if (choices) shapes.querySelector('button').click(); else layout(false); }
      else if (c === 'in') zoomTo(s * 1.25);
      else if (c === 'out') zoomTo(s / 1.25);
    };
    document.addEventListener('keydown', key, true);
    document.body.style.overflow = 'hidden';
    root.classList.add('open');
    requestAnimationFrame(() => { layout(false); ro.observe(stage); root.querySelector('[data-c=ok]').focus(); });
  });
}
