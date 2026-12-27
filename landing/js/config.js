// Site settings. On localhost everything talks to the Firebase emulators, so nothing real is touched.
export const LOCAL = /(^|\.)localhost$/.test(location.hostname) || location.hostname === '127.0.0.1'; // incl. tappy.localhost

// Firebase console → Project settings → Your apps → Web app → "firebaseConfig". These values are public by design;
// the security rules (backend/firestore.rules, backend/storage.rules) are what protect the data.
const LIVE_FIREBASE = {
  apiKey: 'AIzaSyAlmOFlbRhNi1oSRhQQZ9jHUJlo6bAFj8w',
  authDomain: location.hostname === 'imprint.3ambuilds.com' ? 'imprint.3ambuilds.com' : 'imprint-shop-91c6c.firebaseapp.com',
  projectId: 'imprint-shop-91c6c',
  storageBucket: 'imprint-shop-91c6c.firebasestorage.app',
  messagingSenderId: '556076807737',
  appId: '1:556076807737:web:dce2cc750bdd0a3507bfe8',
};
const LOCAL_FIREBASE = { apiKey: 'demo-key', authDomain: 'demo-imprint.firebaseapp.com', projectId: 'demo-imprint', storageBucket: 'demo-imprint.appspot.com', appId: 'demo' };

export const FIREBASE = LOCAL ? LOCAL_FIREBASE : LIVE_FIREBASE;
export const SHOP_OPEN = !!FIREBASE.apiKey; // until Firebase is set up, the cart works but checkout says "opens soon"

// Payments switch. Flip to true once a payment gateway is connected (keys in Netlify).
// While false, the live site's checkout says "Ordering opens soon" and the cart stays saved.
// On localhost it's always on, using the mock payment screen.
const PAYMENTS_LIVE = true;
// Admins can test checkout before launch: open /cart/?testpay=1 once on a device (turn off with ?testpay=0).
// The server only lets admins pay while Cashfree is on test keys, so this can't be used by anyone else.
const TEST_PAY = (() => {
  try {
    const t = new URLSearchParams(location.search).get('testpay');
    if (t === '1') localStorage.setItem('imprint-testpay', '1');
    if (t === '0') localStorage.removeItem('imprint-testpay');
    return localStorage.getItem('imprint-testpay') === '1';
  } catch (_) { return false; }
})();
export const PAYMENTS_ON = LOCAL || PAYMENTS_LIVE || TEST_PAY;

// Google Analytics 4 measurement id (G-XXXXXXX), optional. Leave empty to skip.
export const GA_ID = 'G-X3V9PF3Q63';

// Where customers reach you (password resets, order questions). Shown on the account and order pages.
export const SUPPORT_EMAIL = 'contact@3ambuilds.com';
