import {
  collection, deleteDoc, doc, getDocsFromServer, query, where, writeBatch, type DocumentReference, type Firestore, type Query,
} from 'firebase/firestore';
import { leaveGroup } from './sharing';

/**
 * Deletes everything the user owns. All reads come first and from the server, so a missing
 * connection stops it before the first delete.
 */
export async function deleteAllUserData(db: Firestore, uid: string, email: string): Promise<void> {
  const mine = (name: string) => collection(db, 'users', uid, name);
  const refs = async (q: Query): Promise<DocumentReference[]> => (await getDocsFromServer(q)).docs.map(d => d.ref);

  const [joined, trips, ...found] = await Promise.all([
    getDocsFromServer(mine('joined')),
    refs(mine('trips')),
    refs(query(collection(db, 'expenses'), where('userId', '==', uid))),
    refs(query(collection(db, 'invites'), where('ownerUid', '==', uid))),
    refs(query(collection(db, 'invites'), where('email', '==', email.toLowerCase()))),
    refs(query(collection(db, 'sessions'), where('userId', '==', uid))),
    refs(mine('expenses')),
    refs(mine('sessions')),
  ]);
  const tripExpenses = await Promise.all(trips.map(t => refs(collection(t, 'expenses'))));

  // Leave groups owned by others. What this user added there stays: it belongs to that group.
  for (const d of joined.docs) {
    try {
      await leaveGroup(db, uid, String(d.data().ownerUid), d.id);
    } catch (e: any) {
      if (e?.code !== 'not-found' && e?.code !== 'permission-denied') throw e;
      await deleteDoc(d.ref); // the group is already gone
    }
  }

  const all = new Map([...tripExpenses.flat(), ...trips, ...found.flat(), doc(db, 'users', uid)].map(r => [r.path, r]));
  const list = [...all.values()];
  for (let i = 0; i < list.length; i += 400) {
    const batch = writeBatch(db);
    list.slice(i, i + 400).forEach(r => batch.delete(r));
    await batch.commit();
  }
}
