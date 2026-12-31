// Run against a local Firestore emulator started with firestore.rules,
// project demo-billbuddy, host 127.0.0.1, port 18932. No production credentials.
const assert = require('node:assert/strict');
const { initializeApp } = require('firebase/app');
const {
  collection, connectFirestoreEmulator, deleteDoc, deleteField, doc, getDoc,
  getDocs, getFirestore, query, runTransaction, serverTimestamp, setDoc, setLogLevel, terminate,
  updateDoc, where, writeBatch,
} = require('firebase/firestore');
const { readFileSync } = require('node:fs');
const ts = require('typescript');
const projectId = 'demo-billbuddy';
const suffix = Date.now().toString();
const uid = 'owner' + suffix;
const sid = 'group' + suffix;
const clients = [];
setLogLevel('error');
function client(name) {
  const db = getFirestore(initializeApp({ projectId }, name));
  connectFirestoreEmulator(db, '127.0.0.1', 18932, name === 'guest' ? {} : {
    mockUserToken: { sub: name, auth_time: Math.floor(Date.now() / 1000) - (name === "stale" ? 600 : 0), email: name + '@example.org', email_verified: true },
  });
  clients.push(db);
  return db;
}
// Load the same cleanup planner and transaction as the React Native app.
require.extensions['.ts'] = (module, path) => {
  const { outputText } = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 },
  });
  module._compile(outputText, path);
};
const { planCleanup } = require('../src/domain/cleanup');
const { applyCleanup } = require('../src/data/applyCleanup');
const { cleanExpense } = require('../src/data/clean');
const { computeBalances, directSettlements } = require('../src/domain/balances');
const { readPayments, recordPayment, undoPayment } = require('../src/data/payments');
const { changeExpense } = require('../src/data/expenseRepository');

