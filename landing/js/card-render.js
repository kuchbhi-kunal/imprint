/* Draws an imprint card from its design settings. Used by the shop builder, the cart, order pages and the admin
   dashboard, so a card looks the same everywhere. Text is always escaped and colours are checked, so a design
   saved by a customer can't inject anything into the dashboard. Needs /css/card.css (and qrcode-generator for QR backs).
   Classic script: exposes window.ImprintCard. */
(function () {
  var TEMPLATES = [
    { id: 'mono', name: 'Business', pos: 'bl', text: ['Your Name', 'Founder, Your Company', 'yourcompany.com'] },
    { id: 'ridge', name: 'Portfolio', pos: 'bl', text: ['Your Name', 'Visual Designer', 'Tap to see my work'] },
    { id: 'paper', name: 'Menu', pos: 'c', text: ['Café Name', 'Tap for the menu', 'Open 8 am to 11 pm'] },
    { id: 'line', name: 'Creator', pos: 'c', text: ['@yourhandle', 'Creator', 'Tap to follow'] },
  ];
  var INKS = [
    { id: 'black', name: 'Black', hex: '#111111' },
    { id: 'navy', name: 'Navy', hex: '#1f2a44' },
    { id: 'forest', name: 'Forest', hex: '#23402f' },
    { id: 'burgundy', name: 'Burgundy', hex: '#6b1f2a' },
    { id: 'coffee', name: 'Coffee', hex: '#5a3a22' },
  ];
  var FONTS = { modern: 'Modern', classic: 'Classic', elegant: 'Elegant', mono: 'Mono', bold: 'Bold', friendly: 'Friendly',
    inter: 'Neutral', allo: 'Allo', jakarta: 'Startup', fraunces: 'Editorial', newsreader: 'Literary', bodoni: 'Fashion', playfair: 'Luxury', caslon: 'Heritage', cinzel: 'Engraved', marcellus: 'Carved', syne: 'Creative', bricolage: 'Quirky', caveat: 'Handwritten', pinyon: 'Script' };
  var POS = { tl: 'Top left', c: 'Centre', bl: 'Bottom left' };
  var BACKS = { imprint: 'imprint logo', logo: 'Your logo', qr: 'QR code', blank: 'Blank' };
  var pick = function (v, allowed, dflt) { return allowed.indexOf(v) >= 0 ? v : dflt; };

  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var hex = function (h) { return /^#[0-9a-f]{6}$/i.test(h || '') ? h : '#111111'; };
  // Only our own image sources: blob:/data: previews in the browser, or https Firebase Storage links.
  var src = function (u) { return typeof u === 'string' && /^(blob:|data:image\/|https:\/\/|http:\/\/(localhost|127\.0\.0\.1)[:/])/.test(u) ? u.replace(/"/g, '%22') : ''; };
  var MARK = '<svg class="mark" viewBox="330 280 362 462" fill="none" stroke="currentColor" stroke-width="32" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M513 298H412Q348 298 348 362V650"/><path d="M612 298Q675 306 675 368V660Q675 725 610 725H486Q420 725 420 660V572"/>' +
    '<path d="M420 452V428Q420 380 466 380H566Q602 380 602 418V600Q602 642 560 642H526Q494 642 494 612V510"/>' +
    '<rect x="456" y="478" width="70" height="56" rx="9" fill="currentColor" stroke="none"/></svg>';
  var EMPTY = function (label) { return '<div class="art-empty"><ion-icon name="image-outline"></ion-icon>' + esc(label) + '</div>'; };

  function qrSvg(text) {
    if (!window.qrcode || !text) return '';
    var url = /^https?:\/\//i.test(text) ? text : 'https://' + text;
    try { var q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); }
    catch (e) { return ''; }
  }

  // d: { name, line2, line3, flogo, logo (image url or null) }; opts.placeholder shows "Logo" boxes when no logo yet.
  function templateHTML(t, d, opts) {
    var ph = !opts || opts.placeholder !== false;
    var name = esc(d.name || (ph ? 'Your Name' : '')), l2 = esc(d.line2 || ''), l3 = esc(d.line3 || '');
    var lines = '<div class="name">' + name + '</div>' + (l2 ? '<div class="line2">' + l2 + '</div>' : '') + (l3 ? '<div class="line3">' + l3 + '</div>' : '');
    var logoSrc = src(d.logo);
    var logo = function (cls) {
      if (d.flogo === 'none') return '';
      if (!logoSrc && !ph) return '';
      return '<div class="flogo ' + cls + '">' + (logoSrc ? '<img alt="" draggable="false" src="' + logoSrc + '">' : '<span class="lg-ph">Logo</span>') + '</div>';
    };
    if (t === 'mono') return '<div class="face"><div class="top">' + logo('corner') + '</div><div>' + lines + '</div></div>';
    if (t === 'ridge') return logo('big') + '<div class="face">' + lines + '</div>';
    if (t === 'paper') return '<div class="face">' + lines + '</div>' + logo('foot');
    if (t === 'line') return '<div class="face">' + logo('circle') + '<div>' + lines + '</div></div>';
    return '';
  }

  // design: { mode, template, font, pos, ink, flogo, back, qr, name, line2, line3 }
  // imgs:   { front, back, logo, blogo } image urls (previews), any may be missing
  // opts:   { placeholder: true } in the builder (shows "Your front design" etc.), false for finished cards
  function front(design, imgs, opts) {
    imgs = imgs || {}; var ph = !opts || opts.placeholder !== false;
    if (design.mode === 'template') {
      var t = pick(design.template, ['mono', 'ridge', 'paper', 'line'], 'mono');
      return {
        className: 'card white t-' + t + ' f-' + pick(design.font, Object.keys(FONTS), 'modern') + ' pos-' + pick(design.pos, ['tl', 'c', 'bl'], 'bl'),
        color: hex(design.ink),
        html: templateHTML(t, { name: design.name, line2: design.line2, line3: design.line3, flogo: design.flogo, logo: imgs.logo }, opts),
      };
    }
    var a = src(imgs.front);
    return { className: 'card white', color: '', html: a ? '<img class="art" alt="Front design" draggable="false" src="' + a + '">' : (ph ? EMPTY('Your front design') : '') };
  }

  function back(design, imgs, opts) {
    imgs = imgs || {}; var ph = !opts || opts.placeholder !== false;
    var r = { className: 'card back white', color: '', html: '' };
    if (design.mode === 'template') {
      r.color = hex(design.ink);
      var b = design.back;
      if (b === 'imprint') r.html = '<div class="back-brand">' + MARK + '<span>imprint</span></div>';
      else if (b === 'logo') { var l = src(imgs.blogo); r.html = l ? '<div class="back-logo"><img alt="Logo" draggable="false" src="' + l + '"></div>' : (ph ? EMPTY('Your logo') : ''); }
      else if (b === 'qr') r.html = '<div class="back-qr">' + qrSvg(design.qr) + '<span>' + esc(String(design.qr || '').replace(/^https?:\/\//, '')) + '</span></div>';
      return r;
    }
    var a = src(imgs.back);
    r.html = a ? '<img class="art" alt="Back design" draggable="false" src="' + a + '">' : (ph ? EMPTY('Your back design') : '');
    return r;
  }

  function paint(el, face) { el.className = face.className; el.style.color = face.color; el.innerHTML = face.html; return el; }
  function el(face) { return paint(document.createElement('div'), face); }

  // A small card that flips on click / hover, for lists (cart, orders, admin).
  function flipCard(design, imgs, opts) {
    var w = document.createElement('div'); w.className = 'mini-card';
    w.innerHTML = '<div class="mini-flipper"></div>';
    var f = w.firstChild;
    f.appendChild(el(front(design, imgs, opts || { placeholder: false })));
    f.appendChild(el(back(design, imgs, opts || { placeholder: false })));
    w.addEventListener('click', function () { w.classList.toggle('flipped'); });
    return w;
  }

  // Plain words for a design, for summaries and the dashboard.
  function describe(d) {
    if (d.mode !== 'template') return { title: 'Custom design', lines: [] };
    var t = TEMPLATES.filter(function (x) { return x.id === d.template; })[0];
    var ink = INKS.filter(function (i) { return i.hex === String(d.ink).toLowerCase(); })[0];
    return {
      title: (t ? t.name : 'Template') + ' template',
      lines: [
        FONTS[d.font] + ' font', (ink ? ink.name : String(d.ink).toUpperCase()) + ' ink', POS[d.pos] + ' text',
        'Back: ' + BACKS[d.back] + (d.back === 'qr' ? ' (' + d.qr + ')' : ''), d.flogo === 'none' ? 'No front logo' : 'Front logo',
      ],
    };
  }

  window.ImprintCard = {
    TEMPLATES: TEMPLATES, INKS: INKS, FONTS: FONTS, POS: POS, BACKS: BACKS,
    esc: esc, qrSvg: qrSvg, templateHTML: templateHTML, front: front, back: back, paint: paint, el: el, flipCard: flipCard, describe: describe, MARK: MARK,
  };
})();
