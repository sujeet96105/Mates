package com.billbuddy.app.bubble

import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/**
 * Runs the "BubbleSyncQueue" Headless JS task (src/bubble/syncBubbleQueue.ts), which saves the
 * expenses queued by the floating bubble.
 *
 * Why headless: React Native pauses JS timers while the app is in the background, which stalls
 * the Firebase SDK, so a plain JS event would only be saved once the app is reopened. Timers keep
 * running while a headless task is active, and the task also boots JS if the app was closed.
 */
class QuickAddTaskService : HeadlessJsTaskService() {

    override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig =
        HeadlessJsTaskConfig(
            TASK_KEY,
            Arguments.createMap(),
            TASK_TIMEOUT_MS,
            true // also allowed while the app is in the foreground
        )

    companion object {
        private const val TAG = "QuickAddTask"
        const val TASK_KEY = "BubbleSyncQueue"
        private const val TASK_TIMEOUT_MS = 45_000L

        fun start(ctx: Context) {
            try {
                ctx.startService(Intent(ctx, QuickAddTaskService::class.java))
            } catch (e: Exception) {
                // Expenses stay queued and sync the next time the app opens.
                Log.w(TAG, "Could not start sync task", e)
            }
        }
    }
}

/** Delivers the result of saving one queued expense back to the bubble's open form. */
object BubbleSaveResults {
    private val main = Handler(Looper.getMainLooper())
    private val callbacks = mutableMapOf<String, (Boolean, String?) -> Unit>()

    /** Call on the main thread (before starting the task, so no result can be missed). */
    fun register(queueId: String, callback: (Boolean, String?) -> Unit) {
        callbacks[queueId] = callback
    }

    fun unregister(queueId: String) {
        main.post { callbacks.remove(queueId) }
    }

    fun deliver(queueId: String, success: Boolean, message: String?) {
        main.post { callbacks.remove(queueId)?.invoke(success, message) }
    }
}
