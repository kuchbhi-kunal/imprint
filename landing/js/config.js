// Site settings. On localhost everything talks to the Firebase emulators, so nothing real is touched.
export const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);

// Firebase console → Project settings → Your apps → Web app → "firebaseConfig". These values are public by design;
// the security rules (backend/firestore.rules, backend/storage.rules) are what protect the data.
const LIVE_FIREBASE = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  appId: '',
};
const LOCAL_FIREBASE = { apiKey: 'demo-key', authDomain: 'demo-imprint.firebaseapp.com', projectId: 'demo-imprint', storageBucket: 'demo-imprint.appspot.com', appId: 'demo' };

export const FIREBASE = LOCAL ? LOCAL_FIREBASE : LIVE_FIREBASE;
export const SHOP_OPEN = !!FIREBASE.apiKey; // until Firebase is set up, the cart works but checkout says "opens soon"

// Google Analytics 4 measurement id (G-XXXXXXX), optional. Leave empty to skip.
export const GA_ID = '';

// Where customers reach you (password resets, order questions). Shown on the account and order pages.
export const SUPPORT_EMAIL = '';
