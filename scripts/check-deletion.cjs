// Only local emulators. The demo project has no production credentials.
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:18932';
const projectId = 'demo-billbuddy';
process.env.GCLOUD_PROJECT = projectId;
const assert = require('node:assert/strict');
const admin = require('../functions/node_modules/firebase-admin');
const { processRequest } = require('../functions');
const { initializeApp } = require('firebase/app');
let offline = false;
const fetch = globalThis.fetch;
let interrupted = false;
globalThis.fetch = async (url, ...args) => {
  if (offline && String(url).includes('accounts:delete')) {
    interrupted = true;
    throw new Error('Simulated offline device');
  }
  return fetch(url, ...args);
};
const { getAuth, connectAuthEmulator, signInWithEmailAndPassword, reauthenticateWithCredential, EmailAuthProvider } = require('firebase/auth');
const { getFirestore, connectFirestoreEmulator, terminate } = require('firebase/firestore');
const ts = require('typescript');
require.extensions['.ts'] = (module, path) => {
  const { outputText } = ts.transpileModule(require('fs').readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 },
  });
  module._compile(outputText, path);
};
const { requestAccountDeletion } = require('../src/data/deleteUserData');

async function main() {
  const app = initializeApp({ projectId, apiKey: 'demo-test-key' });
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 18932);
  const server = admin.initializeApp({ projectId });
  const store = server.firestore();
  const accounts = server.auth();
  try {
    const email = 'cleanup' + Date.now() + '@example.org';
    const password = 'demo-only-password';
    const { uid } = await accounts.createUser({ email, password, emailVerified: true });
    const { user } = await signInWithEmailAndPassword(auth, email, password);
    const root = 'users/' + uid;
    const other = 'users/other/sessions/' + uid;
    const request = store.doc('accountDeletionRequests/' + uid);
    const data = {
      [root]: { name: 'Test' },
      [root + '/sessions/flat']: { pool: { enabled: true }, loans: { one: 10 }, payments: { one: 20 } },
      [root + '/trips/old/expenses/bill']: { amount: 50 },
      [root + '/joined/' + uid]: { ownerUid: 'other' },
      ['expenses/' + uid]: { amount: 7, userId: uid },
      [other]: { members: { [uid]: { name: 'Test' } }, pool: { enabled: true } },
      ['expenses/shared' + uid]: { userId: 'other', createdBy: uid, amount: 3 },
    };
    for (const [path, value] of Object.entries(data)) await store.doc(path).set(value);
    await assert.rejects(reauthenticateWithCredential(user, EmailAuthProvider.credential(email, 'wrong')));
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(email, password));
    // Fail only the Auth deletion call after the real Firestore request commits.
    offline = true;
    try {
      await assert.rejects(requestAccountDeletion(db, auth, user), { code: 'auth/network-request-failed' });
      assert(interrupted);
    } finally {
      offline = false;
      globalThis.fetch = fetch;
    }
    const snapshot = await request.get();
    assert(snapshot.exists);
    const later = Date.now() + 3 * 3600000;
    assert.equal(await processRequest(accounts, snapshot, true, later), 'active');
    const unavailable = { getUser: async () => { throw new Error('offline'); } };
    await assert.rejects(processRequest(unavailable, snapshot, true, later), /offline/);
    for (const [path, value] of Object.entries(data)) assert.deepEqual((await store.doc(path).get()).data(), value);
    console.log('PASS active account and failed Auth lookup preserve every seeded field');
    await requestAccountDeletion(db, auth, user);
    assert.equal(auth.currentUser, null);
    const approved = await request.get();
    assert.equal(await processRequest(accounts, approved, true), 'waiting');
    assert.equal(await processRequest(accounts, approved, false, later), 'eligible');
    assert.equal((await store.doc(root).get()).exists, true);
    assert.equal(await processRequest(accounts, approved, true, later), 'cleaned');
    assert.equal(await processRequest(accounts, approved, true, later), 'changed');
    assert.equal((await request.get()).exists, false);
    for (const path of Object.keys(data)) {
      const doc = await store.doc(path).get();
      if (path === other) assert.deepEqual(doc.data(), { members: {}, pool: { enabled: true } });
      else if (path.startsWith('expenses/shared')) assert.deepEqual(doc.data(), data[path]);
      else assert.equal(doc.exists, false);
    }
    console.log('PASS Auth deletion, delay, preview, cleanup retry, legacy records and other owner isolation');
  } finally {
    await terminate(db);
    await server.delete();
  }
}
main().catch(err => { console.error(err); process.exitCode = 1; });
