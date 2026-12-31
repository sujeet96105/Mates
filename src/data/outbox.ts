import AsyncStorage from '@react-native-async-storage/async-storage';
import { collection, doc, setDoc, type Firestore } from 'firebase/firestore';
import type { Expense } from '../domain/types';

export type Draft = Expense & { firestoreId: string };
const prefix = (uid: string) => 'billbuddy:outbox:' + encodeURIComponent(uid) + ':';
const sending = new Map<string, Promise<void>>();
const subscribers = new Set<() => void>();
export function observeOutbox(change: () => void) {
  subscribers.add(change);
  return () => { subscribers.delete(change); };
}
const notify = () => subscribers.forEach(change => change());

export async function pendingDrafts(uid: string): Promise<Draft[]> {
  const keys = (await AsyncStorage.getAllKeys()).filter(k => k.startsWith(prefix(uid)));
  if (!keys.length) return [];
  const rows = await AsyncStorage.multiGet(keys);
  return rows.flatMap(([key, json]) => {
    if (!json) return [];
    const row: Draft = JSON.parse(json);
    if (key !== prefix(uid) + row.firestoreId || (row.createdBy ?? row.userId) !== uid) {
      throw new Error('Invalid local expense record');
    }
    return [row];
  });
}

export async function forgetDraft(uid: string, id: string) {
  await AsyncStorage.removeItem(prefix(uid) + id);
  notify();
}

export async function clearDrafts(uid: string) {
  const keys = (await AsyncStorage.getAllKeys()).filter(k => k.startsWith(prefix(uid)));
  if (keys.length) await AsyncStorage.multiRemove(keys);
  notify();
}

export function submitDraft(db: Firestore, uid: string, row: Draft) {
  const key = prefix(uid) + row.firestoreId;
  const existing = sending.get(key);
  if (existing) return existing;
  const write = Promise.resolve().then(async () => {
    if ((row.createdBy ?? row.userId) !== uid) throw new Error('Account changed');
    await setDoc(doc(db, 'expenses', row.firestoreId), row);
    await forgetDraft(uid, row.firestoreId);
  }).finally(() => sending.delete(key));
  sending.set(key, write);
  return write;
}

export async function stageDrafts(uid: string, rows: Draft[]) {
  const entries = rows.map((row): [string, string] => {
    if (!row.firestoreId || (row.createdBy ?? row.userId) !== uid) throw new Error('Invalid expense');
    return [prefix(uid) + row.firestoreId, JSON.stringify(row)];
  });
  await AsyncStorage.multiSet(entries);
  notify();
}

// Write locally first. The same ID survives restarts and the Firestore write can
// still acknowledge after the screen's timeout. No password or auth token is stored.
export async function enqueueExpense(db: Firestore, uid: string, expense: Expense) {
  const row = { ...expense, firestoreId: doc(collection(db, 'expenses')).id };
  await stageDrafts(uid, [row]);
  const write = submitDraft(db, uid, row);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      write.then(() => false, () => true),
      new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(true), 4000); }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
