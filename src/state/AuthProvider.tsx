import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  auth, googleAuth, confirmIdentity, deleteAccountAndData, EmailNotVerifiedError, loginUser, registerUser, resetPassword, signOut,
  subscribeToAuthChanges, updateUserProfile,
} from '../services/firebase';
import { useAppMessage } from '../ui/AppMessage';

/** Actions resolve with a message to show in the form, or null when they worked. */
type Result = Promise<string | null>;

interface AuthContextType {
  user: User | null;
  /** Checking who is signed in, signing out or deleting the account. Forms show their own progress. */
  isLoading: boolean;
  login: (email: string, password: string) => Result;
  register: (email: string, password: string, displayName: string) => Result;
  googleLogin: () => Result;
  linkGoogle: () => Result;
  logout: () => Promise<void>;
  resetUserPassword: (email: string) => Result;
  updateProfile: (displayName: string) => Result;
  /** Checks the current identity before anything is deleted. */
  deleteAccount: (password: string) => Result;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const MESSAGES: Record<string, string> = {
  'google/cancelled': 'Google verification cancelled.',
  'google/no-account': 'Add a Google account to your device and try again.',
  'google/unavailable': 'Google sign-in is unavailable. Check Google Play services or use email.',
  'google/mismatch': 'Choose the same Google email as your Bill Buddy account.',
  'google/unverified': 'Google could not verify this email. Use email login.',
  'auth/operation-not-allowed': 'This sign-in method is disabled. Try email login.',
  'auth/account-exists-with-different-credential': 'Log in with your password, then choose Link Google in Profile.',
  'auth/credential-already-in-use': 'This Google account is linked to another account. Your records were not moved.',
  'auth/invalid-credential': 'Incorrect email or password.',
  'auth/wrong-password': 'Incorrect email or password.',
  'auth/user-not-found': 'Incorrect email or password.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/email-already-in-use': 'This email already has an account. Log in instead.',
  'auth/weak-password': 'Choose a stronger password.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes and try again.',
  'auth/network-request-failed': 'No internet connection. Check it and try again.',
  'auth/user-disabled': 'This account has been turned off.',
};

const errorText = (error: any): string => {
  if (MESSAGES[error?.code]) return MESSAGES[error.code];
  console.warn('[Auth]', error?.code ?? error?.message);
  return 'Something went wrong. Please try again.';
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { showMessage } = useAppMessage();
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [version, refresh] = useState(0);

  useEffect(() => subscribeToAuthChanges(currentUser => {
    setUser(currentUser);
    setIsLoading(false);
  }), []);

  const login = useCallback(async (email: string, password: string): Result => {
    try {
      await loginUser(email, password);
      return null;
    } catch (error: any) {
      if (error instanceof EmailNotVerifiedError) {
        return error.mailSent
          ? 'Verify your email first. We sent you a new link. Check Spam too.'
          : 'Verify your email first. Use the link we sent you earlier. Check Spam too.';
      }
      return errorText(error);
    }
  }, []);

  const googleLogin = useCallback(async (): Result => {
    try {
      await googleAuth(auth);
      return null;
    } catch (error: any) {
      if (error?.code === 'google/cancelled') return null;
      if (error?.code === 'auth/invalid-credential') return 'Google sign-in failed. Please use email login.';
      return errorText(error);
    }
  }, []);

  const linkGoogle = useCallback(async (): Result => {
    if (!user) return 'Log in first.';
    try {
      await googleAuth(auth, user);
      refresh(n => n + 1);
      showMessage({ title: 'Google linked', message: 'You can now sign in either way.', variant: 'success' });
      return null;
    } catch (error) {
      return errorText(error);
    }
  }, [user, showMessage]);

  const register = useCallback(async (email: string, password: string, displayName: string): Result => {
    try {
      const { mailSent } = await registerUser(email, password, displayName);
      if (!mailSent) {
        showMessage({ title: 'Account created', message: 'We could not send the email. Log in to get a new link.', variant: 'warning', durationMs: 6000 });
      }
      return null;
    } catch (error) {
      return errorText(error);
    }
  }, [showMessage]);

  const resetUserPassword = useCallback(async (email: string): Result => {
    try {
      await resetPassword(email);
      return null;
    } catch (error: any) {
      // Same answer as for a known email, so nobody can find out who has an account.
      return error?.code === 'auth/user-not-found' ? null : errorText(error);
    }
  }, []);

  const logout = useCallback(async () => {
    setIsLoading(true);
    try {
      await signOut();
    } catch (error) {
      showMessage({ title: 'Could not log out', message: errorText(error), variant: 'error' });
    } finally {
      setIsLoading(false);
    }
  }, [showMessage]);

  const updateProfile = useCallback(async (displayName: string): Result => {
    try {
      await updateUserProfile(displayName);
      refresh(n => n + 1); // Firebase changes the same user object, which React cannot notice
      showMessage({ title: 'Profile updated', message: 'Your changes were saved.', variant: 'success' });
      return null;
    } catch (error) {
      return errorText(error);
    }
  }, [showMessage]);

  const deleteAccount = useCallback(async (password: string): Result => {
    try {
      await confirmIdentity(password);
    } catch (error: any) {
      return error?.code === 'auth/invalid-credential' || error?.code === 'auth/wrong-password' ? 'Incorrect password.' : errorText(error);
    }
    setDeleting(true);
    try {
      await deleteAccountAndData();
      showMessage({ title: 'Account deleted', message: 'Your sign-in was deleted. Your data is queued for cleanup.', variant: 'success' });
      return null;
    } catch (error) {
      const message = errorText(error);
      showMessage({ title: 'Deletion not confirmed', message: 'If you can still sign in, your data is intact. Check your connection or email billbuddy87@gmail.com.', variant: 'error', durationMs: 6000 });
      return message;
    } finally {
      setDeleting(false);
    }
  }, [showMessage]);

  // While deleting, the rest of the app sees nobody signed in. Otherwise it would notice the missing
  // groups and create a new default one, which would stay behind after the account is gone.
  const value = useMemo<AuthContextType>(
    () => ({ user: deleting ? null : user, isLoading: isLoading || deleting, login, register, googleLogin, linkGoogle, logout, resetUserPassword, updateProfile, deleteAccount }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `version`: the same user object with a new name
    [user, version, deleting, isLoading, login, register, googleLogin, linkGoogle, logout, resetUserPassword, updateProfile, deleteAccount],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
