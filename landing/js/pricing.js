// The one place prices live. The server charges from this file (it is bundled into the Netlify
// Functions), so the amount shown in the browser and the amount charged can't drift apart.
// The shop page shows the same numbers; keep PRICES in landing/index.html in step if these change.
export const PRICE_PER_CARD = 437; // ₹ per card
export const SHIPPING = 60; // ₹ per order
export const FREE_SHIPPING_FROM = 2; // cards in the whole cart

export function quote(totalCards) {
  const subtotal = PRICE_PER_CARD * totalCards;
  const shipping = totalCards >= FREE_SHIPPING_FROM ? 0 : SHIPPING;
  return { cards: totalCards, each: PRICE_PER_CARD, subtotal, shipping, total: subtotal + shipping };
}

export const money = (n) => '₹' + Number(n).toLocaleString('en-IN');
