import { NativeModules, Platform } from 'react-native';

/**
 * FloatingBubble: thin TypeScript wrapper around the native Android module
 * (android/app/src/main/java/com/billbuddy/app/bubble/FloatingBubbleModule.kt).
 *
 * On non-Android platforms (or if the module is missing) every method is a safe no-op.
 */
const native: any = Platform.OS === 'android' ? NativeModules.FloatingBubble : undefined;

/** Events emitted by the native side through DeviceEventEmitter. */
export const BubbleEvents = {
  /** Feature turned off from the notification ("Turn off"). */
  DISABLED: 'ON_BUBBLE_DISABLED',
} as const;

const FloatingBubble = {
  /** True when the native module is available (Android build with the bubble package registered). */
  isSupported(): boolean {
    return !!native;
  },

  /** Start (or re-show) the floating bubble service. Call only after canDrawOverlays() is true. */
  startBubble(): void {
    native?.startBubble();
  },

  /** Stop the floating bubble service. */
  stopBubble(): void {
    native?.stopBubble();
  },

  /** True if the "Display over other apps" (SYSTEM_ALERT_WINDOW) permission is granted. */
  async canDrawOverlays(): Promise<boolean> {
    if (!native) return false;
    try {
      return await native.canDrawOverlays();
    } catch {
      return false;
    }
  },

  /** Opens the system "Display over other apps" screen for this app. */
  async requestOverlayPermission(): Promise<void> {
    if (!native) return;
    try {
      await native.requestOverlayPermission();
    } catch {
      // ignore: caller re-checks canDrawOverlays() when the app becomes active again
    }
  },

  /** False when battery optimisation may stop the bubble after the app is swiped away. */
  async isIgnoringBatteryOptimizations(): Promise<boolean> {
    if (!native?.isIgnoringBatteryOptimizations) return true;
    try {
      return await native.isIgnoringBatteryOptimizations();
    } catch {
      return true;
    }
  },

  /** Opens this app's system settings (Battery → Unrestricted, Auto-start on some phones). */
  async openAppSettings(): Promise<void> {
    try {
      await native?.openAppSettings();
    } catch {
      // ignore
    }
  },

  /** Persisted on/off state (native SharedPreferences, also read by the boot receiver). */
  async isEnabled(): Promise<boolean> {
    if (!native) return false;
    try {
      return await native.isBubbleEnabled();
    } catch {
      return false;
    }
  },

  setEnabled(enabled: boolean): void {
    native?.setBubbleEnabled(enabled);
  },

  /**
   * Push signed-in user context into SharedPreferences so the quick-add form can show the
   * current session's people and categories. Lists are passed as JSON (names may contain commas).
   */
  saveUserInfo(userId: string, displayName: string, sessionId: string, categories: string[], friends: string[], ownerId: string): void {
    if (native?.saveUserInfoWithOwner) {
      native.saveUserInfoWithOwner(ownerId, userId, displayName, sessionId, JSON.stringify(categories), JSON.stringify(friends));
      return;
    }
    native?.saveUserInfo(userId, displayName, sessionId, JSON.stringify(categories), JSON.stringify(friends));
  },

  /** Whether the active group has a common pool, so the bubble offers it under "Paid by". */
  setPoolEnabled(enabled: boolean): void {
    native?.setPoolEnabled?.(enabled);
  },

  /** Theme colours (#RRGGBB) so the bubble and its quick-add sheet match the app. */
  setTheme(primary: string, accent: string, isDark: boolean): void {
    native?.setBubbleTheme?.(primary, accent, isDark);
  },

  /** Remove user context (on sign-out) so the bubble cannot save to a previous account. */
  clearUserInfo(): void {
    native?.clearUserInfo();
  },

  /** Report the result of saving a queued bubble expense. `message` is shown in the bubble's form. */
  reportQueuedResult(queueId: string, success: boolean, message: string | null): void {
    native?.reportQueuedResult(queueId, success, message);
  },

  /** Expenses the bubble queued while the app was not running (JSON objects with a `queueId`). */
  async getPendingExpenses(): Promise<Array<Record<string, unknown> & { queueId: string }>> {
    if (!native) return [];
    const raw: string = await native.getPendingExpenses();
    const parsed = JSON.parse(raw || '[]');
    if (!Array.isArray(parsed)) throw new Error('Could not read pending bubble expenses');
    return parsed;
  },

  /** Remove queued expenses that were saved successfully. */
  removePendingExpenses(queueIds: string[]): void {
    if (queueIds.length > 0) native?.removePendingExpenses(JSON.stringify(queueIds));
  },
};

export default FloatingBubble;
