// Print files for an order: every card side drawn by the same renderer customers saw (card-render.js + card.css),
// at 2× print size (85.6 × 54 mm at 600 dpi = 2022 × 1276 px), square corners, pure white stock.
// Gives PNGs per side and one PDF (a page per side, exact card size), all made in the browser.
import { originalUrl, itemImages } from '/js/orders-ui.js';

const C = window.ImprintCard;
export const MM = { w: 85.6, h: 54 };
export const PX = { w: 2022, h: 1276 };

const blobToDataURL = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
const fetchBlob = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); };

/* ---------- styles, with every font inlined (an SVG image can't load anything from outside) ---------- */
let cssReady;
function printCss() {
  cssReady = cssReady || (async () => {
    let css = [
      '@font-face{font-family:"Suisse Intl";src:url("/fonts/SuisseIntl-Regular.woff2") format("woff2");font-weight:400}',
      '@font-face{font-family:"Suisse Intl";src:url("/fonts/SuisseIntl-Medium.woff2") format("woff2");font-weight:500}',
      '@font-face{font-family:"Suisse Intl";src:url("/fonts/SuisseIntl-SemiBold.woff2") format("woff2");font-weight:600 700}',
    ].join('\n') + '\n' + (await (await fetch('/css/card.css')).text());
    const urls = [...new Set([...css.matchAll(/url\("([^"]+\.woff2)"\)/g)].map((m) => m[1]))];
    for (const u of urls) css = css.split('url("' + u + '")').join('url("' + (await blobToDataURL(await fetchBlob(u))) + '")');
    return css + `
      .print-root { width: ${PX.w}px; height: ${PX.h}px; font-family: "Suisse Intl", sans-serif; -webkit-font-smoothing: antialiased; }
      .print-root .card { width: ${PX.w}px; height: ${PX.h}px; border-radius: 0; box-shadow: none; background: #fff; }`;
  })();
  cssReady.catch(() => { cssReady = null; });
  return cssReady;
}

/* ---------- the customer's files, at full quality ---------- */
let pdfjsReady;
function pdfjs() {
  pdfjsReady = pdfjsReady || new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'; ok(window.pdfjsLib); };
    s.onerror = () => { pdfjsReady = null; no(new Error('pdf.js')); };
    document.head.appendChild(s);
  });
  return pdfjsReady;
}
async function pdfToDataURL(blob, longSide) {
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise; // isEvalSupported off: blocks CVE-2024-4367 (malicious PDFs running script)
  const page = await doc.getPage(1), v1 = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: longSide / Math.max(v1.width, v1.height) });
  const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: g, viewport: vp }).promise;
  return c.toDataURL('image/png');
}
// Originals for print (PDFs drawn at full size). Falls back to the preview if an original can't be read.
async function printImages(item) {
  const out = {}, previews = await itemImages(item);
  await Promise.all(Object.entries(item.files || {}).map(async ([k, f]) => {
    try {
      const u = await originalUrl(f); if (!u) throw new Error('missing');
      const blob = await fetchBlob(u);
      out[k] = f.type === 'application/pdf' ? await pdfToDataURL(blob, k === 'front' || k === 'back' ? PX.w * 1.25 : 1400) : await blobToDataURL(blob);
    } catch (e) {
      console.warn('print: using preview for', k, e);
      if (previews[k]) out[k] = await blobToDataURL(await fetchBlob(previews[k])).catch(() => null);
    }
  }));
  return out;
}

/* ---------- one card side → canvas ---------- */
async function rasterize(face) {
  const css = await printCss();
  const root = document.createElement('div');
  root.className = 'print-root';
  const st = document.createElement('style'); st.textContent = css; root.appendChild(st);
  const card = document.createElement('div'); C.paint(card, face); root.appendChild(card);
  const xhtml = new XMLSerializer().serializeToString(root);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${PX.w}" height="${PX.h}"><foreignObject x="0" y="0" width="${PX.w}" height="${PX.h}">${xhtml}</foreignObject></svg>`;
  // A data: URL, not a blob: URL: Chrome treats a blob-loaded SVG with HTML inside as foreign and locks the canvas.
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode();
  await new Promise((r) => setTimeout(r, 60)); // let the embedded fonts settle
  const c = document.createElement('canvas'); c.width = PX.w; c.height = PX.h;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, PX.w, PX.h);
  g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, PX.w, PX.h);
  return c;
}

// Every side of every design, in print order: design 1 front, design 1 back, design 2 front, …
export async function renderOrder(order, onProgress) {
  const sides = [];
  const total = order.items.length * 2;
  for (let i = 0; i < order.items.length; i++) {
    const it = order.items[i];
    const imgs = await printImages(it);
    for (const side of ['front', 'back']) {
      const face = (side === 'front' ? C.front : C.back)(it.design, imgs, { placeholder: false });
      sides.push({ item: i, side, qty: it.qty, canvas: await rasterize(face) });
      if (onProgress) onProgress(sides.length, total);
    }
  }
  return sides;
}

export const pngBlob = (canvas) => new Promise((ok) => canvas.toBlob(ok, 'image/png'));

/* ---------- PDF: one page per side, exact card size, lossless images ---------- */
async function deflate(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate')); // zlib, what PDF's FlateDecode expects
  return new Uint8Array(await new Response(s).arrayBuffer());
}
function rgb(canvas) {
  const d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  const out = new Uint8Array(canvas.width * canvas.height * 3);
  for (let i = 0, j = 0; i < d.length; i += 4, j += 3) { out[j] = d[i]; out[j + 1] = d[i + 1]; out[j + 2] = d[i + 2]; }
  return out;
}
export async function pdfBlob(sides, title) {
  const pt = (mm) => +(mm * 72 / 25.4).toFixed(3);
  const W = pt(MM.w), H = pt(MM.h);
  const enc = new TextEncoder();
  const parts = [], offsets = [];
  let size = 0;
  const put = (p) => { const b = typeof p === 'string' ? enc.encode(p) : p; parts.push(b); size += b.length; };
  const obj = (n, body) => { offsets[n] = size; put(`${n} 0 obj\n`); body(); put('\nendobj\n'); };

  put('%PDF-1.4\n'); put(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // binary marker line
  const n = sides.length, pageIds = sides.map((_, i) => 4 + i * 3);
  obj(1, () => put('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => put(`<< /Type /Pages /Count ${n} /Kids [${pageIds.map((id) => id + ' 0 R').join(' ')}] >>`));
  const t = String(title || 'imprint print file').replace(/[()\\]/g, '');
  obj(3, () => put(`<< /Title (${t}) /Producer (imprint) >>`));
  for (let i = 0; i < n; i++) {
    const p = pageIds[i], c = p + 1, im = p + 2;
    obj(p, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /TrimBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${c} 0 R >>`));
    const content = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
    obj(c, () => put(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    const data = await deflate(rgb(sides[i].canvas));
    obj(im, () => {
      put(`<< /Type /XObject /Subtype /Image /Width ${sides[i].canvas.width} /Height ${sides[i].canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${data.length} >>\nstream\n`);
      put(data); put('\nendstream');
    });
  }
  const count = 4 + n * 3, xref = size;
  put(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let k = 1; k < count; k++) put(String(offsets[k]).padStart(10, '0') + ' 00000 n \n');
  put(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
