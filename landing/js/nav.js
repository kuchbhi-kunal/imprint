// Cart count + account link in the top bar, on every page that has #cart-count / #account-link.
import { count, onChange } from './cart.js';
import './track.js';

const badge = document.getElementById('cart-count');
async function paint() { if (badge) { const n = await count().catch(() => 0); badge.textContent = n ? String(n) : ''; } }
paint(); onChange(paint);
