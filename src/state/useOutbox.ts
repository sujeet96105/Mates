import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { forgetDraft, observeOutbox, pendingDrafts, submitDraft, type Draft } from '../data/outbox';
import { db } from '../services/firebase';
import type { Expense } from '../domain/types';

export function useOutbox(uid: string | undefined, owner: string | null, session: string | null,
  synced: boolean, expenses: Expense[]) {
  const [items, setItems] = useState<Draft[]>([]);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const attempted = useRef(new Set<string>());
  const retrySync = useCallback(() => {
    attempted.current.clear();
    setFailed(false);
    setRetry(n => n + 1);
  }, []);
  useEffect(() => {
    if (!uid) { setItems([]); return; }
    let generation = 0;
    const refresh = () => {
      const current = ++generation;
      pendingDrafts(uid).then(rows => {
        if (current === generation) setItems(rows);
      }).catch(() => { if (current === generation) setFailed(true); });
    };
    const stop = observeOutbox(refresh);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') { retrySync(); refresh(); }
    });
    refresh();
    return () => { generation++; stop(); subscription.remove(); };
  }, [uid, retrySync, retry]);

  const pending = items.filter(e => (e.createdBy ?? e.userId) === uid && e.sessionId === session && e.userId === owner);
  useEffect(() => {
    if (!uid || !owner || !session || !synced) return;
    for (const e of items) {
      if ((e.createdBy ?? e.userId) !== uid || e.sessionId !== session || e.userId !== owner) continue;
      // A server snapshot may already contain a write whose acknowledgement
      // was lost on exit. Do not overwrite a newer edit when replaying.
      if (expenses.some(x => x.firestoreId === e.firestoreId)) {
        forgetDraft(uid, e.firestoreId).catch(() => setFailed(true));
      } else if (!attempted.current.has(e.firestoreId)) {
        attempted.current.add(e.firestoreId);
        submitDraft(db, uid, e).catch(() => setFailed(true));
      }
    }
  }, [expenses, items, owner, session, synced, uid, retry]);
  return { pending, failed, retrySync };
}
