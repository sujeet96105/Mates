import { stageDrafts, submitDraft, type Draft } from '../data/outbox';
import { auth, db } from '../services/firebase';
import FloatingBubble from '../native/FloatingBubble';
import { loadGroupOwners } from '../data/sharing';
import { buildExpense, type NewExpenseInput } from '../data/expenseRepository';

export const BUBBLE_SYNC_TASK = 'BubbleSyncQueue';

export interface SyncSummary {
  saved: number;
  offline: number;
  failed: number;
}

let running: Promise<SyncSummary> | null = null;

let requested = false;

// A second quick-add can arrive while the first batch is waiting for Firestore.
export function syncBubbleQueue(): Promise<SyncSummary> {
  requested = true;
  if (!running) running = drain();
  return running;
}

async function drain(): Promise<SyncSummary> {
  const summary = { saved: 0, offline: 0, failed: 0 };
  try {
    do {
      requested = false;
      await runSync(summary);
    } while (requested);
    return summary;
  } finally {
    running = null;
  }
}

async function runSync(summary: SyncSummary) {
  const pending = await FloatingBubble.getPendingExpenses();
  if (!pending.length) return;
  await auth.authStateReady();
  const uid = auth.currentUser?.uid;
  const owners = uid ? await loadGroupOwners(uid) : {};
  const drafts = new Map<string, Draft>();
  for (const item of pending) {
    const id = item.queueId;
    if (!id || id.includes('/')) continue;
    if (!uid || item.userId !== uid) {
      summary.failed++;
      FloatingBubble.reportQueuedResult(id, true, 'Queued on device. Please sign in with the original account.');
      continue;
    }
    const built = buildExpense(item as NewExpenseInput, {
      friends: [],
      userId: uid,
      ownerId: typeof item.ownerId === 'string' && item.ownerId ? item.ownerId : owners[String(item.sessionId)],
      sessionId: String(item.sessionId || ''),
      now: typeof item.createdAt === 'number' ? new Date(item.createdAt) : undefined,
    });
    if (!built.ok) {
      summary.failed++;
      FloatingBubble.reportQueuedResult(id, false, built.error);
      FloatingBubble.removePendingExpenses([id]);
      continue;
    }
    drafts.set(id, { ...built.expense, firestoreId: id });
  }
  if (!uid || !drafts.size) return;

  // Do not release the native copy until the app's persistent outbox owns it.
  try {
    await stageDrafts(uid, [...drafts.values()]);
  } catch {
    summary.failed += drafts.size;
    drafts.forEach((_, id) => FloatingBubble.reportQueuedResult(id, true, 'Queued in bubble. Open Bill Buddy to retry.'));
    return;
  }
  FloatingBubble.removePendingExpenses([...drafts.keys()]);
  await Promise.all([...drafts.values()].map(async row => {
    const id = row.firestoreId;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (auth.currentUser?.uid !== uid) throw new Error('Account changed');
      const saved = await Promise.race([
        submitDraft(db, uid, row).then(() => true),
        new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), 2000); }),
      ]);
      if (saved) summary.saved++;
      else summary.offline++;
      FloatingBubble.reportQueuedResult(id, true, saved ? null : 'Saved offline. Pending sync.');
    } catch {
      summary.failed++;
      FloatingBubble.reportQueuedResult(id, true, 'Saved on device. Check sync in Bill Buddy.');
    } finally {
      if (timer) clearTimeout(timer);
    }
  }));
}

/** Headless JS entry point (registered in index.js). */
export default async function bubbleSyncTask(): Promise<void> {
  try {
    await syncBubbleQueue();
  } catch (e) {
    console.warn('[BubbleSync] failed', e);
  }
}
