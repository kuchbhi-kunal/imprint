// The one place prices live. The server charges from this file (it is bundled into the Netlify
// Functions), so the amount shown in the browser and the amount charged can't drift apart.
// The shop page shows the same numbers; keep PRICES in landing/index.html in step if these change.
export const PRICE_PER_CARD = 437; // ₹ per card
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
