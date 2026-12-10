// PDF → image, using pdf.js served from our own site (/vendor/pdfjs, v6.5.438).
// Nothing from a PDF runs as script: the scripting engine and sandbox aren't shipped,
// and pdf.js 6 no longer uses eval for fonts (the CVE-2024-4367 path is gone).
const BASE = '/vendor/pdfjs/';
let ready;
function lib() {
  ready = ready || import(BASE + 'pdf.min.mjs').then((m) => {
    m.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.mjs';
    return m;
  });
  ready.catch(() => { ready = null; });
  return ready;
}

// First page drawn to a PNG data URL, longest side = longSide px.
// background: null keeps empty areas transparent; a colour fills them.
export async function pdfToDataURL(data, longSide, background = null) {
  const pdfjs = await lib();
  const task = pdfjs.getDocument({
    data,
    enableXfa: false,
    standardFontDataUrl: BASE + 'standard_fonts/',
    cMapUrl: BASE + 'cmaps/',
    wasmUrl: BASE + 'wasm/',
    iccUrl: BASE + 'iccs/',
  });
  const doc = await task.promise;
  try {
    const page = await doc.getPage(1), v1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: longSide / Math.max(v1.width, v1.height) });
    const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    const g = c.getContext('2d');
    if (background) { g.fillStyle = background; g.fillRect(0, 0, c.width, c.height); }
    await page.render({ canvas: c, canvasContext: g, viewport: vp, background: background || 'rgba(0,0,0,0)' }).promise;
    return c.toDataURL('image/png');
  } finally {
    task.destroy();
  }
}
