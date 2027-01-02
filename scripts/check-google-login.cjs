// Run only via emulators:exec with firebase.google-test.json and demo-billbuddy.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const ts = require('typescript');
const { initializeApp } = require('firebase/app');
const A = require('firebase/auth');
const F = require('firebase/firestore');
const projectId = 'demo-billbuddy';
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:18933');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:18932');
const app = initializeApp({ projectId, apiKey: 'emulator-only' });
const auth = A.getAuth(app);
const url = 'http://127.0.0.1:18933';
A.connectAuthEmulator(auth, url, { disableWarnings: true });
const db = F.getFirestore(app);
F.connectFirestoreEmulator(db, '127.0.0.1', 18932);

// Use the actual app service. Only the Android account picker is simulated.
let selected;
const native = { NativeModules: { BillBuddyGoogle: { choose: async () => selected } } };
const source = readFileSync(require.resolve('../src/services/googleAuth.ts'), 'utf8');
const service = {};
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 },
});
new Function('require', 'exports', outputText)(id => id === 'react-native' ? native : require(id), service);

async function check(linkFirst) {
  const id = (linkFirst ? 'link' : 'direct') + Date.now();
  const email = id + '@gmail.com';
  const password = 'local-test-only';
  const { user } = await A.createUserWithEmailAndPassword(auth, email, password);
  await A.sendEmailVerification(user);
  const codes = await (await fetch(url + '/emulator/v1/projects/' + projectId + '/oobCodes')).json();
  await A.applyActionCode(auth, codes.oobCodes.find(c => c.email === email).oobCode);
  await A.reload(user);
  assert.equal(user.emailVerified, true);
  const uid = user.uid;
  const group = { roommates: ['A', 'B'], pool: { enabled: true, contributions: { a: 100 } }, loans: { b: { amount: 50 } } };
  const expense = { id: 1, amount: 12.34, category: 'Food', date: '2026-12-01', time: '10:00',
    description: 'Lunch', paidBy: 'A', splitWith: ['A', 'B'], userId: uid, sessionId: 'flat', firestoreId: id };
  const records = [
    [F.doc(db, 'users', uid), { friends: ['A', 'B'] }],
    [F.doc(db, 'users', uid, 'sessions', 'flat'), group],
    [F.doc(db, 'expenses', id), expense],
    [F.doc(db, 'expenses', id + 'solo'), { ...expense, sessionId: 'solo', firestoreId: id + 'solo', splitWith: ['A'] }],
  ];
  for (const [ref, data] of records) await F.setDoc(ref, data);
  selected = { email, token: JSON.stringify({ sub: id, email, email_verified: true, iss: 'https://accounts.google.com' }) };
  if (linkFirst) await service.googleAuth(auth, user);
  await A.signOut(auth);
  await service.googleAuth(auth);
  assert.equal(auth.currentUser.uid, uid);
  for (const [ref, data] of records) assert.deepEqual((await F.getDocFromServer(ref)).data(), data);
  await A.signOut(auth);
  const back = await A.signInWithEmailAndPassword(auth, email, password);
  assert.equal(back.user.uid, uid);
  await A.signOut(auth);
  console.log(id.replace(/[0-9]/g, ''), 'OK: original UID, 4 identical documents and password login');
}
check(false).then(() => check(true)).catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => F.terminate(db));
