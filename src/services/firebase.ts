import { googleOnly } from '../native/GoogleLogin';
import { clearGoogleSession, googleAuth } from './googleAuth';
// firebase.ts - Firebase initialization with Auth and Firestore
import { initializeApp, getApps, FirebaseApp } from "firebase/app";
import { initializeFirestore, Firestore, setLogLevel } from "firebase/firestore";
import FloatingBubble from '../native/FloatingBubble';
import { clearDrafts } from '../data/outbox';
import { requestAccountDeletion } from "../data/deleteUserData";
import {
  initializeAuth,
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  User,
  updateProfile,
  sendPasswordResetEmail,
  sendEmailVerification,
  getReactNativePersistence,
  EmailAuthProvider,
  reauthenticateWithCredential
} from "firebase/auth";
import AsyncStorage from "@react-native-async-storage/async-storage";

// Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyBhkgmgkSTNmFQXfMfQcl6ShA7qJkvRtiI",
  authDomain: "mates-ffbb1.firebaseapp.com",
  projectId: "mates-ffbb1",
  storageBucket: "mates-ffbb1.firebasestorage.app",
  messagingSenderId: "952108330206",
  appId: "1:952108330206:android:bb28b2f29e40d628d0e64f"
};

// Initialize Firebase
let app: FirebaseApp;
let db: Firestore;
let auth: ReturnType<typeof initializeAuth>;

// Ensure initializeAuth is called only once across Fast Refresh
declare const global: any;
if (typeof global !== 'undefined' && global.__FIREBASE_AUTH__ === undefined) {
  global.__FIREBASE_AUTH__ = null;
}

try {
  if (getApps().length === 0) {
    app = initializeApp(firebaseConfig);
    console.log("Firebase app initialized successfully");
  } else {
    app = getApps()[0];
    console.log("Using existing Firebase app instance");
  }

  // ✅ Auth with AsyncStorage persistence (idempotent)
  if (global.__FIREBASE_AUTH__) {
    auth = global.__FIREBASE_AUTH__;
  } else {
    try {
      auth = initializeAuth(app, {
        persistence: getReactNativePersistence(AsyncStorage)
      });
    } catch (e) {
      // If already initialized, fall back to retrieving existing instance
      auth = getAuth(app);
    }
    global.__FIREBASE_AUTH__ = auth;
  }
  console.log("Firebase Auth initialized with AsyncStorage persistence");

  // Firestore with React Native configuration (idempotent, prefer long polling)
  // Keep a single Firestore instance; prefer initializeFirestore for RN
  if (typeof global !== 'undefined' && global.__FIRESTORE__) {
    db = global.__FIRESTORE__ as Firestore;
  } else {
    db = initializeFirestore(app, {
      // Auto-detect long polling to avoid WebChannel issues on some Android devices/emulators
      experimentalAutoDetectLongPolling: true
    });
    if (typeof global !== 'undefined') global.__FIRESTORE__ = db;
  }

  // Reduce Firestore SDK log noise to only errors
  try { setLogLevel('error'); } catch {}

  console.log("Firestore initialized successfully with React Native configuration");
} catch (error) {
  console.error("Firebase initialization error:", (error as Error).message);
  throw error;
}

// ----------------------
// Network retry helpers for Auth
// ----------------------
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(() => resolve(), ms));

const withAuthNetworkRetry = async <T>(op: () => Promise<T>, attempts = 3): Promise<T> => {
  let lastErr: any;
  for (let i = 0; i < attempts; i++) {
    try {
      return await op();
    } catch (e: any) {
      lastErr = e;
      const code = e?.code || e?.message || '';
      const isNetwork = code === 'auth/network-request-failed' || /network/i.test(String(code));
      if (!isNetwork) throw e;
      // Exponential backoff: 400ms, 800ms, 1200ms
      await sleep(400 * (i + 1));
    }
  }
  // Enhance message for UI
  if (lastErr?.code === 'auth/network-request-failed') {
    lastErr.message = 'Network error. Please check your internet connection and try again.';
  }
  throw lastErr;
};

