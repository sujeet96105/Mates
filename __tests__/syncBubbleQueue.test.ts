import storage from '@react-native-async-storage/async-storage';
import { pendingDrafts, submitDraft } from '../src/data/outbox';
import { doc, setDoc } from 'firebase/firestore';

jest.mock('../src/native/FloatingBubble', () => ({
  __esModule: true,
  default: {
    getPendingExpenses: jest.fn(() => Promise.resolve([])),
    removePendingExpenses: jest.fn(),
    reportQueuedResult: jest.fn(),
  },
}));

const mockAuth: { currentUser: any; authStateReady: jest.Mock } = {
  currentUser: { uid: 'u1' },
  authStateReady: jest.fn(() => Promise.resolve()),
};
jest.mock('../src/services/firebase', () => ({
  db: {},
  get auth() {
    return mockAuth;
  },
}));

import { syncBubbleQueue } from '../src/bubble/syncBubbleQueue';
import FloatingBubbleMock from '../src/native/FloatingBubble';

const mockNative = FloatingBubbleMock as unknown as Record<string, jest.Mock>;

const item = (over: Record<string, unknown> = {}) => ({
  queueId: 'q1',
  description: 'Tea',
  amount: 40,
  paidBy: 'A',
  splitWith: ['A', 'B'],
  category: 'Food',
  date: '2026-03-01',
  createdAt: 1772323200000,
  sessionId: 's1',
  userId: 'u1',
  ...over,
});

beforeEach(async () => {
  await storage.clear();
  jest.clearAllMocks();
  mockAuth.currentUser = { uid: 'u1' };
  (doc as jest.Mock).mockImplementation((_db, _col, id) => ({ id: id ?? 'auto' }));
  (setDoc as jest.Mock).mockImplementation(() => Promise.resolve());
});

describe('syncBubbleQueue', () => {
  it('saves with queueId as the doc id, reports success and dequeues', async () => {
    mockNative.getPendingExpenses.mockResolvedValueOnce([item()]);
    const summary = await syncBubbleQueue();
    expect(summary).toEqual({ saved: 1, offline: 0, failed: 0 });
    expect(doc).toHaveBeenCalledWith({}, 'expenses', 'q1');
    expect((setDoc as jest.Mock).mock.calls[0][1]).toMatchObject({
      description: 'Tea', amount: 40, userId: 'u1', sessionId: 's1', date: '2026-03-01', firestoreId: 'q1',
    });
    expect(mockNative.reportQueuedResult).toHaveBeenCalledWith('q1', true, null);
    expect(mockNative.removePendingExpenses).toHaveBeenCalledWith(['q1']);
  });

  it('keeps an item queued (but reports success) when the write is only pending offline', async () => {
    jest.useFakeTimers();
    try {
      (setDoc as jest.Mock).mockImplementation(() => new Promise<void>(resolve => { setTimeout(resolve, 5000); }));
      mockNative.getPendingExpenses.mockResolvedValueOnce([item()]);
      const p = syncBubbleQueue();
      await jest.advanceTimersByTimeAsync(2100);
      const summary = await p;
      expect(summary.offline).toBe(1);
      expect(mockNative.reportQueuedResult).toHaveBeenCalledWith('q1', true, expect.stringMatching(/offline/i));
      expect(await pendingDrafts('u1')).toHaveLength(1);
      await jest.advanceTimersByTimeAsync(3000);
      expect(await pendingDrafts('u1')).toHaveLength(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it("preserves another account's item and keeps everything when signed out", async () => {
    mockNative.getPendingExpenses.mockResolvedValueOnce([item({ queueId: 'q2', userId: 'other' })]);
    await syncBubbleQueue();
    expect(setDoc).not.toHaveBeenCalled();
    expect(mockNative.removePendingExpenses).not.toHaveBeenCalled();

    mockAuth.currentUser = null;
    mockNative.getPendingExpenses.mockResolvedValueOnce([item()]);
    await syncBubbleQueue();
    expect(mockNative.reportQueuedResult).toHaveBeenLastCalledWith('q1', true, expect.stringMatching(/sign in/i));
    expect(mockNative.removePendingExpenses).not.toHaveBeenCalled();
  });

  it('recovers a failed write from storage using the same document id', async () => {
    (setDoc as jest.Mock).mockImplementation(() => Promise.reject(new Error('permission-denied')));
    mockNative.getPendingExpenses.mockResolvedValueOnce([item()]);
    const summary = await syncBubbleQueue();
    expect(summary.failed).toBe(1);
    const [row] = await pendingDrafts('u1');
    expect(row.firestoreId).toBe('q1');
    expect(await pendingDrafts('other')).toEqual([]);
    (setDoc as jest.Mock).mockResolvedValue(undefined);
    await Promise.all([submitDraft({} as any, 'u1', row), submitDraft({} as any, 'u1', row)]);
    expect(setDoc).toHaveBeenCalledTimes(2);
    expect(await pendingDrafts('u1')).toEqual([]);
  });
});

describe('bubble expenses for a joined group', () => {
  const owners = require('@react-native-async-storage/async-storage');
  beforeEach(() => owners.setItem('mates:user:u1:groupOwners', JSON.stringify({ s1: 'owner' })));
  afterEach(() => owners.clear());

  it('are filed under the group owner', async () => {
    mockNative.getPendingExpenses.mockResolvedValueOnce([item()]);
    await syncBubbleQueue();
    expect((setDoc as jest.Mock).mock.calls[0][1]).toMatchObject({ userId: 'owner', createdBy: 'u1' });
  });

  it('retain the original group after losing access', async () => {
    mockNative.getPendingExpenses.mockResolvedValueOnce([item()]);
    (setDoc as jest.Mock).mockImplementation(() => Promise.reject(Object.assign(new Error('no'), { code: 'permission-denied' })));
    await syncBubbleQueue();
    expect(await pendingDrafts('u1')).toMatchObject([{ userId: 'owner', createdBy: 'u1' }]);
  });

  it('prefers the captured owner and drains new arrivals during a sync', async () => {
    mockNative.getPendingExpenses.mockResolvedValueOnce([item({ ownerId: 'original' })])
      .mockResolvedValueOnce([item({ queueId: 'q2' })]);
    await Promise.all([syncBubbleQueue(), syncBubbleQueue()]);
    expect(setDoc).toHaveBeenCalledTimes(2);
    expect((setDoc as jest.Mock).mock.calls[0][1].userId).toBe('original');
  });

  it('leaves the native copy intact on storage failure', async () => {
    (storage.multiSet as jest.Mock).mockRejectedValueOnce(new Error('full'));
    mockNative.getPendingExpenses.mockResolvedValueOnce([item()]);
    await syncBubbleQueue();
    expect(mockNative.removePendingExpenses).not.toHaveBeenCalled();
    expect(setDoc).not.toHaveBeenCalled();
  });
});
