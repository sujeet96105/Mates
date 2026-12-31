import { deleteUser, type Auth, type User } from 'firebase/auth';
import { doc, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore';

// Persist a retryable request before sign-out. This document alone never
// authorizes cleanup, even if the phone loses the Auth response.
export async function requestAccountDeletion(db: Firestore, auth: Auth, user: User) {
  const { uid, email } = user;
  if (!email || !user.emailVerified || auth.currentUser !== user) throw new Error('Account changed');
  const ref = doc(db, 'accountDeletionRequests', uid);
  await runTransaction(db, async tx => {
    tx.set(ref, { email: email.toLowerCase(), requestedAt: serverTimestamp() });
  }, { maxAttempts: 1 });
  if (auth.currentUser !== user || user.uid !== uid) throw new Error('Account changed');
  // Firebase signs this user out on success. Never delete Firestore records here.
  await deleteUser(user);
}
