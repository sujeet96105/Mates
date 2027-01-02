import { NativeModules } from 'react-native';
import {
  Auth, User, linkWithCredential, reauthenticateWithCredential, signInWithCredential, signOut,
} from 'firebase/auth';
import { googleAuth } from '../src/services/googleAuth';

jest.mock('firebase/auth', () => ({
  GoogleAuthProvider: { credential: (token: string) => ({ token }) },
  signInWithCredential: jest.fn(), linkWithCredential: jest.fn(),
  reauthenticateWithCredential: jest.fn(), signOut: jest.fn(),
}));

const choose = jest.fn();
const user = { uid: 'existing', email: 'name@gmail.com', emailVerified: true } as User;
const signedIn = { currentUser: user } as Auth;
const signedOut = { currentUser: null } as Auth;
const credential = { token: 'test' };

beforeEach(() => {
  jest.clearAllMocks();
  NativeModules.BillBuddyGoogle = { choose };
  choose.mockResolvedValue({ email: 'NAME@gmail.com', ...credential });
});

it('links the credential to the original Firebase user without signing in again', async () => {
  await googleAuth(signedIn, user);
  expect(linkWithCredential).toHaveBeenCalledWith(user, credential);
  expect(signInWithCredential).not.toHaveBeenCalled();
});

it('blocks another address, an unverified user or a changed session', async () => {
  for (const change of [{ email: 'other@gmail.com' }, { emailVerified: false }, { uid: 'other' }]) {
    await expect(googleAuth(signedIn, { ...user, ...change })).rejects.toMatchObject({ code: 'google/mismatch' });
  }
  expect(linkWithCredential).not.toHaveBeenCalled();
  expect(signInWithCredential).not.toHaveBeenCalled();
});

it('never falls back to a different login on a link conflict', async () => {
  const conflict = { code: 'auth/credential-already-in-use' };
  (linkWithCredential as jest.Mock).mockRejectedValueOnce(conflict);
  await expect(googleAuth(signedIn, user)).rejects.toBe(conflict);
  expect(signInWithCredential).not.toHaveBeenCalled();
});

it('reauthenticates only the active account for deletion', async () => {
  await googleAuth(signedIn, user, true);
  expect(reauthenticateWithCredential).toHaveBeenCalledWith(user, credential);
  expect(linkWithCredential).not.toHaveBeenCalled();
  expect(signInWithCredential).not.toHaveBeenCalled();
});

it('accepts a verified Google login and signs out unverified results', async () => {
  (signInWithCredential as jest.Mock).mockResolvedValueOnce({ user })
    .mockResolvedValueOnce({ user: { emailVerified: false } });
  await googleAuth(signedOut);
  expect(signInWithCredential).toHaveBeenCalledWith(signedOut, credential);
  expect(signOut).not.toHaveBeenCalled();
  await expect(googleAuth(signedOut)).rejects.toMatchObject({ code: 'google/unverified' });
  expect(signOut).toHaveBeenCalledWith(signedOut);
});

it('leaves the session alone when the picker is cancelled', async () => {
  choose.mockRejectedValueOnce({ code: 'google/cancelled' });
  await expect(googleAuth(signedOut)).rejects.toMatchObject({ code: 'google/cancelled' });
  expect(signInWithCredential).not.toHaveBeenCalled();
});
