// The site's confirm / message dialog (site.css .sheet.ask), for pages that don't have one in their HTML.
// ask(title, text, ok, danger, alone) -> Promise<boolean>. alone: just one button (a message, not a question).

let bg = null;
function build() {
  bg = document.createElement('div');
  bg.className = 'sheet-bg'; bg.setAttribute('role', 'dialog'); bg.setAttribute('aria-modal', 'true'); bg.setAttribute('aria-labelledby', 'ask-js-title');
  bg.innerHTML = '<div class="sheet ask"><h3 id="ask-js-title"></h3><p class="muted"></p>'
    + '<div class="ask-actions"><button class="primary" type="button" data-ok>OK</button><button class="ghost" type="button" data-no>Cancel</button></div></div>';
  document.body.appendChild(bg);
}

export function ask(title, text, ok, danger, alone) {
  if (!bg) build();
  return new Promise((done) => {
    const okb = bg.querySelector('[data-ok]'), nob = bg.querySelector('[data-no]'), p = bg.querySelector('p');
    bg.querySelector('h3').textContent = title;
    p.textContent = text || ''; p.hidden = !text;
    okb.textContent = ok || (alone ? 'Got it' : 'OK'); okb.classList.toggle('danger', !!danger); nob.hidden = !!alone;
    const end = (v) => { bg.classList.remove('open'); removeEventListener('keydown', key); okb.onclick = nob.onclick = bg.onclick = null; done(v); };
    const key = (e) => { if (e.key === 'Escape') end(false); };
    okb.onclick = () => end(true); nob.onclick = () => end(false);
    bg.onclick = (e) => { if (e.target === bg) end(false); };
    addEventListener('keydown', key);
    bg.classList.add('open'); (alone ? okb : nob).focus();
  });
}
// A message with one button.
export const tell = (title, text) => ask(title, text, 'Got it', false, true);
