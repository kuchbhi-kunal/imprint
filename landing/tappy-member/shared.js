// tappy.fyi/member: the member card page, shared by the card page itself (card.js) and the page editor's preview.
// The page is blocks and a design (clubs/{id}.page, made in the page editor) with two fixed spots that can be moved
// and restyled but never removed: 'membername' (who the card belongs to) and 'memberpoints' (points and balance; before
// the phone number is entered, the place to enter it).
import { newId, textStyle, esc } from '/js/page-render.js';
import { LOCAL } from '/js/config.js';

// The page with a sample member (no real card needed): for the dashboard's preview and for showing restaurants.
export const demoUrl = (slug) => LOCAL ? location.origin + '/tappy-member/card.html?c=' + encodeURIComponent(slug) + '&demo=1' : 'https://tappy.fyi/member/' + slug + '/demo';

export const MEMBER_SPOTS = ['membername', 'memberpoints'];
export const SPOT_NAMES = { membername: 'Member name', memberpoints: 'Points and balance' };
export const SPOT_NOTES = { membername: 'The member’s name, from their card. Always on the page.', memberpoints: 'Their points and/or balance (as set in Settings). Before they enter their phone number, the place to enter it. Always on the page.' };

// The blocks, always with exactly one of each spot (added if missing). A new program gets just the two.
export function memberBlocks(club) {
  const list = (club.page && Array.isArray(club.page.blocks)) ? club.page.blocks.filter(Boolean) : [];
  const seen = new Set(), out = [];
  for (const b of list) { if (MEMBER_SPOTS.includes(b.type)) { if (seen.has(b.type)) continue; seen.add(b.type); } out.push(b); }
  if (!seen.has('membername')) out.unshift({ id: newId(), type: 'membername', greeting: 'Hi', size: 'xl', align: 'center' });
  if (!seen.has('memberpoints')) out.splice(out.findIndex((b) => b.type === 'membername') + 1, 0, { id: newId(), type: 'memberpoints', layout: 'row' });
  return out;
}
export const memberTheme = (club) => (club.page && club.page.theme) || {};

const rupees = (p) => '₹' + (p / 100).toLocaleString('en-IN', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 });
const pts = (n) => (n || 0).toLocaleString('en-IN') + ' point' + (n === 1 ? '' : 's');
const TX = { earn: 'Points for a bill', topup: 'Top-up', spend: 'Paid with card', welcome: 'Welcome points', adjust: 'Correction', move: 'Moved to this card' };

