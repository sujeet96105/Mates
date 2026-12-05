package com.billbuddy.app.bubble

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable

/**
 * Colours for the floating bubble and its quick-add sheet, taken from the user's Bill Buddy theme
 * (color preset + light/dark mode). JS pushes them through FloatingBubbleModule.setBubbleTheme;
 * until then the original violet dark look is used.
 */
data class BubblePalette(
    val primary: Int,
    val accent: Int,
    val dark: Boolean,
) {
    val sheet: Int = if (dark) 0xFF1E293B.toInt() else 0xFFFFFFFF.toInt()
    val field: Int = if (dark) 0xFF0F172A.toInt() else 0xFFF1F5F9.toInt()
    val border: Int = if (dark) 0xFF334155.toInt() else 0xFFE2E8F0.toInt()
    val text: Int = if (dark) 0xFFF1F5F9.toInt() else 0xFF1F2937.toInt()
    val textSecondary: Int = if (dark) 0xFF94A3B8.toInt() else 0xFF6B7280.toInt()
    val hint: Int = if (dark) 0xFF64748B.toInt() else 0xFF9CA3AF.toInt()
    val handle: Int = if (dark) 0xFF475569.toInt() else 0xFFCBD5E1.toInt()
    val onPrimary: Int = Color.WHITE
    val error: Int = if (dark) 0xFFF87171.toInt() else 0xFFDC2626.toInt()
    val success: Int = if (dark) 0xFF34D399.toInt() else 0xFF059669.toInt()
    val scrim: Int = if (dark) 0x99000000.toInt() else 0x66000000

    /** [color] with the given alpha (0–255). */
    fun withAlpha(color: Int, alpha: Int): Int = (color and 0x00FFFFFF) or (alpha.coerceIn(0, 255) shl 24)

    fun rounded(color: Int, radiusPx: Float, strokePx: Int = 0, strokeColor: Int = 0): GradientDrawable =
        GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = radiusPx
            setColor(color)
            if (strokePx > 0) setStroke(strokePx, strokeColor)
        }

    fun topRounded(color: Int, radiusPx: Float): GradientDrawable = GradientDrawable().apply {
        shape = GradientDrawable.RECTANGLE
        cornerRadii = floatArrayOf(radiusPx, radiusPx, radiusPx, radiusPx, 0f, 0f, 0f, 0f)
        setColor(color)
    }

    fun oval(color: Int, strokePx: Int = 0, strokeColor: Int = 0): GradientDrawable = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(color)
        if (strokePx > 0) setStroke(strokePx, strokeColor)
    }

    fun gradientOval(strokePx: Int, strokeColor: Int): GradientDrawable =
        GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(primary, accent)).apply {
            shape = GradientDrawable.OVAL
            setStroke(strokePx, strokeColor)
        }

    fun gradientButton(radiusPx: Float): GradientDrawable =
        GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT, intArrayOf(primary, accent)).apply {
            cornerRadius = radiusPx
        }

    /** Adds a touch ripple on top of [content]. */
    fun ripple(content: Drawable, rippleOnPrimary: Boolean = false): Drawable =
        RippleDrawable(
            ColorStateList.valueOf(withAlpha(if (rippleOnPrimary) Color.WHITE else primary, 0x33)),
            content,
            null
        )
}

object BubbleTheme {
    private const val DEFAULT_PRIMARY = 0xFF8B5CF6.toInt()
    private const val DEFAULT_ACCENT = 0xFF3B82F6.toInt()

    fun load(ctx: Context): BubblePalette {
        val prefs = BubblePrefs.prefs(ctx)
        return BubblePalette(
            primary = parse(prefs.getString(BubblePrefs.KEY_THEME_PRIMARY, null), DEFAULT_PRIMARY),
            accent = parse(prefs.getString(BubblePrefs.KEY_THEME_ACCENT, null), DEFAULT_ACCENT),
            dark = prefs.getBoolean(BubblePrefs.KEY_THEME_DARK, true),
        )
    }

    /** Returns true when the stored theme changed. */
    fun save(ctx: Context, primary: String, accent: String, dark: Boolean): Boolean {
        val prefs = BubblePrefs.prefs(ctx)
        val changed = prefs.getString(BubblePrefs.KEY_THEME_PRIMARY, null) != primary ||
            prefs.getString(BubblePrefs.KEY_THEME_ACCENT, null) != accent ||
            !prefs.contains(BubblePrefs.KEY_THEME_DARK) ||
            prefs.getBoolean(BubblePrefs.KEY_THEME_DARK, true) != dark
        if (changed) {
            prefs.edit()
                .putString(BubblePrefs.KEY_THEME_PRIMARY, primary)
                .putString(BubblePrefs.KEY_THEME_ACCENT, accent)
                .putBoolean(BubblePrefs.KEY_THEME_DARK, dark)
                .commit() // synchronous: the service reads it right after
        }
        return changed
    }

    private fun parse(value: String?, fallback: Int): Int = try {
        if (value.isNullOrBlank()) fallback else Color.parseColor(value)
    } catch (_: IllegalArgumentException) {
        fallback
    }
}
