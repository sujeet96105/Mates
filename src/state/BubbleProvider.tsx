import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, AppStateStatus, DeviceEventEmitter, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from './AuthProvider';
import { useAppState } from './AppStateProvider';
import { useAppMessage } from '../ui/AppMessage';
import { useTheme } from '../theme/useTheme';
import FloatingBubble, { BubbleEvents } from '../native/FloatingBubble';
import { useGroupMoney } from './GroupMoneyProvider';
import { syncBubbleQueue } from '../bubble/syncBubbleQueue';

/** Old JS-only storage key; migrated to the native flag on first run. */
const LEGACY_STORAGE_KEY = 'mates:bubble:enabled';

interface BubbleContextValue {
  /** Feature is available on this device (Android with the native module). */
  isSupported: boolean;
  /** Toggle state shown in Settings. Only true once the overlay permission is granted. */
  bubbleEnabled: boolean;
  isLoading: boolean;
  onToggle: (value: boolean) => Promise<void>;
  /** Battery optimisation is on, so some phones may stop the bubble when the app is swiped away. */
  batteryRestricted: boolean;
  /** Opens the app's system settings so the user can allow background activity. */
  openBatterySettings: () => void;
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
  const { activeOwnerId, activeSessionId, categories, friends, isLoading: groupLoading } = useAppState();
  const { poolEnabled } = useGroupMoney();
  const { showMessage, confirm } = useAppMessage();
  const { colors, isDarkMode } = useTheme();

  const isSupported = FloatingBubble.isSupported();
  const [bubbleEnabled, setBubbleEnabled] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const awaitingPermissionRef = useRef(false);
  const [batteryRestricted, setBatteryRestricted] = useState(false);

  const refreshBattery = useCallback(async () => {
    setBatteryRestricted(!(await FloatingBubble.isIgnoringBatteryOptimizations()));
  }, []);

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
    // While a group loads its friends are empty: keep what the bubble has, so it stays usable.
    if (activeSessionId && activeOwnerId && !groupLoading) {
      FloatingBubble.saveUserInfo(
        user.uid,
        user.displayName ?? user.email ?? '',
        activeSessionId,
        categories,
        friends || [],
        activeOwnerId,
      );
    }
  }, [isSupported, authLoading, user, activeOwnerId, activeSessionId, categories, friends, groupLoading]);

  useEffect(() => {
    if (isSupported && user && !groupLoading) FloatingBubble.setPoolEnabled(poolEnabled);
  }, [isSupported, user, poolEnabled, groupLoading]);

  // ── Match the bubble to the app theme (preset + light/dark) ─────────────
  useEffect(() => {
    if (!isSupported) return;
    FloatingBubble.setTheme(colors.primary, colors.accent, isDarkMode);
  }, [isSupported, colors.primary, colors.accent, isDarkMode]);

  // ── Start / stop the service ────────────────────────────────────────────
  useEffect(() => {
    if (!isSupported || isLoading || authLoading) return;
    if (user && bubbleEnabled) FloatingBubble.startBubble();
    else FloatingBubble.stopBubble();
  }, [isSupported, isLoading, authLoading, user, bubbleEnabled]);

  // ── Battery optimisation status (checked when the bubble is on) ──────────
  useEffect(() => {
    if (!isSupported || !bubbleEnabled) return;
    refreshBattery().catch(() => {});
  }, [isSupported, bubbleEnabled, refreshBattery]);

  const openBatterySettings = useCallback(() => {
    FloatingBubble.openAppSettings();
  }, []);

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
      refreshBattery().catch(() => {});
      const granted = await FloatingBubble.canDrawOverlays();
      if (awaitingPermissionRef.current) {
        awaitingPermissionRef.current = false;
        if (granted) {
          setEnabledEverywhere(true);
          showMessage({
            title: 'Bubble is on',
            message: 'Tap the floating bubble from any screen to add an expense.',
            variant: 'success',
          });
        } else {
          setEnabledEverywhere(false);
          showMessage({
            title: 'Permission not granted',
            message: 'The floating bubble stays off. You can turn it on any time from your profile.',
            variant: 'warning',
          });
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
  }, [isSupported, setEnabledEverywhere, flushQueue, refreshBattery, showMessage]);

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
    const proceed = await confirm({
      icon: '💬',
      title: 'Allow the floating bubble',
      message:
        'Bill Buddy uses "Display over other apps" only to show a small floating button, so you can add an expense instantly from any screen.',
      steps: [
        'Tap Continue to open the settings screen.',
        'Turn on "Allow display over other apps".',
        'Come back to Bill Buddy. The bubble appears right away.',
      ],
      confirmLabel: 'Continue',
      cancelLabel: 'Not now',
    });
    if (!proceed) {
      setEnabledEverywhere(false);
      return;
    }
    awaitingPermissionRef.current = true;
    FloatingBubble.requestOverlayPermission();
  }, [isSupported, setEnabledEverywhere, confirm]);

  const value = useMemo<BubbleContextValue>(
    () => ({
      isSupported: isSupported && Platform.OS === 'android',
      bubbleEnabled,
      isLoading,
      onToggle,
      batteryRestricted,
      openBatterySettings,
    }),
    [isSupported, bubbleEnabled, isLoading, onToggle, batteryRestricted, openBatterySettings],
  );

  return <BubbleContext.Provider value={value}>{children}</BubbleContext.Provider>;
};

export function useBubbleSettings(): BubbleContextValue {
  const ctx = useContext(BubbleContext);
  if (!ctx) throw new Error('useBubbleSettings must be used within a BubbleProvider');
  return ctx;
}
