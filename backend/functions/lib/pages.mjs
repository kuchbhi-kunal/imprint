// Shared bits for imprint pages (the page itself, claiming an address, visit counts, contact cards).
import { usingEmulators } from './firebase.mjs';

// Images on a page must be ones its owner uploaded through the editor (Storage: pages/{uid}/...).
export function imageOkFor(uid) {
  const bucket = process.env.FIREBASE_STORAGE_BUCKET || '';
  const hosts = ['https://firebasestorage.googleapis.com'];
  if (usingEmulators) hosts.push('http://' + (process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199'));
  const prefixes = hosts.map((h) => h + '/v0/b/' + bucket + '/o/' + encodeURIComponent('pages/' + uid + '/'));
  return (u) => typeof u === 'string' && u.length < 1000 && prefixes.some((p) => u.startsWith(p));
}