// One spot's HTML. s: { club: { name }, code, member (null until the phone number matches), saved (remembered number) }
export function spotHtml(b, s) {
  const m = s.member;
  if (b.type === 'membername') {
    const [face, st] = textStyle(b, true);
    const greet = String(b.greeting ?? 'Hi').trim().slice(0, 40);
    return face + '<div class="mp-name">'
      + (m ? '<h1' + st + '>' + esc((greet ? greet + ' ' : '') + m.first) + '</h1>'
        : '<h1' + st + '>Membership card</h1>') // the page's own blocks usually carry the restaurant's name already
      + '<p class="mp-sub"' + (['left', 'center', 'right'].includes(b.align) ? ' style="text-align:' + b.align + '"' : '') + '>'
      + (s.code ? '<span class="mp-code">' + esc(s.code.toUpperCase()) + '</span>' : '') + '</p></div>';
  }
  if (b.type === 'memberpoints') {
    if (!m && s.note) return '<p class="mp-sub mp-note">' + esc(s.note) + '</p>';
    if (!m) return `<form class="mp-form" id="mp-form" novalidate>
      <div class="phone-in"><span>+91</span><input class="input" name="phone" type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="14" placeholder="Phone number" value="${esc((s.saved || '').replace(/^\+91/, ''))}" /></div>
      <label class="mp-keep"><input type="checkbox" name="keep" ${s.saved ? 'checked' : ''} /> Remember me</label>
      <p class="err" role="alert" hidden></p>
      <button class="primary" type="submit">See my points</button></form>`;
    const line = (t) => {
      const d = [];
      if (t.points) d.push((t.points > 0 ? '<span class="plus">+' : '<span>−') + pts(Math.abs(t.points)) + '</span>');
      if (t.amount) d.push((t.amount > 0 ? '<span class="plus">+' : '<span>−') + rupees(Math.abs(t.amount)) + '</span>');
      const sub = [t.at ? new Date(t.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '', t.bill ? 'bill ' + rupees(t.bill) : '', t.paid ? 'paid ' + rupees(t.paid) : ''].filter(Boolean).join(' · ');
      return `<div class="mp-tx"><div>${esc(TX[t.kind] || t.kind)}<small>${esc(sub)}</small></div><div class="d">${d.join('<br>') || '—'}</div></div>`;
    };
    // what the card holds: 'points', 'balance' or 'both' (the program's setting)
    const mode = m.mode || (s.club && (s.club.mode || (s.club.rules && s.club.rules.mode))) || 'both';
    const items = (m.history || []).filter((t) => t.kind === 'move' || (mode === 'points' ? t.points : mode === 'balance' ? t.amount : true));
    const hist = b.history !== false && items.length;
    return `<div class="mp-pts">
      <div class="mp-nums${b.layout === 'stack' || mode !== 'both' ? ' stack' : ''}">${mode !== 'balance' ? `<div><b>${(m.points || 0).toLocaleString('en-IN')}</b><span>points</span></div>` : ''}${mode !== 'points' ? `<div><b>${rupees(m.balance || 0)}</b><span>balance</span></div>` : ''}</div>
      ${hist ? '<p class="mp-h">Recent</p><div class="mp-list">' + items.map(line).join('') + '</div>' : ''}</div>`;
  }
  return '';
}

// A sample member, for the editor's preview.
export const SAMPLE = { first: 'Asha', points: 240, balance: 150000, pointValue: 100, history: [
  { kind: 'earn', points: 120, bill: 240000, at: Date.now() - 864e5 }, { kind: 'topup', amount: 120000, paid: 100000, at: Date.now() - 5 * 864e5 }, { kind: 'welcome', points: 50, at: Date.now() - 9 * 864e5 }] };

// The spots' styles. They use the colours from orderThemeCss (tappy-order/shared.js), so they follow the page's design.
export const MEMBER_CSS = `
.mp-name h1{font-size:24px;line-height:1.15;overflow-wrap:anywhere;margin:0}
.mp-name{display:flex;flex-direction:column;gap:6px}
.mp-sub{color:var(--secondary);font-size:14px;margin:0}
.mp-note{text-align:center;background:var(--surface);border-radius:var(--rb,16px);padding:16px}
.mp-sub:empty{display:none}
.mp-code{font-family:ui-monospace,Menlo,monospace;letter-spacing:.08em}
.mp-form{display:flex;flex-direction:column;gap:10px;text-align:left}
.mp-form .input{width:100%;box-sizing:border-box;height:50px;border-radius:12px;border:1px solid transparent;background:var(--surface-2);color:var(--text);font:inherit;font-size:16px;padding:0 14px}
.mp-form .phone-in{position:relative}.mp-form .phone-in span{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--secondary)}.mp-form .phone-in .input{padding-left:50px}
.mp-keep{display:flex;gap:8px;align-items:center;font-size:13px;color:var(--secondary)}
.mp-form .primary{height:50px;border:0;font:inherit;font-weight:600;font-size:16px;cursor:pointer;width:100%}
.mp-form .err{color:var(--danger);font-size:14px;margin:0}
.mp-pts{display:flex;flex-direction:column;gap:12px;text-align:left}
.mp-nums{display:grid;grid-template-columns:1fr 1fr;gap:10px}.mp-nums.stack{grid-template-columns:1fr}
.mp-nums>div{background:var(--surface);border-radius:var(--rb,16px);padding:16px}
.mp-nums b{display:block;font-size:28px;font-weight:600;font-variant-numeric:tabular-nums}
.mp-nums span{font-size:13px;color:var(--secondary)}
.mp-h{font-size:13px;color:var(--secondary);text-transform:uppercase;letter-spacing:.04em;margin:4px 4px 0}
.mp-list{background:var(--surface);border-radius:var(--rb,16px);overflow:hidden}
.mp-tx{display:flex;justify-content:space-between;gap:12px;padding:11px 16px;font-size:15px}
.mp-tx+.mp-tx{border-top:.5px solid var(--separator)}
.mp-tx small{display:block;color:var(--secondary);font-size:13px;margin-top:2px}
.mp-tx .d{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.mp-tx .plus{color:#2fb35b}
`;
