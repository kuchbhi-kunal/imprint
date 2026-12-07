// Site settings. On localhost everything talks to the Firebase emulators, so nothing real is touched.
export const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);

// Firebase console → Project settings → Your apps → Web app → "firebaseConfig". These values are public by design;
// the security rules (backend/firestore.rules, backend/storage.rules) are what protect the data.
const LIVE_FIREBASE = {
  apiKey: 'AIzaSyAlmOFlbRhNi1oSRhQQZ9jHUJlo6bAFj8w',
  authDomain: 'imprint-shop-91c6c.firebaseapp.com',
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
const PAYMENTS_LIVE = false;
export const PAYMENTS_ON = LOCAL || PAYMENTS_LIVE;

// Google Analytics 4 measurement id (G-XXXXXXX), optional. Leave empty to skip.
export const GA_ID = 'G-X3V9PF3Q63';

// Where customers reach you (password resets, order questions). Shown on the account and order pages.
export const SUPPORT_EMAIL = '';
