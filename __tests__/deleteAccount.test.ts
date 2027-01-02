import { confirmIdentity, deleteAccountAndData } from '../src/services/firebase';

const mockUser = { uid: 'u1', email: 'owner@example.org', emailVerified: true, providerData: [{ providerId: "password" }] };
const mockGoogle = jest.fn();
jest.mock('../src/services/googleAuth', () => ({
  googleAuth: (...args: unknown[]) => mockGoogle(...args), clearGoogleSession: jest.fn(),
}));
const mockReauth = jest.fn();
const mockDelete = jest.fn();
const mockQueue = jest.fn();
const mockClear = jest.fn();
const mockRemove = jest.fn();
jest.mock('../src/data/outbox', () => ({ clearDrafts: (uid: string) => mockClear(uid) }));
jest.mock('../src/native/FloatingBubble', () => ({
  getPendingExpenses: async () => [{ userId: 'u1', queueId: 'q1' }, {userId: 'u2', queueId: 'q2'}],
  removePendingExpenses: (ids: string[]) => mockRemove(ids),
}));
jest.mock('firebase/app', () => ({ initializeApp: () => ({}), getApps: () => [] }));
jest.mock('firebase/auth', () => ({
  initializeAuth: () => ({ get currentUser() { return mockUser; } }), getAuth: jest.fn(), getReactNativePersistence: jest.fn(),
  EmailAuthProvider: { credential: jest.fn() }, deleteUser: (...a: unknown[]) => mockDelete(...a),
  reauthenticateWithCredential: (...a: unknown[]) => mockReauth(...a),
}));
jest.mock('firebase/firestore', () => ({
  initializeFirestore: () => ({}), setLogLevel: jest.fn(),
  doc: (_db: unknown, col: string, id: string) => col + '/' + id,
  serverTimestamp: () => 'server',
  runTransaction: (_db: unknown, write: () => void) => mockQueue(write),
}));
beforeEach(() => {
  jest.clearAllMocks();
  mockUser.uid = 'u1';
  mockUser.providerData = [{ providerId: 'password' }];
  mockReauth.mockResolvedValue({});
  mockClear.mockResolvedValue(undefined);
  mockDelete.mockResolvedValue(undefined);
  mockQueue.mockImplementation(async write => write({ set: jest.fn() }));
});
afterEach(() => { jest.useRealTimers(); });

it('invalidates an earlier confirmation after an incorrect password', async () => {
  await confirmIdentity('right');
  mockReauth.mockRejectedValueOnce({ code: 'auth/invalid-credential' });
  await expect(confirmIdentity('wrong')).rejects.toBeTruthy();
  await expect(deleteAccountAndData()).rejects.toThrow('Identity not confirmed');
  expect(mockQueue).not.toHaveBeenCalled();
});
it('binds the confirmation to the current account', async () => {
  await confirmIdentity('right');
  mockUser.uid = 'u2';
  await expect(deleteAccountAndData()).rejects.toThrow('Identity not confirmed');
  expect(mockQueue).not.toHaveBeenCalled();
});

it('aborts an expired confirmation before requesting cleanup', async () => {
  jest.useFakeTimers();
  await confirmIdentity('right');
  jest.advanceTimersByTime(121000);
  await expect(deleteAccountAndData()).rejects.toThrow('Identity not confirmed');
  expect(mockQueue).not.toHaveBeenCalled();
  expect(mockDelete).not.toHaveBeenCalled();
});

it('stops before Auth deletion when Firestore rejects the request', async () => {
  await confirmIdentity('right');
  mockQueue.mockRejectedValueOnce({ code: 'permission-denied' });
  await expect(deleteAccountAndData()).rejects.toBeTruthy();
  expect(mockDelete).not.toHaveBeenCalled();
  expect(mockClear).not.toHaveBeenCalled();
});

it.each(['auth/requires-recent-login', 'auth/network-request-failed', 'auth/user-disabled'])(
  'keeps all local entries and consumes the confirmation on %s', async code => {
    await confirmIdentity('right');
    mockDelete.mockRejectedValueOnce({ code });
    await expect(deleteAccountAndData()).rejects.toEqual({ code });
    expect(mockClear).not.toHaveBeenCalled();
    expect(mockRemove).not.toHaveBeenCalled();
    await expect(deleteAccountAndData()).rejects.toThrow('Identity not confirmed');
  },
);

it('queues only a request before Auth deletion and clears only the deleted account locally', async () => {
  const set = jest.fn();
  mockQueue.mockImplementationOnce(async write => write({ set }));
  await confirmIdentity('right');
  await deleteAccountAndData();
  expect(set).toHaveBeenCalledTimes(1);
  expect(set).toHaveBeenCalledWith('accountDeletionRequests/u1', { email: mockUser.email, requestedAt: 'server' });
  expect(set.mock.invocationCallOrder[0]).toBeLessThan(mockDelete.mock.invocationCallOrder[0]);
  expect(mockDelete).toHaveBeenCalledWith(mockUser);
  expect(mockClear).toHaveBeenCalledWith('u1');
  expect(mockRemove).toHaveBeenCalledWith(['q1']);
});

it('cancelling Google verification never schedules account cleanup', async () => {
  mockUser.providerData = [{ providerId: 'google.com' }];
  mockGoogle.mockRejectedValueOnce({ code: 'google/cancelled' });
  await expect(confirmIdentity('')).rejects.toMatchObject({ code: 'google/cancelled' });
  expect(mockGoogle).toHaveBeenCalledWith(expect.anything(), mockUser, true);
  await expect(deleteAccountAndData()).rejects.toThrow('Identity not confirmed');
  expect(mockQueue).not.toHaveBeenCalled();
  expect(mockDelete).not.toHaveBeenCalled();
});
