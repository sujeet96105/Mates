import { NativeModules } from 'react-native';
import {
  Auth, GoogleAuthProvider, linkWithCredential, reauthenticateWithCredential,
  signInWithCredential, signOut, User,
} from 'firebase/auth';

function fail(code: string): never {
  throw Object.assign(new Error(code), { code });
}

export function clearGoogleSession() {
  NativeModules.BillBuddyGoogle?.clear?.();
}

// Email is only a picker guard. Firebase verifies the token and owns the UID.
// Never copy documents, resolve a UID from email, or merge two accounts here.
export async function googleAuth(auth: Auth, target?: User, reauth = false) {
  const { email, token } = await NativeModules.BillBuddyGoogle.choose();
  if (!token || !email) fail('google/unavailable');
  if (target) {
    if (auth.currentUser?.uid !== target.uid || !target.emailVerified ||
        target.email?.toLowerCase() !== email.toLowerCase()) fail('google/mismatch');
    const credential = GoogleAuthProvider.credential(token);
    if (reauth) {
      await reauthenticateWithCredential(target, credential);
    } else {
      await linkWithCredential(target, credential);
    }
    return;
  }
  if (reauth || auth.currentUser) fail('google/mismatch');
  const result = await signInWithCredential(auth, GoogleAuthProvider.credential(token));
  if (!result.user.emailVerified) {
    await signOut(auth);
    fail('google/unverified');
  }
}
