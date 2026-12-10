import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

// Local runs talk to the Firebase emulators (FIRESTORE_EMULATOR_HOST etc. set in .env).
// On Netlify, the service account comes from three environment variables.
export const usingEmulators = !!process.env.FIRESTORE_EMULATOR_HOST;

function app() {
  if (getApps().length) return getApps()[0];
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const storageBucket = process.env.FIREBASE_STORAGE_BUCKET;
  if (usingEmulators) return initializeApp({ projectId, storageBucket });
  return initializeApp({
    credential: cert({
      projectId,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
    }),
    projectId,
    storageBucket,
  });
}

export const auth = () => getAuth(app());
// REST instead of gRPC: functions start cold often, and gRPC's connection setup costs ~1s each time.
let firestore;
export const db = () => {
  if (!firestore) { firestore = getFirestore(app()); if (!usingEmulators) firestore.settings({ preferRest: true }); } // the emulator needs gRPC
  return firestore;
};
export const bucket = () => getStorage(app()).bucket();
export { FieldValue };

// The signed-in user behind a request (guests are signed in anonymously), or null.
export async function userFrom(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.get('authorization') || '');
  if (!m) return null;
  try { return await auth().verifyIdToken(m[1]); } catch { return null; }
}

export const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10); // India date
