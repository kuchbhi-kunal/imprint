// The one place prices live. The server charges from this file (it is bundled into the Netlify
// Functions), so the amount shown in the browser and the amount charged can't drift apart.
// The shop page shows the same numbers; keep PRICES in landing/index.html in step if these change.
export const PRICE_PER_CARD = 337; // ₹ per card
export const SHIPPING = 60; // ₹ per order
export const FREE_SHIPPING_FROM = 2; // cards in the whole cart

// promo (optional, already checked by the server): { code, kind: 'each' | 'percent' | 'flat', value, freeShipping }
//   each: every card costs `value`  ·  percent: % off the cards  ·  flat: ₹ off the cards
export function quote(totalCards, promo) {
  const subtotal = PRICE_PER_CARD * totalCards;
  let shipping = totalCards >= FREE_SHIPPING_FROM ? 0 : SHIPPING;
  let discount = 0;
  if (promo) {
    if (promo.kind === 'each') discount = Math.max(0, PRICE_PER_CARD - promo.value) * totalCards;
    else if (promo.kind === 'percent') discount = Math.round((subtotal * Math.min(100, promo.value)) / 100);
    else if (promo.kind === 'flat') discount = Math.min(subtotal, promo.value);
    if (promo.freeShipping) shipping = 0;
  }
  const total = Math.max(1, subtotal - discount + shipping); // payments need at least ₹1
  return {
    cards: totalCards, each: PRICE_PER_CARD, subtotal, shipping, total,
    ...(promo ? { discount, promo: promo.code } : {}),
  };
}

export const money = (n) => '₹' + Number(n).toLocaleString('en-IN');

// How to show a promo on a placed order (order page, email, admin): shipping at its normal price, and the promo
// row as everything the code saved, including shipping it made free, so the rows add up. promo is the text for
// that row: "−₹60", or "Free shipping" when the code saved nothing on this order (shipping was already free).
export function promoSummary(a) {
  if (!a.promo) return { shipping: a.shipping, promo: '' };
  const shipping = Math.max(a.shipping, a.cards >= FREE_SHIPPING_FROM ? 0 : SHIPPING);
  const saved = Math.max(0, a.subtotal + shipping - a.total);
  return { shipping, promo: promoText(saved, shipping - a.shipping) };
}

// "−₹60 (Free shipping)" when the code only made shipping free, "−₹104 (incl. free shipping)" when it also took
// money off, "−₹44" for a plain discount, "Free shipping" when it saved nothing because shipping was already free.
export function promoText(saved, shippingSaved) {
  if (!(saved > 0)) return 'Free shipping';
  const note = shippingSaved > 0 ? (saved === shippingSaved ? ' (Free shipping)' : ' (incl. free shipping)') : '';
  return '−' + money(saved) + note;
}
