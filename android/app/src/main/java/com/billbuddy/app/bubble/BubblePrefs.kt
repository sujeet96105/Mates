package com.billbuddy.app.bubble

import android.content.Context
import android.content.SharedPreferences
import android.os.Build
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject

/** Shared storage for the bubble: on/off flag, signed-in user context, and the offline queue. */
object BubblePrefs {
    const val PREFS_NAME = "MatesBubblePrefs"
    const val KEY_ENABLED = "bubbleEnabled"
    const val KEY_OWNER_ID = "ownerId"
    const val KEY_USER_ID = "userId"
    const val KEY_USER_DISPLAY = "userDisplayName"
    const val KEY_SESSION_ID = "activeSessionId"
    const val KEY_CATEGORIES = "categories"
    const val KEY_FRIENDS = "friends"
    const val KEY_POOL_ENABLED = "poolEnabled"

    /** `paidBy` value for expenses paid from the common pool; same as POOL_NAME in src/domain/types.ts. */
    const val POOL_NAME = "Common Pool"

    /** Session id of the private "Just me" space; same as SOLO_ID in src/domain/types.ts. */
    const val SOLO_ID = "solo"
    const val KEY_THEME_PRIMARY = "themePrimary"
    const val KEY_THEME_ACCENT = "themeAccent"
    const val KEY_THEME_DARK = "themeDark"
    /** Where the user left the bubble: screen side, and height as a fraction of the screen. */
    const val KEY_ON_LEFT = "bubbleOnLeft"
    const val KEY_HEIGHT = "bubbleHeight"
    private const val KEY_PENDING = "pendingExpenses"
    private const val MAX_PENDING = 200

    val DEFAULT_CATEGORIES = listOf(
        "Groceries", "Utilities", "Rent", "Internet", "Household Items", "Entertainment", "Other"
    )

    fun prefs(ctx: Context): SharedPreferences =
        ctx.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun canDrawOverlays(ctx: Context): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(ctx)

    fun isEnabled(ctx: Context): Boolean = prefs(ctx).getBoolean(KEY_ENABLED, false)

    fun setEnabled(ctx: Context, enabled: Boolean) {
        prefs(ctx).edit().putBoolean(KEY_ENABLED, enabled).apply()
    }

    /**
     * Reads a list stored as a JSON array. Falls back to the old comma-separated format
     * written by earlier builds.
     */
    fun readList(ctx: Context, key: String): List<String> {
        val raw = prefs(ctx).getString(key, null)?.trim().orEmpty()
        if (raw.isEmpty()) return emptyList()
        if (raw.startsWith("[")) {
            return try {
                val arr = JSONArray(raw)
                (0 until arr.length()).map { arr.optString(it).trim() }.filter { it.isNotEmpty() }.distinct()
            } catch (_: Exception) {
                emptyList()
            }
        }
        return raw.split(",").map { it.trim() }.filter { it.isNotEmpty() }.distinct()
    }

    // ── Offline queue (expenses added from the bubble while the app was not running) ──

    fun pendingJson(ctx: Context): String = prefs(ctx).getString(KEY_PENDING, "[]") ?: "[]"

    private fun pendingArray(ctx: Context): JSONArray = try {
        JSONArray(pendingJson(ctx))
    } catch (_: Exception) {
        JSONArray()
    }

    @Synchronized
    fun enqueue(ctx: Context, expense: JSONObject): Boolean {
        val arr = pendingArray(ctx)
        if (arr.length() >= MAX_PENDING) return false
        arr.put(expense)
        prefs(ctx).edit().putString(KEY_PENDING, arr.toString()).apply()
        return true
    }

    @Synchronized
    fun removePending(ctx: Context, queueIds: Set<String>) {
        if (queueIds.isEmpty()) return
        val arr = pendingArray(ctx)
        val kept = JSONArray()
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            if (!queueIds.contains(item.optString("queueId"))) kept.put(item)
        }
        prefs(ctx).edit().putString(KEY_PENDING, kept.toString()).apply()
    }
}
