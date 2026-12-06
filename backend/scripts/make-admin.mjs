// Give someone access to /admin.
//   Local (emulators):  FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIREBASE_PROJECT_ID=demo-imprint node scripts/make-admin.mjs 9876543210
//   Live: easier to do in the Firebase console → Firestore → collection "admins" → add a document whose id is the person's user id.
// Accepts a 10-digit phone (phone + password accounts), an email (Google accounts) or a user id.
import { auth, db } from '../functions/lib/firebase.mjs';

const who = process.argv[2];
if (!who) { console.error('usage: node scripts/make-admin.mjs <phone|email|uid>'); process.exit(1); }
const digits = who.replace(/\D/g, '');
const user = /^[6-9]\d{9}$/.test(digits) ? await auth().getUserByEmail(`91${digits}@phone.imprint.3ambuilds.com`)
  : who.includes('@') ? await auth().getUserByEmail(who)
  : await auth().getUser(who);
await db().collection('admins').doc(user.uid).set({ addedAt: new Date().toISOString(), label: user.displayName || user.email || who });
console.log('admin added:', user.uid, user.displayName || user.email);
