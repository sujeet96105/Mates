// The order matters: an old login must never lose its data while the account stays.
const mockLog: string[] = [];
const mockUser = { uid: 'u1', email: 'A@gmail.com', emailVerified: true };
const mockReauth = jest.fn();
const mockRead = jest.fn();
jest.mock('firebase/app', () => ({ initializeApp: () => ({}), getApps: () => [] }));
jest.mock('firebase/auth', () => ({
  initializeAuth: () => ({ get currentUser() { return mockUser; } }), getAuth: jest.fn(), getReactNativePersistence: jest.fn(),
  EmailAuthProvider: { credential: (e: string, p: string) => `${e}:${p}` },
  reauthenticateWithCredential: (...a: unknown[]) => mockReauth(...a),
  deleteUser: async () => { mockLog.push('account'); },
}));
jest.mock('firebase/firestore', () => {
  const path = (...p: any[]) => p.map(x => (typeof x === 'string' ? x : x?.path)).filter(Boolean).join('/');
  return {
    initializeFirestore: () => ({}), setLogLevel: jest.fn(),
    collection: (...p: any[]) => ({ path: path(...p) }), doc: (...p: any[]) => ({ path: path(...p) }),
    query: (c: any) => c, where: jest.fn(),
    getDocsFromServer: (q: any) => mockRead(q.path),
    writeBatch: () => { const ops: string[] = []; return { delete: (r: any) => ops.push(r.path), commit: async () => { mockLog.push(...ops); } }; },
  };
});
import { confirmPassword, deleteAccountAndData } from '../src/services/firebase';

const DATA: Record<string, string[]> = { expenses: ['expenses/e1', 'expenses/e2'], 'users/u1/sessions': ['users/u1/sessions/g1'] };
beforeEach(() => {
  mockLog.length = 0;
  mockReauth.mockReset().mockResolvedValue({});
  mockRead.mockReset().mockImplementation(async (p: string) => ({ docs: (DATA[p] ?? []).map(x => ({ ref: { path: x } })) }));
});

it('deletes nothing when the password was not confirmed', async () => {
  mockReauth.mockRejectedValueOnce({ code: 'auth/invalid-credential' });
  await expect(confirmPassword('wrong')).rejects.toBeTruthy();
  await expect(deleteAccountAndData()).rejects.toThrow('Password not confirmed');
  expect(mockLog).toEqual([]);
});

it('deletes nothing when some data cannot be read', async () => {
  await confirmPassword('right');
  mockRead.mockRejectedValueOnce({ code: 'unavailable' });
  await expect(deleteAccountAndData()).rejects.toBeTruthy();
  expect(mockLog).toEqual([]);
});

it('deletes the data and then the account', async () => {
  await confirmPassword('right');
  await deleteAccountAndData();
  expect(mockReauth).toHaveBeenCalledWith(mockUser, 'A@gmail.com:right');
  expect(mockLog).toEqual(['expenses/e1', 'expenses/e2', 'users/u1/sessions/g1', 'users/u1', 'account']);
});
