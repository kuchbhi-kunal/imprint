// Give someone access to /admin.
//   Local (emulators):  FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIREBASE_PROJECT_ID=demo-imprint node scripts/make-admin.mjs you@example.com
//   Live: easier to do in the Firebase console → Firestore → collection "admins" → add a document whose id is the person's user id.
// Accepts the person's sign-in email or their user id.
import { auth, db } from '../functions/lib/firebase.mjs';

const who = process.argv[2];
if (!who) { console.error('usage: node scripts/make-admin.mjs <email|uid>'); process.exit(1); }
const user = who.includes('@') ? await auth().getUserByEmail(who.trim().toLowerCase()) : await auth().getUser(who);
await db().collection('admins').doc(user.uid).set({ addedAt: new Date().toISOString(), label: user.displayName || user.email || who });
console.log('admin added:', user.uid, user.displayName || user.email);
