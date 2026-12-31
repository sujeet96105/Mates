import { collection, doc, runTransaction, type Firestore } from 'firebase/firestore';
import { cleanExpense } from './clean';
import { planCleanup, type CleanupPlan } from '../domain/cleanup';
import type { Expense } from '../domain/types';

const signature = (e: Expense) => JSON.stringify([
  e.firestoreId, e.userId, e.sessionId, e.createdBy, e.amount, e.date, e.time,
  e.paidBy, e.splitWith, e.description, e.category, e.archived, e.id, e.createdAt, e.editedAt, e.editedBy,
]);

export async function applyCleanup(db: Firestore, uid: string, session: string, before: string | null, preview: CleanupPlan) {
  const plan = planCleanup(preview.originals, uid, session, before);
  if (!plan.originals.length || plan.originals.length !== preview.originals.length ||
      JSON.stringify(plan.summaries) !== JSON.stringify(preview.summaries)) throw new Error('Invalid cleanup');
  const refs = plan.originals.map(e => doc(db, 'expenses', e.firestoreId!));
  const targets = plan.summaries.map(() => doc(collection(db, 'expenses')));
  await runTransaction(db, async tx => {
    const group = await tx.get(doc(db, 'users', uid, 'sessions', session));
    if (!group.exists()) throw new Error('Group unavailable');
    const docs = await Promise.all(refs.map(ref => tx.get(ref)));
    docs.forEach((snap, i) => {
      const data = snap.data();
      if (!data || signature(cleanExpense(snap.id, data)) !== signature(plan.originals[i])) {
        throw new Error('Expense changed since preview');
      }
    });
    targets.forEach((ref, i) => tx.set(ref, { ...plan.summaries[i], firestoreId: ref.id }));
    refs.forEach(ref => tx.delete(ref));
  });
}
