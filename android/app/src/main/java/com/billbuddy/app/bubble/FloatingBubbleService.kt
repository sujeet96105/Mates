package com.billbuddy.app.bubble

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log
import android.view.Gravity
import android.view.KeyEvent
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.EditText
import android.widget.FrameLayout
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
 * (TYPE_APPLICATION_OVERLAY, 56dp window, so touches outside it reach the app underneath).
 *
 *  - Drag to move; on release it snaps to the nearest screen edge.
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

        private const val FADE_DELAY_MS = 3_000L
        private const val SAVE_RESULT_TIMEOUT_MS = 20_000L
        private val AMOUNT_PATTERN = Regex("^\\d{1,9}(\\.\\d{1,2})?$")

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
    private var backdropView: View? = null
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

    private val handler = Handler(Looper.getMainLooper())
    private val fadeRunnable = Runnable {
        bubbleView?.animate()?.alpha(0.4f)?.setDuration(400)?.start()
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
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        bubbleSize = dpToPx(56)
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
        bubbleParams?.let { if (bubbleView?.isAttachedToWindow == true) snapToEdge(it) }
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        removeAllViews()
        super.onDestroy()
    }

    // ─────────────────────────────────────────────────────────────────────
    // Bubble
    // ─────────────────────────────────────────────────────────────────────

    private fun showBubble() {
        hiddenTemporarily = false
        if (bubbleView == null) addBubble()
        updateNotification()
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
            x = screenWidth - bubbleSize - dpToPx(8)
            y = screenHeight / 3
        }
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
        view.contentDescription = "Bill Buddy quick add. Tap to add an expense."
        view.setOnTouchListener { v, event -> handleBubbleTouch(v, event) }
        scheduleFade()
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun handleBubbleTouch(v: View, event: MotionEvent): Boolean {
        val params = bubbleParams ?: return false

        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                isDragging = false
                initialX = params.x
                initialY = params.y
                initialTouchX = event.rawX
                initialTouchY = event.rawY
                handler.removeCallbacks(fadeRunnable)
                v.animate().alpha(1f).setDuration(150).start()
                return true
            }

            MotionEvent.ACTION_MOVE -> {
                val dx = (event.rawX - initialTouchX).toInt()
                val dy = (event.rawY - initialTouchY).toInt()
                if (!isDragging && (abs(dx) > dpToPx(6) || abs(dy) > dpToPx(6))) {
                    isDragging = true
                    showDismissZone()
                }
                if (isDragging) {
                    params.x = (initialX + dx).coerceIn(0, max(0, screenWidth - bubbleSize))
                    params.y = (initialY + dy).coerceIn(dpToPx(8), max(dpToPx(8), screenHeight - bubbleSize - dpToPx(8)))
                    safeUpdate(bubbleView, params)
                    dismissView?.alpha = if (isOverDismissZone(params)) 1f else 0.75f
                }
                return true
            }

            MotionEvent.ACTION_UP -> {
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
                hideDismissZone()
                if (isDragging) snapToEdge(params)
                scheduleFade()
                return true
            }
        }
        return false
    }

    private fun isOverDismissZone(params: WindowManager.LayoutParams): Boolean =
        params.y + bubbleSize > screenHeight - dpToPx(96)

    private fun snapToEdge(params: WindowManager.LayoutParams) {
        val targetX = if (params.x + bubbleSize / 2 < screenWidth / 2) dpToPx(8)
                      else screenWidth - bubbleSize - dpToPx(8)
        params.x = max(0, targetX)
        params.y = params.y.coerceIn(dpToPx(8), max(dpToPx(8), screenHeight - bubbleSize - dpToPx(8)))
        safeUpdate(bubbleView, params)
    }

    private fun scheduleFade() {
        handler.removeCallbacks(fadeRunnable)
        handler.postDelayed(fadeRunnable, FADE_DELAY_MS)
    }

    private fun hideBubbleTemporarily() {
        if (hiddenTemporarily && bubbleView == null) return
        hiddenTemporarily = true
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

    private fun showDismissZone() {
        if (dismissView != null) return
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(0xCCEF4444.toInt())
            setPadding(dpToPx(16), dpToPx(12), dpToPx(16), dpToPx(16))
            alpha = 0f
            addView(TextView(context).apply {
                text = "✕  Drop here to hide"
                setTextColor(0xFFFFFFFF.toInt())
                textSize = 14f
                gravity = Gravity.CENTER
            })
        }
        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            dpToPx(80),
            overlayType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
            PixelFormat.TRANSLUCENT
        ).apply { gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL }
        if (safeAdd(container, params)) {
            dismissView = container
            container.animate().alpha(0.75f).setDuration(180).start()
        }
    }

    private fun hideDismissZone() {
        safeRemoveView(dismissView)
        dismissView = null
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
        showBackdrop()

        val root = FormRoot(this)
        val view = LayoutInflater.from(this).inflate(R.layout.quick_add_expense_layout, root, false)
        root.addView(view)

        val params = WindowManager.LayoutParams(
            min(dpToPx(360), screenWidth - dpToPx(24)),
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType,
            WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.CENTER_HORIZONTAL or Gravity.TOP
            y = max(dpToPx(48), (screenHeight - dpToPx(520)) / 3)
            softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_PAN or
                WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE
        }
        if (!safeAdd(root, params)) {
            hideBackdrop()
            bubbleView?.visibility = View.VISIBLE
            return
        }
        quickAddView = root
        isSaving = false

        root.setOnTouchListener { _, event ->
            if (event.action == MotionEvent.ACTION_OUTSIDE && !isSaving) {
                closeQuickAddForm()
                true
            } else false
        }
        root.alpha = 0f
        root.animate().alpha(1f).setDuration(180).start()

        // People = the active session's friends (same list as the in-app form).
        val people = BubblePrefs.readList(this, BubblePrefs.KEY_FRIENDS)
        val me = BubblePrefs.prefs(this).getString(BubblePrefs.KEY_USER_DISPLAY, "")?.trim().orEmpty()
        selectedPaidBy = people.firstOrNull { it.equals(me, ignoreCase = true) } ?: people.firstOrNull().orEmpty()
        selectedSplitWith.clear()
        selectedSplitWith.addAll(people)

        val categories = BubblePrefs.readList(this, BubblePrefs.KEY_CATEGORIES).ifEmpty { BubblePrefs.DEFAULT_CATEGORIES }
        selectedCategory = categories.firstOrNull { it == "Groceries" } ?: categories.first()

        populatePaidByChips(view.findViewById(R.id.paidByChipsContainer), people)
        populateSplitWithChips(view.findViewById(R.id.splitWithChipsContainer), people)
        populateCategoryChips(view.findViewById(R.id.categoryChipsContainer), categories)

        view.findViewById<TextView>(R.id.btnCloseQuickAdd)?.setOnClickListener { closeQuickAddForm() }
        val saveButton = view.findViewById<TextView>(R.id.btnSaveExpense)
        saveButton?.setOnClickListener { saveExpense(view, saveButton) }

        val userId = BubblePrefs.prefs(this).getString(BubblePrefs.KEY_USER_ID, null)
        when {
            userId.isNullOrEmpty() -> {
                showStatus(view, "Open Bill Buddy and sign in first.", isError = true)
                setSaveEnabled(saveButton, false)
            }
            people.isEmpty() -> {
                showStatus(view, "Add friends to this session in Bill Buddy first.", isError = true)
                setSaveEnabled(saveButton, false)
            }
        }
        view.findViewById<EditText>(R.id.etAmount)?.requestFocus()
    }

    private fun chip(label: String, selected: Boolean, onClick: () -> Unit): TextView =
        TextView(this).apply {
            text = label
            textSize = 13f
            setTextColor(if (selected) 0xFFFFFFFF.toInt() else 0xFFCBD5E1.toInt())
            setPadding(dpToPx(14), dpToPx(8), dpToPx(14), dpToPx(8))
            setBackgroundResource(if (selected) R.drawable.chip_selected_background else R.drawable.chip_unselected_background)
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { setMargins(0, 0, dpToPx(8), 0) }
            isSelected = selected
            setOnClickListener { onClick() }
        }

    private fun populatePaidByChips(container: LinearLayout?, people: List<String>) {
        container ?: return
        container.removeAllViews()
        people.forEach { person ->
            container.addView(chip(person, person == selectedPaidBy) {
                selectedPaidBy = person
                populatePaidByChips(container, people)
            })
        }
    }

    private fun populateSplitWithChips(container: LinearLayout?, people: List<String>) {
        container ?: return
        container.removeAllViews()
        val allSelected = people.isNotEmpty() && selectedSplitWith.containsAll(people)
        container.addView(chip("Everyone", allSelected) {
            selectedSplitWith.clear()
            if (!allSelected) selectedSplitWith.addAll(people)
            populateSplitWithChips(container, people)
        })
        people.forEach { person ->
            container.addView(chip(person, selectedSplitWith.contains(person)) {
                if (!selectedSplitWith.remove(person)) selectedSplitWith.add(person)
                populateSplitWithChips(container, people)
            })
        }
    }

    private fun populateCategoryChips(container: LinearLayout?, categories: List<String>) {
        container ?: return
        container.removeAllViews()
        categories.forEach { category ->
            container.addView(chip(category, category == selectedCategory) {
                selectedCategory = category
                populateCategoryChips(container, categories)
            })
        }
    }

    private fun closeQuickAddForm(showBubbleAfter: Boolean = true) {
        val view = quickAddView ?: return
        quickAddView = null
        isSaving = false
        view.setOnTouchListener(null)
        view.animate().alpha(0f).setDuration(160).withEndAction { safeRemoveView(view) }.start()
        hideBackdrop()
        if (showBubbleAfter && !hiddenTemporarily) {
            handler.postDelayed({
                bubbleView?.visibility = View.VISIBLE
                bubbleView?.alpha = 1f
                scheduleFade()
            }, 150)
        }
    }

    // ─────────────────────────────────────────────────────────────────────
    // Backdrop (visual only; not touchable)
    // ─────────────────────────────────────────────────────────────────────

    private fun showBackdrop() {
        if (backdropView != null) return
        val backdrop = View(this).apply {
            setBackgroundColor(0x80000000.toInt())
            alpha = 0f
        }
        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            overlayType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
            PixelFormat.TRANSLUCENT
        ).apply { gravity = Gravity.TOP or Gravity.START }
        if (safeAdd(backdrop, params)) {
            backdropView = backdrop
            backdrop.animate().alpha(1f).setDuration(180).start()
        }
    }

    private fun hideBackdrop() {
        val view = backdropView ?: return
        backdropView = null
        view.animate().alpha(0f).setDuration(150).withEndAction { safeRemoveView(view) }.start()
    }

    // ─────────────────────────────────────────────────────────────────────
    // Saving
    // ─────────────────────────────────────────────────────────────────────

    private fun saveExpense(formView: View, saveButton: TextView?) {
        if (isSaving) return
        val description = formView.findViewById<EditText>(R.id.etDescription)?.text?.toString()?.trim().orEmpty()
        val amountStr = formView.findViewById<EditText>(R.id.etAmount)?.text?.toString()?.trim()?.replace(',', '.').orEmpty()
        val amount = amountStr.toDoubleOrNull() ?: 0.0

        when {
            description.isEmpty() -> return showStatus(formView, "Please enter a description", isError = true)
            !AMOUNT_PATTERN.matches(amountStr) || amount <= 0.0 ->
                return showStatus(formView, "Enter an amount like 250 or 99.50", isError = true)
            selectedPaidBy.isEmpty() -> return showStatus(formView, "Please select who paid", isError = true)
            selectedSplitWith.isEmpty() -> return showStatus(formView, "Choose at least one person to split with", isError = true)
        }

        val prefs = BubblePrefs.prefs(this)
        val userId = prefs.getString(BubblePrefs.KEY_USER_ID, null)
        val sessionId = prefs.getString(BubblePrefs.KEY_SESSION_ID, null)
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
        tv.text = message
        tv.setTextColor(if (isError) 0xFFEF4444.toInt() else 0xFF10B981.toInt())
        tv.visibility = View.VISIBLE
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
        listOf(bubbleView, quickAddView, backdropView, dismissView).forEach { safeRemoveView(it) }
        bubbleView = null
        quickAddView = null
        backdropView = null
        dismissView = null
    }

    private fun dpToPx(dp: Int): Int = (dp * resources.displayMetrics.density).toInt()

    private fun safeAdd(view: View, params: WindowManager.LayoutParams): Boolean = try {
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

    private fun safeRemoveView(view: View?) {
        try {
            if (view != null && view.isAttachedToWindow) windowManager.removeView(view)
        } catch (_: Exception) {}
    }
}
