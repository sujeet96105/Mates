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

beforeEach(() => {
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
      (setDoc as jest.Mock).mockImplementation(() => new Promise(() => {}));
      mockNative.getPendingExpenses.mockResolvedValueOnce([item()]);
      const p = syncBubbleQueue();
      await jest.advanceTimersByTimeAsync(13000);
      const summary = await p;
      expect(summary.offline).toBe(1);
      expect(mockNative.reportQueuedResult).toHaveBeenCalledWith('q1', true, expect.stringMatching(/offline/i));
      expect(mockNative.removePendingExpenses).toHaveBeenCalledWith([]);
    } finally {
      jest.useRealTimers();
    }
  });

  it("drops another account's item and keeps everything when signed out", async () => {
    mockNative.getPendingExpenses.mockResolvedValueOnce([item({ queueId: 'q2', userId: 'other' })]);
    await syncBubbleQueue();
    expect(setDoc).not.toHaveBeenCalled();
    expect(mockNative.removePendingExpenses).toHaveBeenCalledWith(['q2']);

    mockAuth.currentUser = null;
    mockNative.getPendingExpenses.mockResolvedValueOnce([item()]);
    await syncBubbleQueue();
    expect(mockNative.reportQueuedResult).toHaveBeenLastCalledWith('q1', false, expect.stringMatching(/sign in/i));
    expect(mockNative.removePendingExpenses).toHaveBeenLastCalledWith([]);
  });

  it('reports a failed write without dequeuing, so it retries later', async () => {
    (setDoc as jest.Mock).mockImplementation(() => Promise.reject(new Error('permission-denied')));
    mockNative.getPendingExpenses.mockResolvedValueOnce([item()]);
    const summary = await syncBubbleQueue();
    expect(summary.failed).toBe(1);
    expect(mockNative.reportQueuedResult).toHaveBeenCalledWith('q1', false, 'permission-denied');
    expect(mockNative.removePendingExpenses).toHaveBeenCalledWith([]);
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

  it('are dropped, not retried forever, after losing access', async () => {
    mockNative.getPendingExpenses.mockResolvedValueOnce([item()]);
    (setDoc as jest.Mock).mockImplementation(() => Promise.reject(Object.assign(new Error('no'), { code: 'permission-denied' })));
    await syncBubbleQueue();
    expect(mockNative.removePendingExpenses).toHaveBeenCalledWith(['q1']);
  });
});
