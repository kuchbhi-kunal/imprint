// tappy.fyi/member/<restaurant>/<card id>: what a customer sees when they tap their membership card.
// The restaurant's page (blocks and design from the page editor) with two fixed spots: the member's name, and their
// points and balance, shown once they type the phone number the card is registered to.
// tappy.fyi/member/<restaurant>/demo shows the page with a sample member. Data comes from functions/member-card.mjs.
import { spin } from '/js/spin.js';
import { pageCss, pageBody, pageVars } from '/js/page-render.js';
import { initSliders } from '/js/slider.js';
import { orderThemeCss, imageOkFor } from '/tappy-order/shared.js';
import { memberBlocks, memberTheme, spotHtml, MEMBER_CSS, SAMPLE } from '/tappy-member/shared.js';

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const parts = /^\/member\//.test(location.pathname) ? location.pathname.slice(8).split('/').filter(Boolean) : [];
const addr = (q.get('c') || parts[0] || '').toLowerCase();
const demo = q.get('demo') === '1' || parts[1] === 'demo';
const code = demo ? 'demo' : (q.get('k') || parts[1] || '').toLowerCase();
const KEY = 'tappy-member:' + addr + '/' + code; // the phone number, remembered on this phone only if they ask

async function card(body) {
  const res = await fetch('/.netlify/functions/member-card', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ addr, code, ...body }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

const state = { club: null, code: demo ? '' : code, member: null, saved: '', note: '' };
let blocks = [], theme = {};
function draw() {
  const v = pageVars(theme);
  $('theme').textContent = pageCss(theme) + orderThemeCss(theme) + MEMBER_CSS;
  document.querySelector('meta[name="theme-color"]').content = v.t.bg;
  $('page').innerHTML = pageBody({ slug: state.club.slug, blocks, theme }, { imageOk: imageOkFor(), spot: (b) => spotHtml(b, state) });
  initSliders(document);
  $('loading').hidden = true; $('page').hidden = false;
  const f = $('mp-form');
  if (!f) return;
  const err = f.querySelector('.err');
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.hidden = true;
    const phone = f.elements.phone.value.trim();
    if (phone.replace(/\D/g, '').length < 10) { err.textContent = 'Enter your 10-digit phone number.'; err.hidden = false; return; }
    await spin(f.querySelector('.primary'), async () => {
      try {
        const r = await card({ phone });
        try { if (f.elements.keep.checked) localStorage.setItem(KEY, phone); else localStorage.removeItem(KEY); } catch (_) {}
        state.member = r.member; draw();
      } catch (x) { err.textContent = x.message; err.hidden = false; }
    });
  });
}

async function start() {
  let info;
  try { info = await card({}); } catch (e) { $('loading').textContent = 'Couldn’t load this card. Check your connection and refresh.'; return; }
  if (!info.club || (info.status === 'none' && !demo)) { $('loading').hidden = true; $('gone').hidden = false; return; }
  state.club = info.club; blocks = memberBlocks(info.club); theme = memberTheme(info.club);
  document.title = info.club.name + ' · Membership card';
  if (info.club.slug && info.club.slug !== addr && !q.get('c')) history.replaceState(null, '', '/member/' + info.club.slug + '/' + (code ? code : ''));
  if (demo) state.member = SAMPLE;
  else if (info.status === 'nocard') state.note = 'Tap your ' + info.club.name + ' membership card on your phone to see your ' + ({ points: 'points', balance: 'balance' }[info.club.mode] || 'points and balance') + '.';
  else if (info.status === 'blocked') state.note = 'This card is blocked. Ask the staff at ' + info.club.name + ' for help.';
  else if (info.status !== 'active') state.note = 'This card isn’t set up yet. Ask the staff at ' + info.club.name + ' to give it to you.';
  else try { state.saved = localStorage.getItem(KEY) || ''; } catch (_) {}
  draw();
  if (state.saved) $('mp-form')?.requestSubmit();
}
start();
