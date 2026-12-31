package com.billbuddy.app.bubble

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import org.json.JSONArray

/**
 * FloatingBubbleModule
 *
 * React Native bridge for the floating quick-add bubble:
 *  - start/stop the overlay service, check and request the overlay permission
 *  - persist the on/off flag natively (read by BootReceiver after a reboot)
 *  - expose the queue of bubble expenses to JS and receive per-expense save results
 */
class FloatingBubbleModule(
    private val reactCtx: ReactApplicationContext
) : ReactContextBaseJavaModule(reactCtx) {

    companion object {
        @Volatile
        var instance: FloatingBubbleModule? = null
            private set

    }

    init {
        instance = this
    }

    override fun getName(): String = "FloatingBubble"

    override fun invalidate() {
        if (instance === this) instance = null
        super.invalidate()
    }

    // ── Service control ───────────────────────────────────────────────────

    @ReactMethod
    fun startBubble() {
        FloatingBubbleService.start(reactCtx.applicationContext, FloatingBubbleService.ACTION_START)
    }

    @ReactMethod
    fun stopBubble() {
        val ctx = reactCtx.applicationContext
        ctx.stopService(Intent(ctx, FloatingBubbleService::class.java))
    }

    // ── Permission ────────────────────────────────────────────────────────

    @ReactMethod
    fun canDrawOverlays(promise: Promise) {
        promise.resolve(BubblePrefs.canDrawOverlays(reactCtx))
    }

    /** Opens Settings > "Display over other apps" for this package. */
    @ReactMethod
    fun requestOverlayPermission(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val intent = Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:${reactCtx.packageName}")
                ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                val activity = reactCtx.currentActivity
                if (activity != null) activity.startActivity(intent) else reactCtx.startActivity(intent)
            }
            promise.resolve(true)
        } catch (e: Exception) {
            // Some OEM builds lack the per-app screen; fall back to the app details page.
            try {
                val fallback = Intent(
                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:${reactCtx.packageName}")
                ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                reactCtx.startActivity(fallback)
                promise.resolve(true)
            } catch (e2: Exception) {
                promise.reject("OVERLAY_SETTINGS", e2.message, e2)
            }
        }
    }

    // ── Background reliability ────────────────────────────────────────────

    /** False when Android's battery optimisation may stop the bubble when the app is closed. */
    @ReactMethod
    fun isIgnoringBatteryOptimizations(promise: Promise) {
        try {
            val pm = reactCtx.getSystemService(Context.POWER_SERVICE) as PowerManager
            promise.resolve(pm.isIgnoringBatteryOptimizations(reactCtx.packageName))
        } catch (e: Exception) {
            promise.resolve(true) // unknown: don't nag
        }
    }

    /**
     * Opens this app's system settings page, where the user can set Battery to "Unrestricted" /
     * "Allow background activity" (and on many OEMs, Auto-start). Uses no special permission.
     */
    @ReactMethod
    fun openAppSettings(promise: Promise) {
        try {
            val intent = Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:${reactCtx.packageName}")
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            reactCtx.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("APP_SETTINGS", e.message, e)
        }
    }

    // ── Persisted state ───────────────────────────────────────────────────

    @ReactMethod
    fun isBubbleEnabled(promise: Promise) {
        promise.resolve(BubblePrefs.isEnabled(reactCtx))
    }

    @ReactMethod
    fun setBubbleEnabled(enabled: Boolean) {
        BubblePrefs.setEnabled(reactCtx, enabled)
    }

    /** categoriesJson / friendsJson are JSON string arrays (names may contain commas). */
    @ReactMethod
    fun saveUserInfoWithOwner(ownerId: String, userId: String, displayName: String, sessionId: String, categoriesJson: String, friendsJson: String) {
        BubblePrefs.prefs(reactCtx).edit()
            .putString(BubblePrefs.KEY_OWNER_ID, ownerId)
            .putString(BubblePrefs.KEY_USER_ID, userId)
            .putString(BubblePrefs.KEY_USER_DISPLAY, displayName)
            .putString(BubblePrefs.KEY_SESSION_ID, sessionId)
            .putString(BubblePrefs.KEY_CATEGORIES, categoriesJson)
            .putString(BubblePrefs.KEY_FRIENDS, friendsJson)
            .apply()
    }

    /** Whether the active group uses a common pool, so the bubble can offer it under "Paid by". */
    @ReactMethod
    fun setPoolEnabled(enabled: Boolean) {
        BubblePrefs.prefs(reactCtx).edit().putBoolean(BubblePrefs.KEY_POOL_ENABLED, enabled).apply()
    }

    @ReactMethod
    fun clearUserInfo() {
        BubblePrefs.prefs(reactCtx).edit()
            .remove(BubblePrefs.KEY_OWNER_ID)
            .remove(BubblePrefs.KEY_USER_ID)
            .remove(BubblePrefs.KEY_USER_DISPLAY)
            .remove(BubblePrefs.KEY_SESSION_ID)
            .remove(BubblePrefs.KEY_CATEGORIES)
            .remove(BubblePrefs.KEY_FRIENDS)
            .remove(BubblePrefs.KEY_POOL_ENABLED)
            .apply()
    }

    // ── Theme ─────────────────────────────────────────────────────────────

    /** The app's theme colours (#RRGGBB) so the bubble and its sheet match Bill Buddy. */
    @ReactMethod
    fun setBubbleTheme(primary: String, accent: String, isDark: Boolean) {
        val ctx = reactCtx.applicationContext
        val changed = BubbleTheme.save(ctx, primary, accent, isDark)
        if (changed && FloatingBubbleService.isRunning) {
            FloatingBubbleService.start(ctx, FloatingBubbleService.ACTION_THEME)
        }
    }

    // ── Offline queue ─────────────────────────────────────────────────────

    @ReactMethod
    fun getPendingExpenses(promise: Promise) {
        promise.resolve(BubblePrefs.pendingJson(reactCtx))
    }

    @ReactMethod
    fun removePendingExpenses(queueIdsJson: String) {
        val ids = mutableSetOf<String>()
        try {
            val arr = JSONArray(queueIdsJson)
            for (i in 0 until arr.length()) ids.add(arr.getString(i))
        } catch (_: Exception) { return }
        BubblePrefs.removePending(reactCtx, ids)
    }

    // ── Save results ──────────────────────────────────────────────────────

    /** Called from JS (syncBubbleQueue) after trying to save a queued expense. */
    @ReactMethod
    fun reportQueuedResult(queueId: String, success: Boolean, message: String?) {
        BubbleSaveResults.deliver(queueId, success, message)
    }

    /** True when JS is running and can receive events. */
    fun isJsReady(): Boolean = try {
        reactCtx.hasActiveReactInstance()
    } catch (_: Exception) {
        false
    }

    /** Feature switched off from the notification; keeps the Settings toggle in sync. */
    fun notifyBubbleDisabled() {
        if (!isJsReady()) return
        try {
            reactCtx
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("ON_BUBBLE_DISABLED", null)
        } catch (_: Exception) {}
    }

    // Required for NativeEventEmitter on the JS side (no-ops; events go through DeviceEventEmitter).
    @ReactMethod fun addListener(eventName: String) {}
    @ReactMethod fun removeListeners(count: Int) {}
}
