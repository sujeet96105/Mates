package com.billbuddy.app.bubble

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Restarts the floating bubble after a reboot or app update, but only if the user left it ON
 * and the overlay permission is still granted. Otherwise does nothing.
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_MY_PACKAGE_REPLACED -> {
                if (BubblePrefs.isEnabled(context) && BubblePrefs.canDrawOverlays(context)) {
                    FloatingBubbleService.start(context, FloatingBubbleService.ACTION_START)
                }
            }
        }
    }
}