async function main() {
  const owner = client(uid), member = client('member'), outsider = client('other'), guest = client('guest');
  const group = db => doc(db, 'users', uid, 'sessions', sid);
  const ref = (db, id) => doc(db, 'expenses', id);
  const denied = promise => assert.rejects(promise, { code: 'permission-denied' });
  const request = db => doc(db, 'accountDeletionRequests', uid);
  const payload = { email: uid + '@example.org', requestedAt: serverTimestamp() };
  await setDoc(request(owner), payload);
  await setDoc(request(owner), payload);
  await denied(setDoc(request(member), payload));
  await denied(setDoc(request(guest), payload));
  await denied(getDoc(request(owner)));
  await denied(deleteDoc(request(owner)));
  await denied(setDoc(request(owner), { ...payload, email: 'other@example.org' }));
  await denied(setDoc(request(owner), { ...payload, requestedAt: new Date(0) }));
  await denied(setDoc(request(owner), { ...payload, approved: true }));
  await denied(setDoc(doc(client('stale'), 'accountDeletionRequests', 'stale'),
    { ...payload, email: 'stale@example.org' }));
  console.log('PASS deletion request ownership, timestamps, email, recent login, no client reads or deletes');
  const list = async db => (await getDocs(query(collection(db, 'expenses'),
    where('userId', '==', uid), where('sessionId', '==', sid))))
    .docs.map(d => cleanExpense(d.id, d.data()));
  const friends = ['A', 'B', 'C', 'D'];
  const bill = id => ({
    userId: uid, sessionId: sid, amount: 100, category: 'Food', paidBy: 'A',
    splitWith: friends, description: 'Lunch', date: '2026-01-02', time: '11:20',
    id: 1001, createdAt: 1001, firestoreId: id,
  });
  const solo = doc(owner, 'users', uid, 'sessions', 'solo');
  await setDoc(solo, { roommates: ['Me'] });
  await setDoc(group(owner), { sessionName: 'Flat', roommates: friends });
  const legacy = doc(owner, 'users', uid, 'trips', 'old', 'expenses', 'food');
  await setDoc(legacy, { amount: '20', date: new Date() });
  assert.equal((await getDoc(legacy)).data().amount, '20');
  await deleteDoc(legacy);
  const soloId = 'solo' + suffix;
  await setDoc(ref(owner, soloId), { ...bill(soloId), sessionId: 'solo', paidBy: 'Me', splitWith: ['Me'] });
  await denied(getDoc(ref(member, soloId)));
  const soloList = [cleanExpense(soloId, (await getDoc(ref(owner, soloId))).data())];
  await applyCleanup(owner, uid, 'solo', null, planCleanup(soloList, uid, 'solo', null));
  assert.equal((await getDocs(query(collection(owner, 'expenses'),
    where('userId', '==', uid), where('sessionId', '==', 'solo')))).size, 0);
  await denied(getDoc(group(guest)));
  await denied(getDoc(group(outsider)));
  const id = 'old' + suffix;
  const old = { ...bill(id), splitWith: friends.slice(1) };
  await setDoc(ref(owner, id), old);
  await setDoc(ref(owner, id), old);
  const legacyId = 'legacy' + suffix;
  const early = { ...bill(legacyId), splitWith: [] };
  delete early.createdAt;
  delete early.sessionId;
  await setDoc(ref(owner, legacyId), early);
  assert.ok((await getDoc(ref(owner, legacyId))).exists());
  await deleteDoc(ref(owner, legacyId));
  await denied(getDoc(ref(guest, id)));
  await denied(getDoc(ref(outsider, id)));
  assert.equal((await list(owner)).length, 1);
  console.log('PASS legacy paths, owner expenses, solo access and bubble retries');

  const invite = db => doc(db, 'invites', sid + '_member@example.org');
  await setDoc(invite(owner), { ownerUid: uid, groupId: sid, ownerName: 'A', friendName: 'B',
    email: 'member@example.org', createdAt: 1, groupName: 'Flat' });
  await denied(getDoc(invite(outsider)));
  const joined = doc(member, 'users', 'member', 'joined', sid);
  const join = writeBatch(member);
  join.update(group(member), { 'members.member': { name: 'B' } });
  join.set(joined, { ownerUid: uid, groupName: 'Flat', name: 'B', joinedAt: 2 });
  join.delete(invite(member));
  await join.commit();
  assert.equal((await list(member)).length, 1);
  await denied(deleteDoc(ref(member, id)));
  await denied(deleteDoc(group(member)));
  const mid = 'member' + suffix;
  const shared = { ...bill(mid), createdBy: 'member', paidBy: 'B' };
  await setDoc(ref(member, mid), shared);
  await setDoc(ref(member, mid), shared);
  const original = cleanExpense(mid, shared);
  await changeExpense(member, original, { ...original, amount: 42 }, 'member');
  assert.equal((await getDoc(ref(member, mid))).data().amount, 42);
  await assert.rejects(changeExpense(member, original, null, 'member'), /changed/);
  await denied(updateDoc(ref(member, mid), { editedBy: uid }));
  await updateDoc(ref(member, mid), { amount: 24 });
  for (const patch of [{ archived: true }, { createdBy: 'other' }, { sessionId: 'solo' },
    { amount: 0 }, { amount: -10 }, { firestoreId: 'wrong' }, { unexpected: 1 }]) {
    await denied(updateDoc(ref(member, mid), patch));
  }
  await denied(updateDoc(ref(owner, id), { amount: -1 }));
  await denied(updateDoc(ref(owner, id), { archived: true }));
  const fake = 'fake' + suffix;
  await denied(setDoc(ref(member, fake), { ...shared, id: 0, archived: true,
    description: 'Monthly summary', time: '', splitWith: ['B', 'C'], firestoreId: fake }));
  await denied(setDoc(ref(owner, fake), { ...old, id: 0, archived: true, paidBy: 'Common Pool',
    description: 'Monthly summary', time: '', splitWith: ['Common Pool', 'C'], firestoreId: fake }));
  await denied(setDoc(ref(member, mid + 'fake'), { ...shared, firestoreId: mid + 'fake', archived: true }));
  await deleteDoc(ref(member, mid));
  console.log('PASS invite, join, shared expenses, validation and owner restrictions');

  const merge = data => setDoc(group(member), data, { merge: true });
  await merge({ pool: { enabled: true, contributions: {
    a: { amount: 150, name: 'A' }, b: { amount: 150, name: 'B' },
  } } });
  await merge({ loans: { l: { amount: 90, borrower: 'B', lender: 'A' } } });
  await merge({ loans: { l: { repayments: { r: { amount: 10 } } } } });
  await denied(updateDoc(group(member), { 'pool.contributions.a.amount': 5 }));
  await denied(updateDoc(group(member), { 'pool.contributions': {} }));
  await denied(updateDoc(group(member), { loans: 'bad' }));
  const close = { 'pool.closed.2026-01': { contributed: 300, left: 200, spent: 100, closedAt: 1 } };
  await denied(updateDoc(group(member), close));
  await updateDoc(group(owner), close);
  await denied(updateDoc(group(member), { 'pool.closed.2026-01': deleteField() }));
  await denied(updateDoc(group(member), { pool: {} }));
  await updateDoc(group(owner), { 'pool.closed.2026-01': deleteField() });
  await updateDoc(group(member), { 'pool.contributions.b': deleteField() });
  await merge({ roommates: [...friends, 'E'], updatedAt: new Date() });
  await denied(merge({ roommates: friends }));
  await merge({ pool: { contributions: { b: { amount: 150, name: 'B' } } } });
  await updateDoc(group(owner), close);
  console.log('PASS pool, owner-only close/reopen, contributions and loan repayment');

  const batch = writeBatch(owner);
  for (let i = 0; i < 180; i++) {
    const key = sid + '-' + i;
    batch.set(ref(owner, key), { ...bill(key), id: i + 1, amount: 10 + i / 100,
      paidBy: i === 179 ? 'Common Pool' : friends[i % 3] });
  }
  await batch.commit();
  const before = await list(owner);
  const pair = directSettlements(before, friends).find(p => p.amount > 1);
  const record = () => recordPayment(owner, uid, sid, before, pair, 99, 'Cash', '2026-01-02');
  const results = await Promise.allSettled([record(), record()]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  const history = readPayments((await getDoc(group(member))).data().payments);
  assert.equal(history.length, 1);
  assert.equal(history[0].paise, 99);
  await denied(updateDoc(group(member), { payments: {} }));
  assert.equal(Math.round(directSettlements(before, friends, history).find(p => p.key === pair.key).amount * 100),
    Math.round(pair.amount * 100) - 99);
  await undoPayment(owner, uid, sid, history[0].id);
  const undone = readPayments((await getDoc(group(member))).data().payments);
  assert.deepEqual(directSettlements(before, friends, undone), directSettlements(before, friends));
  console.log('PASS stale edits, concurrent payment, member visibility and undo');
  const snapshot = (await getDoc(group(owner))).data();
  const plan = planCleanup(before, uid, sid, null);
  assert.equal(plan.originals.length, 180);
  await updateDoc(ref(owner, id), { description: 'Updated' });
  await assert.rejects(applyCleanup(owner, uid, sid, null, plan), /changed/);
  assert.equal((await list(owner)).length, before.length);
  const next = planCleanup(await list(owner), uid, sid, null);
  await applyCleanup(owner, uid, sid, null, next);
  const after = await list(member);
  assert.ok(after.length < before.length);
  assert.deepEqual(computeBalances(after, friends), computeBalances(before, friends));
  assert.deepEqual(directSettlements(after, friends), directSettlements(before, friends));
  assert.deepEqual((await getDoc(group(owner))).data(), snapshot);
  assert.deepEqual(after.find(e => e.paidBy === 'Common Pool'), before.find(e => e.paidBy === 'Common Pool'));
  const archive = after.find(e => e.archived).firestoreId;
  await denied(updateDoc(ref(owner, archive), { amount: 1 }));
  await denied(updateDoc(ref(member, archive), { archived: false }));
  await denied(deleteDoc(ref(member, archive)));
  await assert.rejects(applyCleanup(owner, uid, sid, null, next), /changed|permission-denied/);
  console.log('PASS atomic cleanup, exact balances, unchanged pool, archived records and retries');
  await runTransaction(member, async tx => {
    tx.update(group(member), { 'members.member': deleteField() });
    tx.delete(joined);
  });
  await denied(getDoc(ref(member, archive)));
  const cleanup = writeBatch(owner);
  after.forEach(e => cleanup.delete(ref(owner, e.firestoreId)));
  cleanup.delete(group(owner));
  await cleanup.commit();
  assert.equal((await list(owner)).length, 0);
  console.log('PASS leave group and owner deletion including summaries');
}

const timer = setTimeout(() => process.exit(2), 60000);
main().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(async () => { await Promise.all(clients.map(db => terminate(db))); clearTimeout(timer); });
