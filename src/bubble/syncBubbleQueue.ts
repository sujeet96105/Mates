// Saves expenses queued by the floating bubble.
//
// The bubble always queues first (durable, in native SharedPreferences) and then starts the
// "BubbleSyncQueue" Headless JS task, which calls this function. While a headless task runs,
// React Native keeps JS timers alive, so Firestore can actually send the write even when the
// app is in the background or was closed. The same function also runs when the app opens.
//
// Each queued expense is written with its queueId as the Firestore document id, so retries
// (after a timeout, crash or a second sync) overwrite the same document: no duplicates.
import { auth, db } from '../services/firebase';
import FloatingBubble from '../native/FloatingBubble';
import { loadGroupOwners } from '../data/sharing';
import { buildExpense, saveExpense, type NewExpenseInput } from '../data/expenseRepository';

export const BUBBLE_SYNC_TASK = 'BubbleSyncQueue';

export interface SyncSummary {
  saved: number;
  offline: number;
  failed: number;
}

let running: Promise<SyncSummary> | null = null;

/** Runs one sync at a time; concurrent callers share the same run. */
export function syncBubbleQueue(): Promise<SyncSummary> {
  if (!running) {
    running = runSync().finally(() => {
      running = null;
    });
  }
  return running;
}

async function runSync(): Promise<SyncSummary> {
  const summary: SyncSummary = { saved: 0, offline: 0, failed: 0 };
  const pending = await FloatingBubble.getPendingExpenses();
  if (pending.length === 0) return summary;

  // In a headless start the signed-in user is restored from storage asynchronously.
  await auth.authStateReady();
  const user = auth.currentUser;

  const owners = user ? await loadGroupOwners(user.uid) : {};

  const done: string[] = [];
  for (const item of pending) {
    const queueId = String(item.queueId || '');
    if (!queueId) continue;

    if (!user) {
      summary.failed++;
      FloatingBubble.reportQueuedResult(queueId, false, 'Please open Bill Buddy and sign in.');
      continue; // keep it; it syncs after sign-in
    }
    if (item.userId && item.userId !== user.uid) {
      done.push(queueId); // queued by an account that is no longer signed in
      summary.failed++;
      FloatingBubble.reportQueuedResult(queueId, false, 'Signed in with a different account.');
      continue;
    }

    const built = buildExpense(item as NewExpenseInput, {
      friends: [],
      userId: user.uid,
      ownerId: owners[String(item.sessionId)],
      sessionId: String(item.sessionId || ''),
      now: typeof item.createdAt === 'number' ? new Date(item.createdAt) : undefined,
    });
    if (!built.ok) {
      done.push(queueId); // invalid: drop instead of retrying forever
      summary.failed++;
      FloatingBubble.reportQueuedResult(queueId, false, built.error);
      continue;
    }

    try {
      const { pendingSync } = await saveExpense(db, built.expense, { docId: queueId, ackTimeoutMs: 12000 });
      if (pendingSync) {
        // Offline: Firestore holds the write in memory. Keep it queued so it is retried
        // (idempotently) if the app is closed before the connection returns.
        summary.offline++;
        FloatingBubble.reportQueuedResult(queueId, true, 'Saved offline. It will sync when you are online.');
      } else {
        done.push(queueId);
        summary.saved++;
        FloatingBubble.reportQueuedResult(queueId, true, null);
      }
    } catch (e: any) {
      summary.failed++;
      if (built.expense.createdBy && e?.code === 'permission-denied') {
        done.push(queueId); // no longer a member of that group: retrying can never work
        FloatingBubble.reportQueuedResult(queueId, false, 'You are no longer in this group.');
        continue;
      }
      FloatingBubble.reportQueuedResult(queueId, false, e?.message || 'Could not save. It will retry later.');
    }
  }

  FloatingBubble.removePendingExpenses(done);
  return summary;
}

/** Headless JS entry point (registered in index.js). */
export default async function bubbleSyncTask(): Promise<void> {
  try {
    await syncBubbleQueue();
  } catch (e) {
    console.warn('[BubbleSync] failed', e);
  }
}
