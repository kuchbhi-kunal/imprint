// The sign-in box for tappy.fyi/order and tappy.fyi/member: just a username and a password (imprint sets up each
// restaurant's login), and under it "Want this for your restaurant or café?", which opens a request form.
// Google sign-in shows only on the admin pages, for imprint's own accounts.
import { spin } from '/js/spin.js';
import { signIn, signInWithGoogle, api } from '/js/fb.js';

const OWNER_DOMAIN = 'owners.tappy.fyi';
const loginEmail = (v) => { v = String(v || '').trim().toLowerCase(); return v.includes('@') ? v : v + '@' + OWNER_DOMAIN; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const GOOGLE = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

const CSS = `
.ta { max-width: 360px; margin: 0 auto; display: flex; flex-direction: column; gap: 10px; }
.ta h1 { text-align: center; margin: 6px 0 14px; }
.ta form { display: flex; flex-direction: column; gap: 10px; }
.ta .primary { margin-top: 6px; }
.ta-lead { text-align: center; color: var(--secondary); font-size: 15px; margin-top: 18px; }
.ta-lead button { background: none; border: 0; padding: 0; font: inherit; color: var(--text); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
.lead-sheet h3 { margin-bottom: 6px; }
.lead-sheet > p { margin-bottom: 16px; }
.lead-sheet form { display: flex; flex-direction: column; gap: 12px; }
.lead-sheet .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.lead-sheet .seg { display: grid; width: 100%; }
.lead-sheet textarea.input { min-height: 84px; padding-top: 12px; resize: vertical; }
.lead-sheet .hp { position: absolute; left: -9999px; width: 1px; height: 1px; opacity: 0; }
.lead-sheet .acts { display: flex; gap: 10px; margin-top: 4px; }
.lead-sheet .acts .primary { flex: 1; }
.lead-done { text-align: center; padding: 18px 0 6px; }
.lead-done p { margin: 8px 0 18px; }
@media (max-width: 420px) { .lead-sheet .two { grid-template-columns: 1fr; } }
`;

// Puts the sign-in box in `el`. product: 'order' | 'member' (what the request form asks for by default).
// onStart / onFail tell the page a sign-in is in progress (so it doesn't redraw underneath); onDone runs after it.
export function mountSignIn(el, { product, eyebrow, admin = false, onStart = () => {}, onFail = () => {}, onDone = () => location.reload() }) {
  if (!document.getElementById('ta-css')) document.head.insertAdjacentHTML('beforeend', '<style id="ta-css">' + CSS + '</style>');
  el.innerHTML = `<div class="ta">
      <p class="eyebrow" style="text-align:center">${esc(eyebrow)}</p>
      <h1>Sign in</h1>
      <form novalidate>
        <input class="input" name="user" type="text" placeholder="Username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="120" />
        <input class="input" name="password" type="password" placeholder="Password" autocomplete="current-password" maxlength="100" />
        <p class="err" role="alert" hidden></p>
        <button class="primary" type="submit">Sign in</button>
      </form>
      ${admin ? '<div class="or">or</div><button class="primary google" type="button">' + GOOGLE + 'Continue with Google</button>' : ''}
      <p class="ta-lead">Want this for your restaurant or café? <button type="button">Fill in the form</button></p>
    </div>`;
  const f = el.querySelector('form'), msg = el.querySelector('.err'), go = f.querySelector('.primary');
  const say = (t) => { msg.textContent = t || ''; msg.hidden = !t; };
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); say('');
    const u = f.elements.user.value.trim(), p = f.elements.password.value;
    if (!u || !p) return say('Enter your username and password.');
    onStart();
    await spin(go, async () => {
      try { await signIn(loginEmail(u), p); onDone(); }
      catch (err) { onFail(); say(u.includes('@') ? err.message : err.message.replace(/email and password|email or password/i, 'username and password')); }
    });
  });
  const g = el.querySelector('.google');
  if (g) g.addEventListener('click', async () => {
    say(''); onStart();
    await spin(g, async () => { try { await signInWithGoogle(); onDone(); } catch (err) { onFail(); say(err.message); } });
  });
  el.querySelector('.ta-lead button').addEventListener('click', () => openLead(product));
}

/* ---------- the request form ---------- */
let sheet = null;
export function openLead(product = 'order') {
  if (!document.getElementById('ta-css')) document.head.insertAdjacentHTML('beforeend', '<style id="ta-css">' + CSS + '</style>');
  if (!sheet) {
    sheet = document.createElement('div');
    sheet.className = 'sheet-bg'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-labelledby', 'lead-title');
    document.body.appendChild(sheet);
    sheet.addEventListener('click', (e) => { if (e.target === sheet) close(); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheet.classList.contains('open')) close(); });
  }
  draw(product);
  sheet.classList.add('open');
  sheet.querySelector('input[name="name"]')?.focus();
}
const close = () => sheet.classList.remove('open');

function draw(product) {
  sheet.innerHTML = `<div class="sheet lead-sheet">
    <h3 id="lead-title">Get tappy for your place</h3>
    <p class="muted">Tell us a little and we’ll call you to set it up.</p>
    <form novalidate>
      <div class="seg" role="group" aria-label="What you’re interested in">
        <button type="button" data-p="order" aria-pressed="${product !== 'member'}">Table ordering</button>
        <button type="button" data-p="member" aria-pressed="${product === 'member'}">Membership cards</button>
      </div>
      <input class="input" name="name" placeholder="Your name" autocomplete="name" maxlength="80" />
      <input class="input" name="business" placeholder="Restaurant or café name" autocomplete="organization" maxlength="100" />
      <div class="two">
        <input class="input" name="city" placeholder="City" autocomplete="address-level2" maxlength="60" />
        <input class="input" name="phone" type="tel" placeholder="Phone" inputmode="tel" autocomplete="tel" maxlength="20" />
      </div>
      <input class="input" name="email" type="email" placeholder="Email (optional)" autocomplete="email" maxlength="120" />
      <textarea class="input" name="message" placeholder="Anything else? (optional)" maxlength="1000"></textarea>
      <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" />
      <p class="err" role="alert" hidden></p>
      <div class="acts"><button class="ghost" type="button" data-close>Cancel</button><button class="primary" type="submit">Send</button></div>
    </form>
  </div>`;
  const f = sheet.querySelector('form'), msg = f.querySelector('.err');
  let p = product === 'member' ? 'member' : 'order';
  f.querySelector('.seg').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    p = b.dataset.p; f.querySelectorAll('.seg button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  });
  sheet.querySelector('[data-close]').addEventListener('click', close);
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); msg.hidden = true;
    const v = Object.fromEntries(['name', 'business', 'city', 'phone', 'email', 'message', 'website'].map((k) => [k, f.elements[k].value.trim()]));
    const err = !v.name ? 'Enter your name.' : !v.business ? 'Enter your restaurant or café’s name.' : !/^\+?\d{10,13}$/.test(v.phone.replace(/[\s()-]/g, '')) ? 'Enter a phone number we can call.' : '';
    if (err) { msg.textContent = err; msg.hidden = false; return; }
    await spin(f.querySelector('.primary'), async () => {
      try {
        await api('lead', { product: p, ...v });
        sheet.querySelector('.sheet').innerHTML = `<div class="lead-done"><h3>Thanks, ${esc(v.name.split(' ')[0])}</h3>
          <p class="muted">We’ll call you on ${esc(v.phone)} soon.</p><button class="primary" type="button" data-close>Done</button></div>`;
        sheet.querySelector('[data-close]').addEventListener('click', close);
      } catch (x) { msg.textContent = x.message; msg.hidden = false; }
    });
  });
}
