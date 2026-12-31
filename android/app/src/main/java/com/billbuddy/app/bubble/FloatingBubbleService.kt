package com.billbuddy.app.bubble

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.view.Gravity
import android.view.KeyEvent
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.animation.DecelerateInterpolator
import android.view.inputmethod.InputMethodManager
import android.view.WindowInsets
import android.widget.ScrollView
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import com.billbuddy.app.MainActivity
import com.billbuddy.app.R
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * FloatingBubbleService
 *
 * Lightweight foreground service that shows a draggable chat-head style bubble
 * (TYPE_APPLICATION_OVERLAY, 60dp window, so touches outside it reach the app underneath).
 *
 *  - Drag to move; on release it glides to the nearest screen edge and stays there next time.
 *  - Fades to 40% after 3s idle; full opacity on touch.
 *  - Drag onto the bottom zone to hide it temporarily (feature stays ON). It comes back from
 *    the notification's "Show" action or the next time Bill Buddy is opened.
 *  - Tap to open a compact quick-add form. Each expense is queued durably, then saved by the
 *    "BubbleSyncQueue" Headless JS task through the app's own repository (same code path as the
 *    in-app form). This works while the app is in the background or closed.
 *
 * No polling: the service is idle (event-driven) unless the user interacts with it.
 */
class FloatingBubbleService : Service() {

