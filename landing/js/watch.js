// "See how it works": the video popup and the site's video player. Used by the home page (hero button) and the
// app page. Pages add a button with id="watch-open" (or data-watch-open) and load /css/watch.css + this script.
// The popup's markup lives here, so every page shows the same video and steps.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  if (!$('watch')) document.body.insertAdjacentHTML('beforeend', "<div class=\"sheet-bg\" id=\"watch\" role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"watch-title\">\n<div class=\"sheet watch\">\n<div class=\"grabber\"></div>\n<button class=\"sheet-x\" id=\"watch-x\" type=\"button\" aria-label=\"Close\"><svg viewBox=\"0 0 512 512\" fill=\"currentColor\" width=\"18\" height=\"18\" aria-hidden=\"true\"><path d=\"M289.94 256l95-95A24 24 0 00351 127l-95 95-95-95a24 24 0 00-34 34l95 95-95 95a24 24 0 1034 34l95-95 95 95a24 24 0 0034-34z\"/></svg></button>\n<h3 id=\"watch-title\">How your imprint card works</h3>\n<div class=\"watch-video vp\" id=\"watch-box\">\n<video id=\"watch-video\" controls playsinline preload=\"none\" data-poster=\"/video/how-it-works.jpg\">\n<source src=\"/video/how-it-works.mp4\" type=\"video/mp4\">\n</video>\n<div class=\"watch-soon\"><svg viewBox=\"0 0 512 512\" fill=\"currentColor\" aria-hidden=\"true\"><path d=\"M448 256c0-106-86-192-192-192S64 150 64 256s86 192 192 192 192-86 192-192z\" fill=\"none\" stroke=\"currentColor\" stroke-miterlimit=\"10\" stroke-width=\"32\"/><path d=\"M216.32 334.44l114.45-69.14a10.89 10.89 0 000-18.6l-114.45-69.14a10.78 10.78 0 00-16.32 9.31v138.26a10.78 10.78 0 0016.32 9.31z\"/></svg>Video coming soon</div>\n</div>\n<ol>\n<li><div><b>Your card arrives</b><span>Packed in a folder with setup instructions inside.</span></div></li>\n<li><div><b>Get the imprint app</b><span>From the App Store or Google Play. <a class=\"note-link\" href=\"/app/\">Get the app</a></span></div></li>\n<li><div><b>Write your card</b><span>Add a link, number or SMS in the app, then hold the card to your phone: the back on Android, the top edge next to the camera on iPhone.</span></div></li>\n<li><div><b>Tap to share</b><span>Anyone with an NFC phone taps your card to open it.</span></div></li>\n</ol>\n<button class=\"primary\" type=\"button\" id=\"watch-ok\">Got it</button>\n</div>\n</div>");

  /* ---------- video player: a centre play/pause button and a rounded bar instead of the browser's controls ---------- */
      var I = { play: '<path d="M133 440a35.37 35.37 0 01-17.5-4.67c-12-6.8-19.46-20-19.46-34.33V111c0-14.37 7.46-27.53 19.46-34.33a35.13 35.13 0 0135.77.45l247.85 148.36a36 36 0 010 61l-247.89 148.4A35.5 35.5 0 01133 440z"/>', pause: '<path d="M208 432h-48a16 16 0 01-16-16V96a16 16 0 0116-16h48a16 16 0 0116 16v320a16 16 0 01-16 16zM352 432h-48a16 16 0 01-16-16V96a16 16 0 0116-16h48a16 16 0 0116 16v320a16 16 0 01-16 16z"/>',
        full: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32" d="M432 320v112H320M421.8 421.77L304 304M80 192V80h112M90.2 90.23L208 208M320 80h112v112M421.77 90.2L304 208M192 432H80V320M90.23 421.8L208 304"/>' };
      var svg = function (n) { return '<svg viewBox="0 0 512 512" fill="currentColor" aria-hidden="true">' + I[n] + '</svg>'; };
      var fmt = function (t) { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ':' + ('0' + t % 60).slice(-2); };
      document.querySelectorAll('.vp').forEach(function (box) {
        var v = box.querySelector('video'); if (!v) return;
        v.controls = false; v.removeAttribute('controls');
        box.insertAdjacentHTML('beforeend', '<button class="vp-big" type="button" aria-label="Play">' + svg('play') + '</button>' +
          '<div class="vp-bar"><button class="vp-pp" type="button" aria-label="Play">' + svg('play') + '</button><span class="vp-time">0:00 / 0:00</span>' +
          '<div class="vp-track" role="slider" tabindex="0" aria-label="Seek" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="vp-fill"></div><div class="vp-thumb"></div></div>' +
          '<button class="vp-fs" type="button" aria-label="Full screen">' + svg('full') + '</button></div>');
        var big = box.querySelector('.vp-big'), pp = box.querySelector('.vp-pp'), time = box.querySelector('.vp-time'),
            track = box.querySelector('.vp-track'), fill = box.querySelector('.vp-fill'), thumb = box.querySelector('.vp-thumb'), fs = box.querySelector('.vp-fs');
        var hideT = 0, pending = null;
        function show() { box.classList.add('show'); clearTimeout(hideT); hideT = setTimeout(function () { if (!box.classList.contains('drag')) box.classList.remove('show'); }, 2200); }
        function sync() {
          var on = !v.paused && !v.ended; box.classList.toggle('playing', on);
          [big, pp].forEach(function (b) { b.innerHTML = svg(on ? 'pause' : 'play'); b.setAttribute('aria-label', on ? 'Pause' : 'Play'); });
        }
        function draw(t) {
          var d = v.duration || 0, r = d ? Math.min(1, Math.max(0, t / d)) : 0;
          fill.style.width = r * 100 + '%'; thumb.style.left = r * 100 + '%';
          time.textContent = fmt(t) + ' / ' + fmt(d); track.setAttribute('aria-valuenow', Math.round(r * 100));
        }
        function toggle() { if (v.paused || v.ended) { if (v.ended) v.currentTime = 0; var p = v.play(); if (p) p.catch(function () {}); } else v.pause(); show(); }
        function seekTo(r) {
          if (!v.duration) { pending = r; if (v.preload === 'none') { v.preload = 'auto'; v.load(); } return; }
          var t = r * v.duration; v.currentTime = t; draw(t);
        }
        v.addEventListener('play', function () { box.classList.add('started'); sync(); show(); });
        v.addEventListener('pause', sync); v.addEventListener('ended', function () { sync(); box.classList.add('show'); });
        v.addEventListener('loadedmetadata', function () { if (pending != null) { var r = pending; pending = null; seekTo(r); } draw(v.currentTime); });
        v.addEventListener('timeupdate', function () { if (!box.classList.contains('drag')) draw(v.currentTime); });
        big.addEventListener('click', function (e) { e.stopPropagation(); toggle(); });
        pp.addEventListener('click', function (e) { e.stopPropagation(); toggle(); });
        // Mouse: a click on the picture plays/pauses. Touch: the first tap brings the controls back.
        v.addEventListener('pointerup', function (e) { if (e.pointerType === 'mouse' || !box.classList.contains('playing') || box.classList.contains('show')) toggle(); else show(); });
        box.addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse') show(); });
        box.addEventListener('mouseleave', function () { if (box.classList.contains('playing')) { clearTimeout(hideT); box.classList.remove('show'); } });
        function ratio(e) { var b = track.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)); }
        track.addEventListener('pointerdown', function (e) { e.preventDefault(); track.setPointerCapture(e.pointerId); box.classList.add('drag', 'show'); clearTimeout(hideT); seekTo(ratio(e)); });
        track.addEventListener('pointermove', function (e) { if (box.classList.contains('drag')) seekTo(ratio(e)); });
        var end = function () { if (box.classList.contains('drag')) { box.classList.remove('drag'); show(); } };
        track.addEventListener('pointerup', end); track.addEventListener('pointercancel', end);
        track.addEventListener('keydown', function (e) {
          var step = e.key === 'ArrowRight' ? 5 : e.key === 'ArrowLeft' ? -5 : 0; if (!step || !v.duration) return;
          e.preventDefault(); v.currentTime = Math.min(v.duration, Math.max(0, v.currentTime + step)); draw(v.currentTime); show();
        });
        fs.addEventListener('click', function (e) {
          e.stopPropagation();
          if (document.fullscreenElement) document.exitFullscreen();
          else if (box.requestFullscreen) box.requestFullscreen();
          else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
        });
        sync(); draw(0);
      });

  /* ---------- the popup ---------- */
  var wv = $('watch-video');
  wv.querySelector('source').addEventListener('error', function () { $('watch-box').classList.add('missing'); });
  wv.addEventListener('loadedmetadata', function () { if (wv.videoWidth && wv.videoHeight) $('watch-box').style.aspectRatio = wv.videoWidth + ' / ' + wv.videoHeight; });
  var from = null;
  function open() { from = document.activeElement; document.documentElement.classList.add('sheet-open'); $('watch').classList.add('open'); if (!wv.poster) wv.poster = wv.dataset.poster; if (wv.preload === 'none') { wv.preload = 'metadata'; wv.load(); } $('watch-ok').focus(); }
  function close() { wv.pause(); document.documentElement.classList.remove('sheet-open'); $('watch').classList.remove('open'); if (from && from.offsetParent) from.focus({ preventScroll: true }); }
  document.addEventListener('click', function (e) { if (e.target.closest('#watch-open, [data-watch-open]')) open(); });
  $('watch-x').addEventListener('click', close);
  $('watch-ok').addEventListener('click', close);
  $('watch').addEventListener('click', function (e) { if (e.target === $('watch')) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('watch').classList.contains('open')) close(); });
  // imprint.3ambuilds.com/how-it-works redirects to /?watch: open the popup, then tidy the address bar.
  if (/[?&]watch\b/.test(location.search) || location.hash === '#watch') { open(); history.replaceState(null, '', location.pathname); }
})();
