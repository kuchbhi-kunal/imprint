// Shared bits for imprint pages (the page itself, claiming an address, visit counts, contact cards).
import { usingEmulators, db, bucket } from './firebase.mjs';
import { STOCK_HOST, STOCK_PATH } from '../../../landing/js/page-render.js';

// Images on a page must be ones its owner uploaded through the editor (Storage: pages/{uid}/...).
export function imageOkFor(uid) {
  const bucket = process.env.FIREBASE_STORAGE_BUCKET || '';
  const hosts = ['https://firebasestorage.googleapis.com'];
  if (usingEmulators) hosts.push('http://' + (process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199'));
  const prefixes = hosts.map((h) => h + '/v0/b/' + bucket + '/o/' + encodeURIComponent('pages/' + uid + '/'));
  // plus the pictures templates come with, from the shop site
  prefixes.push(STOCK_HOST + STOCK_PATH);
  if (usingEmulators) prefixes.push('http://localhost:8888' + STOCK_PATH);
  return (u) => typeof u === 'string' && u.length < 1000 && prefixes.some((p) => u.startsWith(p));
}

// Deletes an account's page: the page, the record of who owns it, its visit counts and every picture
// uploaded for it. The name is then free for anyone to claim. Returns the name it had ('' if none).
export async function deletePageFor(uid) {
  const own = await db().collection('pageOwners').doc(uid).get();
  const slug = own.exists ? own.data().slug : '';
  const stats = await db().collection('pageStats').where('uid', '==', uid).get();
  const refs = [own.ref, ...stats.docs.map((d) => d.ref)];
  if (slug) {
    const p = await db().collection('pages').doc(slug).get();
    if (p.exists && p.data().uid === uid) refs.push(p.ref);
  }
  for (let i = 0; i < refs.length; i += 400) { const b = db().batch(); refs.slice(i, i + 400).forEach((r) => b.delete(r)); await b.commit(); }
  await bucket().deleteFiles({ prefix: 'pages/' + uid + '/' }).catch((e) => console.error('page files', e.message));
  return slug;
}