    companion object {
        private const val TAG = "FloatingBubble"
        const val NOTIF_CHANNEL_ID = "bubble_service_channel"
        const val NOTIF_ID = 8901

        const val ACTION_START = "com.billbuddy.app.bubble.START"
        const val ACTION_SHOW = "com.billbuddy.app.bubble.SHOW"
        const val ACTION_HIDE = "com.billbuddy.app.bubble.HIDE"
        const val ACTION_TURN_OFF = "com.billbuddy.app.bubble.TURN_OFF"
        /** The app theme changed: restyle the bubble. */
        const val ACTION_THEME = "com.billbuddy.app.bubble.THEME"

        private const val SNAP_MS = 180L
        private const val FADE_DELAY_MS = 3_000L
        private const val SAVE_RESULT_TIMEOUT_MS = 20_000L
        private const val RESTART_DELAY_MS = 1_000L
        private const val DISMISS_SIZE_DP = 60
        private const val DISMISS_BOTTOM_DP = 56
        private const val FORM_ANIM_MS = 220L
        private const val FORM_CLOSE_MS = 180L

        private val CATEGORY_EMOJI = mapOf(
            "groceries" to "🛒", "utilities" to "💡", "rent" to "🏠", "internet" to "🌐",
            "household" to "🧺", "food" to "🍔", "dining" to "🍽️", "travel" to "✈️",
            "transport" to "🚕", "entertainment" to "🎬", "shopping" to "🛍️", "health" to "💊",
            "bills" to "🧾", "fuel" to "⛽", "other" to "📦",
        )
        private const val RESTART_REQUEST_CODE = 9001
        private val AMOUNT_PATTERN = Regex("^\\d{1,9}(\\.\\d{1,2})?$")

        /** True while the service is alive (used to only restyle a bubble that is running). */
        @Volatile
        var isRunning = false
            private set

        /** Starts the service safely (background-start restrictions can throw on Android 12+). */
        fun start(ctx: Context, action: String) {
            val intent = Intent(ctx, FloatingBubbleService::class.java).setAction(action)
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) ctx.startForegroundService(intent)
                else ctx.startService(intent)
            } catch (e: Exception) {
                Log.w(TAG, "Could not start bubble service", e)
            }
        }
    }

    // ── WindowManager & views ─────────────────────────────────────────────
    private lateinit var windowManager: WindowManager
    private var bubbleView: View? = null
    private var quickAddView: View? = null
    private var dismissView: View? = null
    private var bubbleParams: WindowManager.LayoutParams? = null

    private var screenWidth = 0
    private var screenHeight = 0
    private var bubbleSize = 0

    /** Hidden by dragging to the remove zone; the service keeps running. */
    private var hiddenTemporarily = false
    private var inForeground = false

    // ── Drag state ────────────────────────────────────────────────────────
    private var initialX = 0
    private var initialY = 0
    private var initialTouchX = 0f
    private var initialTouchY = 0f
    private var isDragging = false
    private var touchSlop = 0
    private var edgeMargin = 0

    /** Touch events arrive faster than the screen refreshes; the window moves once per frame. */
    private var movePending = false
    private val moveRunnable = Runnable {
        movePending = false
        val params = bubbleParams ?: return@Runnable
        if (!isDragging) return@Runnable
        safeUpdate(bubbleView, params)
        setDismissHot(isOverDismissZone(params))
    }
    private var snapAnimator: ValueAnimator? = null

    private val handler = Handler(Looper.getMainLooper())
    private val fadeRunnable = Runnable {
        // One layer while fading, so the logo, shadow and badge are not redrawn on every frame.
        bubbleView?.animate()?.alpha(0.4f)?.setDuration(400)?.withLayer()?.start()
    }

    // ── Form state ────────────────────────────────────────────────────────
    private var selectedCategory = "Groceries"
    private var selectedPaidBy = ""
    private val selectedSplitWith = linkedSetOf<String>()
    private var isSaving = false

    @Suppress("DEPRECATION")
    private val overlayType: Int
        get() = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        else
            WindowManager.LayoutParams.TYPE_PHONE

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        isRunning = true
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        bubbleSize = dpToPx(60)
        touchSlop = dpToPx(6)
        edgeMargin = dpToPx(8)
        updateScreenSize()
        createNotificationChannel()
        // Must be called promptly after startForegroundService().
        inForeground = startInForeground()
        if (!inForeground) stopSelf()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // Respect the user's choice and the permission on every (re)start, including
        // START_STICKY restarts by the system.
        if (!inForeground || !BubblePrefs.isEnabled(this) || !BubblePrefs.canDrawOverlays(this)) {
            stopSelf()
            return START_NOT_STICKY
        }

        when (intent?.action) {
            ACTION_HIDE -> hideBubbleTemporarily()
            ACTION_THEME -> applyBubbleTheme()
            ACTION_TURN_OFF -> {
                BubblePrefs.setEnabled(this, false)
                FloatingBubbleModule.instance?.notifyBubbleDisabled()
                stopSelf()
                return START_NOT_STICKY
            }
            // ACTION_START (app opened / toggle on / boot), ACTION_SHOW (notification) or a
            // sticky restart (null intent): make sure the bubble is visible.
            else -> showBubble()
        }
        return START_STICKY
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        updateScreenSize()
        bubbleParams?.let { if (bubbleView?.isAttachedToWindow == true) restorePosition(it) }
        // The open form keeps its width from when it was opened: fit it to the turned screen.
        (quickAddView as? ViewGroup)?.getChildAt(0)?.let { sheet ->
            sheet.layoutParams = sheet.layoutParams.apply { width = min(screenWidth, dpToPx(560)) }
        }
    }

    /**
     * The user swiped Bill Buddy away from Recents. Stock Android keeps this foreground service
     * alive, but many OEM builds (vivo, Xiaomi, Oppo, Realme, ...) kill the whole process right
     * after this call and restart sticky services late or never. Schedule our own restart so the
     * bubble comes back within a second. Starting a foreground service from the background is
     * allowed here because the app holds the SYSTEM_ALERT_WINDOW permission.
     */
    override fun onTaskRemoved(rootIntent: Intent?) {
        if (BubblePrefs.isEnabled(this) && BubblePrefs.canDrawOverlays(this) && !hiddenTemporarily) {
            scheduleRestart()
        }
        super.onTaskRemoved(rootIntent)
    }

    private fun scheduleRestart() {
        try {
            val intent = Intent(applicationContext, FloatingBubbleService::class.java).setAction(ACTION_START)
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            val pending = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
                PendingIntent.getForegroundService(applicationContext, RESTART_REQUEST_CODE, intent, flags)
            else
                PendingIntent.getService(applicationContext, RESTART_REQUEST_CODE, intent, flags)
            val alarms = getSystemService(Context.ALARM_SERVICE) as AlarmManager
            // Inexact alarm: needs no SCHEDULE_EXACT_ALARM permission; fires within a few seconds.
            alarms.setAndAllowWhileIdle(
                AlarmManager.ELAPSED_REALTIME_WAKEUP,
                SystemClock.elapsedRealtime() + RESTART_DELAY_MS,
                pending
            )
        } catch (e: Exception) {
            Log.w(TAG, "Could not schedule bubble restart", e)
        }
    }

    override fun onDestroy() {
        isRunning = false
        snapAnimator?.cancel()
        handler.removeCallbacksAndMessages(null)
        removeAllViews()
        super.onDestroy()
    }

    // ─────────────────────────────────────────────────────────────────────
    // Bubble
    // ─────────────────────────────────────────────────────────────────────

    private fun showBubble() {
        val wasHidden = hiddenTemporarily
        hiddenTemporarily = false
        if (bubbleView == null) addBubble()
        // Called every time the app is opened; the text only changes after "Hide".
        if (wasHidden) updateNotification()
    }

    @SuppressLint("InflateParams", "ClickableViewAccessibility")
    private fun addBubble() {
        val view = LayoutInflater.from(this).inflate(R.layout.bubble_layout, null)
        val params = WindowManager.LayoutParams(
            bubbleSize,
            bubbleSize,
            overlayType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
        }
        placeAtSavedPosition(params)
        params.windowAnimations = 0
        coverCutout(params)
        try {
            windowManager.addView(view, params)
        } catch (e: Exception) {
            // Permission revoked between the check and now.
            Log.w(TAG, "Could not add bubble view", e)
            stopSelf()
            return
        }
        bubbleView = view
        bubbleParams = params
        applyBubbleTheme()
        view.contentDescription = "Bill Buddy quick add. Tap to add an expense."
        view.setOnTouchListener { v, event -> handleBubbleTouch(v, event) }
        scheduleFade()
    }

    /** The app logo in a white ring, with a + badge in the user's Bill Buddy theme colour. */
    private fun applyBubbleTheme() {
        val view = bubbleView ?: return
        val p = BubbleTheme.load(this)
        view.findViewById<ImageView>(R.id.bubbleCircle)?.background = p.oval(Color.WHITE)
        view.findViewById<TextView>(R.id.bubbleBadge)?.apply {
            background = p.oval(Color.WHITE, dpToPx(1), p.withAlpha(p.primary, 0x55))
            setTextColor(p.primary)
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun handleBubbleTouch(v: View, event: MotionEvent): Boolean {
        val params = bubbleParams ?: return false

        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                snapAnimator?.cancel()
                isDragging = false
                initialX = params.x
                initialY = params.y
                initialTouchX = event.rawX
                initialTouchY = event.rawY
                handler.removeCallbacks(fadeRunnable)
                v.animate().alpha(1f).setDuration(150).withLayer().start()
                return true
            }

            MotionEvent.ACTION_MOVE -> {
                val dx = (event.rawX - initialTouchX).toInt()
                val dy = (event.rawY - initialTouchY).toInt()
                if (!isDragging && (abs(dx) > touchSlop || abs(dy) > touchSlop)) {
                    isDragging = true
                    showDismissZone()
                }
                if (isDragging) {
                    params.x = (initialX + dx).coerceIn(0, max(0, screenWidth - bubbleSize))
                    params.y = clampY(initialY + dy)
                    if (!movePending) {
                        movePending = true
                        v.postOnAnimation(moveRunnable)
                    }
                }
                return true
            }

            MotionEvent.ACTION_UP -> {
                stopMoving(v)
                hideDismissZone()
                if (isDragging) {
                    if (isOverDismissZone(params)) {
                        hideBubbleTemporarily()
                        return true
                    }
                    snapToEdge(params)
                } else {
                    v.performClick()
                    if (quickAddView == null) openQuickAddForm() else closeQuickAddForm()
                }
                scheduleFade()
                return true
            }

            MotionEvent.ACTION_CANCEL -> {
                stopMoving(v)
                hideDismissZone()
                if (isDragging) snapToEdge(params)
                scheduleFade()
                return true
            }
        }
        return false
    }

    /** Bubble centre within reach of the round ✕ target at the bottom centre. */
    private fun isOverDismissZone(params: WindowManager.LayoutParams): Boolean {
        val targetX = screenWidth / 2f
        val targetY = screenHeight - dpToPx(DISMISS_BOTTOM_DP + DISMISS_SIZE_DP / 2).toFloat()
        val dx = params.x + bubbleSize / 2f - targetX
        val dy = params.y + bubbleSize / 2f - targetY
        return dx * dx + dy * dy < dpToPx(90).toFloat().let { it * it }
    }

    private fun stopMoving(v: View) {
        v.removeCallbacks(moveRunnable)
        movePending = false
    }

    private fun clampY(y: Int): Int = y.coerceIn(edgeMargin, max(edgeMargin, screenHeight - bubbleSize - edgeMargin))

    private fun edgeX(left: Boolean): Int = if (left) edgeMargin else max(0, screenWidth - bubbleSize - edgeMargin)

    /** Glides to the nearest edge and remembers the place. */
    private fun snapToEdge(params: WindowManager.LayoutParams) {
        val left = params.x + bubbleSize / 2 < screenWidth / 2
        params.y = clampY(params.y)
        BubblePrefs.prefs(this).edit()
            .putBoolean(BubblePrefs.KEY_ON_LEFT, left)
            .putFloat(BubblePrefs.KEY_HEIGHT, params.y / max(1, screenHeight).toFloat())
            .apply()
        snapAnimator?.cancel()
        snapAnimator = ValueAnimator.ofInt(params.x, edgeX(left)).apply {
            duration = SNAP_MS
            interpolator = DecelerateInterpolator()
            addUpdateListener {
                params.x = it.animatedValue as Int
                safeUpdate(bubbleView, params)
            }
            start()
        }
    }

    private fun placeAtSavedPosition(params: WindowManager.LayoutParams) {
        val prefs = BubblePrefs.prefs(this)
        params.x = edgeX(prefs.getBoolean(BubblePrefs.KEY_ON_LEFT, false))
        params.y = clampY((prefs.getFloat(BubblePrefs.KEY_HEIGHT, 1 / 3f) * screenHeight).toInt())
    }

    /** After a rotation the same side and relative height are used on the new screen size. */
    private fun restorePosition(params: WindowManager.LayoutParams) {
        snapAnimator?.cancel()
        placeAtSavedPosition(params)
        safeUpdate(bubbleView, params)
    }

    private fun scheduleFade() {
        handler.removeCallbacks(fadeRunnable)
        handler.postDelayed(fadeRunnable, FADE_DELAY_MS)
    }

    private fun hideBubbleTemporarily() {
        if (hiddenTemporarily && bubbleView == null) return
        hiddenTemporarily = true
        snapAnimator?.cancel()
        handler.removeCallbacks(fadeRunnable)
        closeQuickAddForm(showBubbleAfter = false)
        hideDismissZone()
        val view = bubbleView
        bubbleView = null
        if (view != null) {
            view.setOnTouchListener(null)
            view.animate().alpha(0f).setDuration(200).withEndAction { safeRemoveView(view) }.start()
        }
        updateNotification()
        Toast.makeText(this, "Bubble hidden. Open Bill Buddy or use the notification to show it again.", Toast.LENGTH_SHORT).show()
    }

    // ─────────────────────────────────────────────────────────────────────
    // Dismiss zone (shown only while dragging; not touchable)
    // ─────────────────────────────────────────────────────────────────────

    private var dismissTarget: TextView? = null
    private var dismissHot = false

    /** Soft gradient at the bottom with a round ✕ target; the bubble is hidden when dropped on it. */
    private fun showDismissZone() {
        if (dismissView != null) return
        val p = BubbleTheme.load(this)
        val container = FrameLayout(this).apply {
            background = GradientDrawable(
                GradientDrawable.Orientation.BOTTOM_TOP,
                intArrayOf(0x99000000.toInt(), 0x00000000)
            )
            alpha = 0f
        }
        val target = TextView(this).apply {
            text = "✕"
            textSize = 20f
            gravity = Gravity.CENTER
            includeFontPadding = false
            setTextColor(Color.WHITE)
            background = p.oval(0x66000000, dpToPx(2), p.withAlpha(Color.WHITE, 0xB3))
        }
        val label = TextView(this).apply {
            text = "Drag here to hide"
            textSize = 12f
            setTextColor(p.withAlpha(Color.WHITE, 0xE6))
            gravity = Gravity.CENTER
        }
        container.addView(target, FrameLayout.LayoutParams(dpToPx(DISMISS_SIZE_DP), dpToPx(DISMISS_SIZE_DP),
            Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply { bottomMargin = dpToPx(DISMISS_BOTTOM_DP) })
        container.addView(label, FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT,
            FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL)
            .apply { bottomMargin = dpToPx(DISMISS_BOTTOM_DP - 22) })
        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            dpToPx(200),
            overlayType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT
        ).apply { gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL }
        if (safeAdd(container, params)) {
            dismissView = container
            dismissTarget = target
            dismissHot = false
            container.animate().alpha(1f).setDuration(160).start()
        }
    }

    private fun setDismissHot(hot: Boolean) {
        if (hot == dismissHot) return
        dismissHot = hot
        val target = dismissTarget ?: return
        val p = BubbleTheme.load(this)
        target.background = if (hot) p.oval(0xFFEF4444.toInt(), dpToPx(2), Color.WHITE)
                            else p.oval(0x66000000, dpToPx(2), p.withAlpha(Color.WHITE, 0xB3))
        target.animate().scaleX(if (hot) 1.2f else 1f).scaleY(if (hot) 1.2f else 1f).setDuration(120).start()
        if (hot) target.performHapticFeedback(android.view.HapticFeedbackConstants.VIRTUAL_KEY)
    }

    private fun hideDismissZone() {
        safeRemoveView(dismissView)
        dismissView = null
        dismissTarget = null
        dismissHot = false
    }

    // ─────────────────────────────────────────────────────────────────────
    // Quick-add form
    // ─────────────────────────────────────────────────────────────────────

    /** Root that closes the form on Back (overlay windows do not get onBackPressed). */
    private inner class FormRoot(context: Context) : FrameLayout(context) {
        override fun dispatchKeyEvent(event: KeyEvent): Boolean {
            if (event.keyCode == KeyEvent.KEYCODE_BACK) {
                if (event.action == KeyEvent.ACTION_UP) closeQuickAddForm()
                return true
            }
            return super.dispatchKeyEvent(event)
        }
    }

    @SuppressLint("InflateParams", "ClickableViewAccessibility")
    private fun openQuickAddForm() {
        hideDismissZone()
        handler.removeCallbacks(fadeRunnable)
        bubbleView?.visibility = View.GONE

        val p = BubbleTheme.load(this)

        // One full-screen window holds the dim scrim and the bottom sheet, so they appear and
        // disappear together, and a tap outside the sheet is caught here (it used to fall through
        // to the app underneath).
        val root = FormRoot(this).apply {
            setBackgroundColor(p.scrim)
            isClickable = true
            setOnClickListener { if (!isSaving) closeQuickAddForm() }
        }
        val view = LayoutInflater.from(this).inflate(R.layout.quick_add_expense_layout, root, false)
        view.isClickable = true // taps on the sheet itself must not close it
        applyFormTheme(view, p)
        root.addView(view, FrameLayout.LayoutParams(
            min(screenWidth, dpToPx(560)),
            FrameLayout.LayoutParams.WRAP_CONTENT,
            Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
        ).apply { topMargin = dpToPx(56) })

        // Keep the sheet above the navigation bar and the keyboard.
        val basePaddingBottom = view.paddingBottom
        root.setOnApplyWindowInsetsListener { _, insets ->
            val bottom = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                val ime = insets.getInsets(WindowInsets.Type.ime()).bottom
                val nav = insets.getInsets(WindowInsets.Type.navigationBars()).bottom
                max(ime, nav)
            } else {
                @Suppress("DEPRECATION") insets.systemWindowInsetBottom
            }
            view.setPadding(view.paddingLeft, view.paddingTop, view.paddingRight, basePaddingBottom + bottom)
            insets
        }

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            overlayType,
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            // API 30+: we read the IME inset ourselves (no resize/pan jumps). Older: let it resize.
            softInputMode = (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R)
                WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING
            else
                WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE) or
                // On a phone held sideways the keyboard would leave no room to see the form.
                (if (screenHeight < dpToPx(480)) WindowManager.LayoutParams.SOFT_INPUT_STATE_HIDDEN
                else WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE)
        }
        if (!safeAdd(root, params)) {
            bubbleView?.visibility = View.VISIBLE
            return
        }
        quickAddView = root
        isSaving = false

        // Scrim fades in while the sheet slides up from the bottom.
        root.alpha = 0f
        root.animate().alpha(1f).setDuration(FORM_ANIM_MS).start()
        view.translationY = screenHeight.toFloat()
        view.post {
            view.translationY = view.height.toFloat()
            view.animate().translationY(0f).setDuration(FORM_ANIM_MS)
                .setInterpolator(DecelerateInterpolator(1.6f)).start()
        }

        // People = the active session's friends (same list as the in-app form).
        val people = BubblePrefs.readList(this, BubblePrefs.KEY_FRIENDS)
        val me = BubblePrefs.prefs(this).getString(BubblePrefs.KEY_USER_DISPLAY, "")?.trim().orEmpty()
        // With a common pool on, the pool pays by default (same as the in-app form).
        val poolOn = people.isNotEmpty() && BubblePrefs.prefs(this).getBoolean(BubblePrefs.KEY_POOL_ENABLED, false)
        val payers = if (poolOn) listOf(BubblePrefs.POOL_NAME) + people else people
        selectedPaidBy = if (poolOn) BubblePrefs.POOL_NAME
            else people.firstOrNull { it.equals(me, ignoreCase = true) } ?: people.firstOrNull().orEmpty()
        selectedSplitWith.clear()
        selectedSplitWith.addAll(people)

        val categories = BubblePrefs.readList(this, BubblePrefs.KEY_CATEGORIES).ifEmpty { BubblePrefs.DEFAULT_CATEGORIES }
        selectedCategory = categories.firstOrNull { it == "Groceries" } ?: categories.first()

        populateSingleChoice(view.findViewById(R.id.paidByChipsContainer), payers, { it },
            { selectedPaidBy }, { selectedPaidBy = it })
        populateSplitWithChips(view.findViewById(R.id.splitWithChipsContainer), people)
        // "Just me" mode: one person, so there is nothing to choose.
        if (BubblePrefs.prefs(this).getString(BubblePrefs.KEY_SESSION_ID, null) == BubblePrefs.SOLO_ID) {
            listOf(R.id.lblPaidBy, R.id.lblSplitWith).forEach { view.findViewById<View>(it)?.visibility = View.GONE }
            listOf(R.id.paidByChipsContainer, R.id.splitWithChipsContainer).forEach {
                (view.findViewById<View>(it)?.parent as? View)?.visibility = View.GONE
            }
        }
        populateSingleChoice(view.findViewById(R.id.categoryChipsContainer), categories, ::categoryLabel,
            { selectedCategory }, { selectedCategory = it })

        view.findViewById<TextView>(R.id.btnCloseQuickAdd)?.setOnClickListener { closeQuickAddForm() }
        val saveButton = view.findViewById<TextView>(R.id.btnSaveExpense)
        val contextKeys = listOf(BubblePrefs.KEY_USER_ID, BubblePrefs.KEY_OWNER_ID, BubblePrefs.KEY_SESSION_ID)
        val wallet = contextKeys.map { BubblePrefs.prefs(this).getString(it, null) }
        saveButton?.setOnClickListener {
            if (wallet != contextKeys.map { BubblePrefs.prefs(this).getString(it, null) }) {
                showStatus(view, "Account or group changed. Reopen the bubble.", isError = true)
            } else {
                saveExpense(view, saveButton, wallet)
            }
        }

        val userId = BubblePrefs.prefs(this).getString(BubblePrefs.KEY_USER_ID, null)
        when {
            userId.isNullOrEmpty() -> {
                showStatus(view, "Open Bill Buddy and sign in first.", isError = true)
                setSaveEnabled(saveButton, false)
            }
            people.isEmpty() -> {
                showStatus(view, "Add friends to this group in Bill Buddy first.", isError = true)
                setSaveEnabled(saveButton, false)
            }
        }
        view.findViewById<EditText>(R.id.etAmount)?.requestFocus()
    }

    private fun chip(label: String, onClick: () -> Unit): TextView = TextView(this).apply {
        text = label
        textSize = 14f
        includeFontPadding = false
        gravity = Gravity.CENTER
        minHeight = dpToPx(38)
        setPadding(dpToPx(16), dpToPx(9), dpToPx(16), dpToPx(9))
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { setMargins(0, 0, dpToPx(8), 0) }
        setOnClickListener { onClick() }
    }

    /** Restyles a chip only when its state changed. The tag holds the state it was last drawn in. */
    private fun setChipSelected(chip: TextView, selected: Boolean) {
        if (chip.tag == selected) return
        chip.tag = selected
        val p = BubbleTheme.load(this)
        val radius = dpToPx(20).toFloat()
        chip.typeface = if (selected) android.graphics.Typeface.DEFAULT_BOLD else android.graphics.Typeface.DEFAULT
        chip.setTextColor(if (selected) p.onPrimary else p.text)
        chip.background = p.ripple(
            if (selected) p.rounded(p.primary, radius)
            else p.rounded(p.field, radius, dpToPx(1), p.border),
            rippleOnPrimary = selected
        )
        chip.isSelected = selected
        chip.contentDescription = if (selected) "${chip.text}, selected" else chip.text
    }

    /** Applies the theme colours and shapes to the inflated quick-add sheet. */
    private fun applyFormTheme(view: View, p: BubblePalette) {
        view.background = p.topRounded(p.sheet, dpToPx(28).toFloat())
        view.elevation = dpToPx(16).toFloat()
        view.findViewById<View>(R.id.sheetHandle)?.background = p.rounded(p.handle, dpToPx(2).toFloat())
        view.findViewById<TextView>(R.id.tvTitle)?.setTextColor(p.text)
        view.findViewById<TextView>(R.id.tvSubtitle)?.setTextColor(p.textSecondary)
        view.findViewById<TextView>(R.id.btnCloseQuickAdd)?.apply {
            setTextColor(p.textSecondary)
            background = p.ripple(p.oval(p.field))
        }
        view.findViewById<View>(R.id.amountRow)?.background =
            p.rounded(p.withAlpha(p.primary, if (p.dark) 0x26 else 0x14), dpToPx(18).toFloat(), dpToPx(1), p.withAlpha(p.primary, 0x40))
        view.findViewById<TextView>(R.id.tvCurrency)?.setTextColor(p.primary)
        view.findViewById<EditText>(R.id.etAmount)?.apply {
            setTextColor(p.text)
            setHintTextColor(p.hint)
        }
        view.findViewById<EditText>(R.id.etDescription)?.apply {
            background = p.rounded(p.field, dpToPx(14).toFloat(), dpToPx(1), p.border)
            setTextColor(p.text)
            setHintTextColor(p.hint)
        }
        listOf(R.id.lblPaidBy, R.id.lblSplitWith, R.id.lblCategory).forEach {
            view.findViewById<TextView>(it)?.setTextColor(p.textSecondary)
        }
        view.findViewById<TextView>(R.id.btnSaveExpense)?.background =
            p.ripple(p.gradientButton(dpToPx(16).toFloat()), rippleOnPrimary = true)
    }

    private fun categoryLabel(category: String): String =
        CATEGORY_EMOJI[category.trim().lowercase()]?.let { "$it  $category" } ?: category

    /** Adds the chips once; taps only restyle the ones that change. */
    private fun populateSingleChoice(
        container: LinearLayout?, items: List<String>, label: (String) -> String,
        selected: () -> String, select: (String) -> Unit
    ) {
        container ?: return
        container.removeAllViews()
        val chips = LinkedHashMap<String, TextView>()
        fun refresh() = chips.forEach { (item, view) -> setChipSelected(view, item == selected()) }
        items.forEach { item ->
            chips[item] = chip(label(item)) { select(item); refresh() }.also { container.addView(it) }
        }
        refresh()
    }

    private fun populateSplitWithChips(container: LinearLayout?, people: List<String>) {
        container ?: return
        container.removeAllViews()
        val chips = LinkedHashMap<String, TextView>()
        lateinit var everyone: TextView
        fun allSelected() = people.isNotEmpty() && selectedSplitWith.containsAll(people)
        fun refresh() {
            setChipSelected(everyone, allSelected())
            chips.forEach { (person, view) -> setChipSelected(view, person in selectedSplitWith) }
        }
        everyone = chip("Everyone") {
            val all = allSelected()
            selectedSplitWith.clear()
            if (!all) selectedSplitWith.addAll(people)
            refresh()
        }
        container.addView(everyone)
        people.forEach { person ->
            chips[person] = chip(person) {
                if (!selectedSplitWith.remove(person)) selectedSplitWith.add(person)
                refresh()
            }.also { container.addView(it) }
        }
        refresh()
    }

    private fun closeQuickAddForm(showBubbleAfter: Boolean = true) {
        val root = quickAddView ?: return
        quickAddView = null
        isSaving = false
        root.setOnClickListener(null)
        root.isClickable = false

        // Hide the keyboard first: removing a window with the IME up makes the pan reset and the
        // card jump while it fades, which looked like a flicker.
        try {
            val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
            root.findFocus()?.clearFocus()
            imm.hideSoftInputFromWindow(root.windowToken, 0)
        } catch (_: Exception) {}

        val sheet = (root as? ViewGroup)?.getChildAt(0)
        sheet?.animate()?.translationY(sheet.height.toFloat())?.setDuration(FORM_CLOSE_MS)
            ?.setInterpolator(android.view.animation.AccelerateInterpolator())?.start()
        root.animate().alpha(0f).setDuration(FORM_CLOSE_MS).withEndAction {
            safeRemoveView(root)
            if (showBubbleAfter && !hiddenTemporarily && quickAddView == null) {
                bubbleView?.let {
                    it.alpha = 0f
                    it.visibility = View.VISIBLE
                    it.animate().alpha(1f).setDuration(160).start()
                }
                scheduleFade()
            }
        }.start()
    }

    // ─────────────────────────────────────────────────────────────────────
    // Saving
    // ─────────────────────────────────────────────────────────────────────

    private fun saveExpense(formView: View, saveButton: TextView?, wallet: List<String?>) {
        if (isSaving) return
        val description = formView.findViewById<EditText>(R.id.etDescription)?.text?.toString()?.trim().orEmpty()
        val amountStr = formView.findViewById<EditText>(R.id.etAmount)?.text?.toString()?.trim()?.replace(',', '.').orEmpty()
        val amount = amountStr.toDoubleOrNull() ?: 0.0

        when {
            description.length > 500 -> return showStatus(formView, "Use up to 500 characters", isError = true)
            description.isEmpty() -> return showStatus(formView, "Please enter a description", isError = true)
            !AMOUNT_PATTERN.matches(amountStr) || amount <= 0.0 ->
                return showStatus(formView, "Enter an amount like 250 or 99.50", isError = true)
            selectedPaidBy.isEmpty() -> return showStatus(formView, "Please select who paid", isError = true)
            selectedSplitWith.isEmpty() -> return showStatus(formView, "Choose at least one person to split with", isError = true)
        }

        val (userId, ownerId, sessionId) = wallet
        if (userId.isNullOrEmpty() || sessionId.isNullOrEmpty()) {
            return showStatus(formView, "Open Bill Buddy and sign in first.", isError = true)
        }

        val now = Date()
        val date = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(now)
        val time = SimpleDateFormat("HH:mm:ss", Locale.US).format(now)
        val queueId = UUID.randomUUID().toString()

        // 1) Queue durably first, so nothing is lost even if the app/JS never answers.
        //    queueId also becomes the Firestore document id, so retries never duplicate.
        val queued = JSONObject().apply {
            put("queueId", queueId)
            put("description", description)
            put("amount", amount)
            put("paidBy", selectedPaidBy)
            put("splitWith", JSONArray(selectedSplitWith.toList()))
            put("category", selectedCategory)
            put("date", date)
            put("time", time)
            put("createdAt", now.time)
            put("sessionId", sessionId)
            put("userId", userId)
            put("ownerId", ownerId)
        }
        if (!BubblePrefs.enqueue(this, queued)) {
            return showStatus(formView, "Too many unsynced expenses. Open Bill Buddy to sync them.", isError = true)
        }

        isSaving = true
        setSaveEnabled(saveButton, false)
        showStatus(formView, "Saving…", isError = false)

        // 2) Save it now via the Headless JS task (works in background / when the app is closed).
        val timeout = Runnable {
            BubbleSaveResults.unregister(queueId)
            if (quickAddView == null || formView.parent !== quickAddView) return@Runnable
            // Still queued safely; it syncs as soon as the task finishes or the app opens.
            showStatus(formView, "✓ Saved. It will sync shortly.", isError = false)
            handler.postDelayed({ closeQuickAddForm() }, 1400)
        }
        BubbleSaveResults.register(queueId) { success, message ->
            handler.removeCallbacks(timeout)
            // Ignore late results for a form that was closed (or replaced) meanwhile.
            if (quickAddView == null || formView.parent !== quickAddView) return@register
            if (success) {
                showStatus(formView, message ?: "✓ Expense added!", isError = false)
                handler.postDelayed({ closeQuickAddForm() }, if (message != null) 1600L else 900L)
            } else {
                isSaving = false
                setSaveEnabled(saveButton, true)
                showStatus(formView, message ?: "Could not save. Please try again.", isError = true)
            }
        }
        handler.postDelayed(timeout, SAVE_RESULT_TIMEOUT_MS)
        QuickAddTaskService.start(this)
    }

    private fun setSaveEnabled(button: TextView?, enabled: Boolean) {
        button ?: return
        button.isEnabled = enabled
        button.alpha = if (enabled) 1f else 0.5f
    }

    private fun showStatus(formView: View, message: String, isError: Boolean) {
        val tv = formView.findViewById<TextView>(R.id.tvStatus) ?: return
        val p = BubbleTheme.load(this)
        val color = if (isError) p.error else p.success
        tv.text = message
        tv.setTextColor(color)
        tv.background = p.rounded(p.withAlpha(color, 0x1F), dpToPx(12).toFloat())
        tv.visibility = View.VISIBLE
        // Make sure the message is visible even if the content is scrolled.
        (formView.findViewById<View>(R.id.sheetScroll) as? ScrollView)?.post {
            (formView.findViewById<View>(R.id.sheetScroll) as? ScrollView)?.smoothScrollTo(0, tv.bottom)
        }
    }

    // ─────────────────────────────────────────────────────────────────────
    // Foreground notification
    // ─────────────────────────────────────────────────────────────────────

    private fun startInForeground(): Boolean = try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIF_ID, buildNotification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIF_ID, buildNotification())
        }
        true
    } catch (e: Exception) {
        Log.w(TAG, "startForeground failed", e)
        false
    }

    private fun updateNotification() {
        try {
            (getSystemService(NOTIFICATION_SERVICE) as NotificationManager).notify(NOTIF_ID, buildNotification())
        } catch (_: Exception) {}
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                NOTIF_CHANNEL_ID,
                "Quick-add bubble",
                NotificationManager.IMPORTANCE_MIN
            ).apply {
                description = "Shown while the floating quick-add bubble is on"
                setShowBadge(false)
            }
            (getSystemService(NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(channel)
        }
    }

    private fun servicePendingIntent(action: String, requestCode: Int): PendingIntent {
        val intent = Intent(this, FloatingBubbleService::class.java).setAction(action)
        return PendingIntent.getService(
            this, requestCode, intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
    }

    @Suppress("DEPRECATION")
    private fun buildNotification(): Notification {
        val openApp = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
            Notification.Builder(this, NOTIF_CHANNEL_ID)
        else
            Notification.Builder(this).setPriority(Notification.PRIORITY_MIN)

        builder
            .setSmallIcon(android.R.drawable.ic_input_add)
            .setContentTitle(if (hiddenTemporarily) "Quick-add bubble hidden" else "Quick-add bubble is active")
            .setContentText(if (hiddenTemporarily) "Tap Show to bring it back" else "Tap the bubble to add an expense")
            .setContentIntent(openApp)
            .setOngoing(true)
            .setShowWhen(false)

        if (hiddenTemporarily) {
            builder.addAction(Notification.Action.Builder(null, "Show", servicePendingIntent(ACTION_SHOW, 1)).build())
        } else {
            builder.addAction(Notification.Action.Builder(null, "Hide", servicePendingIntent(ACTION_HIDE, 2)).build())
        }
        builder.addAction(Notification.Action.Builder(null, "Turn off", servicePendingIntent(ACTION_TURN_OFF, 3)).build())
        return builder.build()
    }

    // ─────────────────────────────────────────────────────────────────────
    // Helpers
    // ─────────────────────────────────────────────────────────────────────

    @Suppress("DEPRECATION")
    private fun updateScreenSize() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val bounds = windowManager.currentWindowMetrics.bounds
            screenWidth = bounds.width()
            screenHeight = bounds.height()
        } else {
            val metrics = android.util.DisplayMetrics()
            windowManager.defaultDisplay.getRealMetrics(metrics)
            screenWidth = metrics.widthPixels
            screenHeight = metrics.heightPixels
        }
    }

    private fun removeAllViews() {
        listOf(bubbleView, quickAddView, dismissView).forEach { safeRemoveView(it) }
        bubbleView = null
        quickAddView = null
        dismissView = null
    }

    private fun dpToPx(dp: Int): Int = (dp * resources.displayMetrics.density).toInt()

    /**
     * Positions are measured on the whole screen. Without this, Android starts the window after the
     * camera cut-out when the phone is held sideways, which pushed the bubble half off the screen.
     */
    private fun coverCutout(params: WindowManager.LayoutParams) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            params.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            params.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }
    }

    private fun safeAdd(view: View, params: WindowManager.LayoutParams): Boolean = try {
        coverCutout(params)
        params.windowAnimations = 0 // we animate the views ourselves; see safeRemoveView
        windowManager.addView(view, params)
        true
    } catch (e: Exception) {
        Log.w(TAG, "addView failed", e)
        false
    }

    private fun safeUpdate(view: View?, params: WindowManager.LayoutParams) {
        try {
            if (view?.isAttachedToWindow == true) windowManager.updateViewLayout(view, params)
        } catch (_: Exception) {}
    }

    /**
     * Removes an overlay window with no system exit animation. With the default animation the
     * window's last fully-opaque frame was shown again for a couple of frames after our own fade
     * had finished, which looked like the form flickering back before closing.
     *
     * Checks `parent` rather than `isAttachedToWindow`: the latter only turns true on the first
     * frame after addView, so a window removed right after being added (a quick drag that adds
     * and removes the dismiss zone within one frame) was skipped and stayed on screen for good.
     */
    private fun safeRemoveView(view: View?) {
        try {
            if (view != null && view.parent != null) {
                view.visibility = View.INVISIBLE
                windowManager.removeView(view)
            }
        } catch (_: Exception) {}
    }
}