// ----------------------
// Authentication helpers
// ----------------------

/** Thrown when the password is right but the email address is not verified yet. */
export class EmailNotVerifiedError extends Error {
  constructor(readonly mailSent: boolean) {
    super('Email not verified');
  }
}

const trySendVerification = async (user: User) => {
  try {
    await sendEmailVerification(user);
    return true;
  } catch (e: any) {
    console.warn('Verification email not sent:', e?.code ?? e?.message);
    return false;
  }
};

/** Creates the account and signs out again: the app opens only with a verified email. */
const registerUser = async (email: string, password: string, displayName: string): Promise<{ mailSent: boolean }> => {
  const { user } = await withAuthNetworkRetry(() => createUserWithEmailAndPassword(auth, email, password));
  try {
    await updateProfile(user, { displayName });
  } catch (e: any) {
    console.warn('Name not saved during sign-up:', e?.code ?? e?.message); // can be set later in Profile
  }
  const mailSent = await trySendVerification(user);
  await firebaseSignOut(auth);
  return { mailSent };
};

const loginUser = async (email: string, password: string): Promise<void> => {
  const { user } = await withAuthNetworkRetry(() => signInWithEmailAndPassword(auth, email, password));
  if (user.emailVerified) return;
  const mailSent = await trySendVerification(user);
  await firebaseSignOut(auth);
  throw new EmailNotVerifiedError(mailSent);
};

const signOut = async () => {
  await firebaseSignOut(auth);
  clearGoogleSession();
  return true;
};

const resetPassword = async (email: string) => {
  await sendPasswordResetEmail(auth, email);
  return true;
};

const getCurrentUser = (): User | null => auth.currentUser;

const updateUserProfile = async (displayName?: string, photoURL?: string) => {
  const user = getCurrentUser();
  if (!user) throw new Error("No user is signed in");
  await updateProfile(user, { displayName, photoURL });
  return user;
};

/** Reports nobody while an unverified account is signed in for a moment during login or sign-up. */
const subscribeToAuthChanges = (callback: (user: User | null) => void) =>
  onAuthStateChanged(auth, user => callback(user?.emailVerified ? user : null));

// ----------------------
// Account deletion
// ----------------------

let confirmed: { uid: string; at: number } | null = null;

/**
 * Checks the current identity. Must succeed before `deleteAccountAndData`: Firebase refuses to delete an
 * account after an old login, and by then the data would already be gone.
 */
const confirmIdentity = async (password: string): Promise<void> => {
  const user = auth.currentUser;
  if (!user?.email) throw new Error('No user is signed in');
  confirmed = null;
  if (googleOnly(user)) {
    await googleAuth(auth, user, true);
  } else {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
  }
  confirmed = { uid: user.uid, at: Date.now() };
};

// Never erase Firestore data from a client whose Auth deletion may still fail.
const deleteAccountAndData = async (): Promise<void> => {
  const user = auth.currentUser;
  const proof = confirmed;
  confirmed = null;
  if (!user || proof?.uid !== user.uid || Date.now() < proof.at || Date.now() - proof.at > 120000) {
    throw new Error('Identity not confirmed');
  }
  await requestAccountDeletion(db, auth, user);
  clearGoogleSession();
  // Auth deletion is final. A local storage error must not report it as failed.
  try {
    const queued = await FloatingBubble.getPendingExpenses();
    FloatingBubble.removePendingExpenses(queued.filter(row => row.userId === proof.uid).map(row => row.queueId));
  } catch {
    console.warn('Could not clear local bubble entries');
  }
  await clearDrafts(proof.uid).catch(() => console.warn('Could not clear local drafts'));
};

export {
  db,
  auth,
  registerUser,
  loginUser,
  signOut,
  resetPassword,
  updateUserProfile,
  subscribeToAuthChanges,
  googleAuth,
  confirmIdentity,
  deleteAccountAndData
};
