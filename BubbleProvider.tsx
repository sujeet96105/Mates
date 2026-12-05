import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, AppStateStatus, DeviceEventEmitter, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from './AuthProvider';
import { useAppState } from './AppStateProvider';
import { useAppMessage } from './AppMessage';
import FloatingBubble, { BubbleEvents } from './src/native/FloatingBubble';
import { syncBubbleQueue } from './src/bubble/syncBubbleQueue';

/** Old JS-only storage key; migrated to the native flag on first run. */
const LEGACY_STORAGE_KEY = 'mates:bubble:enabled';

interface BubbleContextValue {
  /** Feature is available on this device (Android with the native module). */
  isSupported: boolean;
  /** Toggle state shown in Settings. Only true once the overlay permission is granted. */
  bubbleEnabled: boolean;
  isLoading: boolean;
  onToggle: (value: boolean) => Promise<void>;
}

const BubbleContext = createContext<BubbleContextValue | undefined>(undefined);

/**
 * Owns the Floating Quick-Add Bubble for the whole signed-in session:
 *  - restores the persisted toggle and re-checks the overlay permission
 *  - keeps the native side updated with the user, active session, people and categories
 *  - syncs expenses the bubble queued (the native side also starts a Headless JS task for this,
 *    see src/bubble/syncBubbleQueue.ts, so saving works while the app is in the background)
 *  - stops the bubble on sign-out
 * Mounted once in App.tsx so it works regardless of which screen is open.
 */
export const BubbleProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isLoading: authLoading } = useAuth();
  const { activeSessionId, categories, friends } = useAppState();
  const { showMessage } = useAppMessage();

  const isSupported = FloatingBubble.isSupported();
  const [bubbleEnabled, setBubbleEnabled] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const awaitingPermissionRef = useRef(false);

  // Latest values for native event callbacks (avoids stale closures).
  const latest = useRef({ user, bubbleEnabled });
  latest.current = { user, bubbleEnabled };

  const setEnabledEverywhere = useCallback((value: boolean) => {
    setBubbleEnabled(value);
    FloatingBubble.setEnabled(value);
  }, []);

  // ── Restore persisted state ─────────────────────────────────────────────
  useEffect(() => {
    if (!isSupported) {
      setIsLoading(false);
      return;
    }
    (async () => {
      try {
        let enabled = await FloatingBubble.isEnabled();
        const legacy = await AsyncStorage.getItem(LEGACY_STORAGE_KEY);
        if (legacy !== null) {
          if (legacy === 'true') enabled = true;
          await AsyncStorage.removeItem(LEGACY_STORAGE_KEY);
        }
        if (enabled && !(await FloatingBubble.canDrawOverlays())) {
          enabled = false; // permission revoked from system settings
        }
        setEnabledEverywhere(enabled);
      } finally {
        setIsLoading(false);
      }
    })();
  }, [isSupported, setEnabledEverywhere]);

  // ── Keep native context in sync (also used by the bubble after a reboot) ──
  useEffect(() => {
    if (!isSupported || authLoading) return;
    if (!user) {
      FloatingBubble.clearUserInfo();
      return;
    }
    if (activeSessionId) {
      FloatingBubble.saveUserInfo(
        user.uid,
        user.displayName ?? user.email ?? '',
        activeSessionId,
        categories,
        friends || [],
      );
    }
  }, [isSupported, authLoading, user, activeSessionId, categories, friends]);

  // ── Start / stop the service ────────────────────────────────────────────
  useEffect(() => {
    if (!isSupported || isLoading || authLoading) return;
    if (user && bubbleEnabled) FloatingBubble.startBubble();
    else FloatingBubble.stopBubble();
  }, [isSupported, isLoading, authLoading, user, bubbleEnabled]);

  // ── Turned off from the notification ────────────────────────────────────
  useEffect(() => {
    if (!isSupported) return;
    const sub = DeviceEventEmitter.addListener(BubbleEvents.DISABLED, () => setBubbleEnabled(false));
    return () => sub.remove();
  }, [isSupported]);

  // ── Sync anything still queued by the bubble (normally the headless task already did) ──
  const flushQueue = useCallback(async () => {
    const { saved } = await syncBubbleQueue();
    if (saved > 0) {
      showMessage({
        title: 'Quick-add synced',
        message: `${saved} expense${saved > 1 ? 's' : ''} added from the floating bubble.`,
        variant: 'success',
      });
    }
  }, [showMessage]);

  useEffect(() => {
    if (!isSupported || authLoading || !user) return;
    flushQueue().catch(e => console.warn('[QuickAdd] queue sync failed', e));
  }, [isSupported, authLoading, user, flushQueue]);

  // ── Back from system settings: confirm permission; detect revocation ───
  useEffect(() => {
    if (!isSupported) return;
    const sub = AppState.addEventListener('change', async (state: AppStateStatus) => {
      if (state !== 'active') return;
      const granted = await FloatingBubble.canDrawOverlays();
      if (awaitingPermissionRef.current) {
        awaitingPermissionRef.current = false;
        if (granted) {
          setEnabledEverywhere(true);
        } else {
          setEnabledEverywhere(false);
          Alert.alert('Permission not granted', 'The floating bubble stays off. You can turn it on any time from your profile.');
        }
      } else if (!granted) {
        setBubbleEnabled(prev => {
          if (prev) FloatingBubble.setEnabled(false);
          return false;
        });
      } else if (latest.current.bubbleEnabled && latest.current.user) {
        // Opening the app brings back a bubble that was temporarily hidden.
        FloatingBubble.startBubble();
      }
      if (latest.current.user) flushQueue().catch(() => {});
    });
    return () => sub.remove();
  }, [isSupported, setEnabledEverywhere, flushQueue]);

  // ── Toggle from Settings ────────────────────────────────────────────────
  const onToggle = useCallback(async (value: boolean) => {
    if (!isSupported) return;
    if (!value) {
      setEnabledEverywhere(false);
      return;
    }
    if (await FloatingBubble.canDrawOverlays()) {
      setEnabledEverywhere(true);
      return;
    }
    // Rationale before redirecting (required for Play policy on sensitive permissions).
    Alert.alert(
      'Allow "Display over other apps"',
      'Bill Buddy uses this permission only to show a small floating button, so you can add an expense instantly without opening the app.\n\nOn the next screen, turn on "Allow display over other apps", then come back.',
      [
        { text: 'Not now', style: 'cancel', onPress: () => setEnabledEverywhere(false) },
        {
          text: 'Continue',
          onPress: () => {
            awaitingPermissionRef.current = true;
            FloatingBubble.requestOverlayPermission();
          },
        },
      ],
      { cancelable: false },
    );
  }, [isSupported, setEnabledEverywhere]);

  const value = useMemo<BubbleContextValue>(
    () => ({ isSupported: isSupported && Platform.OS === 'android', bubbleEnabled, isLoading, onToggle }),
    [isSupported, bubbleEnabled, isLoading, onToggle],
  );

  return <BubbleContext.Provider value={value}>{children}</BubbleContext.Provider>;
};

export function useBubbleSettings(): BubbleContextValue {
  const ctx = useContext(BubbleContext);
  if (!ctx) throw new Error('useBubbleSettings must be used within a BubbleProvider');
  return ctx;
}
