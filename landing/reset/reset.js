// Our own "choose a new password" page. The reset email links here with ?oobCode=…
import { auth, resetPassword } from '/js/fb.js';
import { spin } from '/js/spin.js';
import { verifyPasswordResetCode, confirmPasswordReset } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';

const $ = (id) => document.getElementById(id);
const code = new URLSearchParams(location.search).get('oobCode') || '';
const show = (id) => { for (const s of ['loading', 'form-box', 'done-box', 'bad-box']) $(s).hidden = s !== id; };
const form = $('reset-form');

(async () => {
  if (!code) { show('bad-box'); return; }
  try {
    const email = await verifyPasswordResetCode(auth, code);
    $('who').textContent = email; $('email-hint').value = email; // lets password managers save it against the right account
    show('form-box'); form.elements.password.focus();
  } catch (_) { show('bad-box'); }
})();

$('show').addEventListener('click', () => {
  const vis = form.elements.password.type === 'password';
  for (const n of ['password', 'again']) form.elements[n].type = vis ? 'text' : 'password';
  $('show').textContent = vis ? 'Hide' : 'Show';
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const pw = form.elements.password.value, again = form.elements.again.value;
  $('msg').textContent = '';
  if (pw.length < 8) { $('msg').textContent = 'Use at least 8 characters for your password.'; return; }
  if (pw !== again) { $('msg').textContent = 'The two passwords don’t match.'; return; }
  await spin($('save'), async () => {
    try { await confirmPasswordReset(auth, code, pw); show('done-box'); }
    catch (err) {
      if (['auth/expired-action-code', 'auth/invalid-action-code'].includes(err.code)) show('bad-box');
      else $('msg').textContent = err.code === 'auth/weak-password' ? 'Pick a stronger password.' : 'Couldn’t save it. Please try again.';
    }
  });
});

// Expired link: send a fresh one without going back to the sign-in page.
// Same reply whether or not the email has an account (nobody can probe for accounts).
$('again-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, err = $('again-msg');
  err.hidden = true;
  await spin($('again-go'), async () => {
    try {
      await resetPassword(f.elements.email.value);
      f.hidden = true;
      $('again-ok').textContent = 'If that email has an account, a new link is on its way. Check your inbox (and spam) in a minute.';
      $('again-ok').hidden = false;
    } catch (x) {
      err.textContent = x.message || 'Couldn’t send it. Please try again.'; err.hidden = false;
    }
  });
});
