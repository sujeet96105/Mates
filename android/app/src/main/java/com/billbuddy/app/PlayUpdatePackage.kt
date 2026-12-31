package com.billbuddy.app

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.install.model.UpdateAvailability

class PlayUpdatePackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
        listOf(PlayUpdateModule(context))

    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}

// Query only. Downloads and installation are left to the user in Google Play.
class PlayUpdateModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    override fun getName() = "BillBuddyUpdates"

    @ReactMethod
    fun availableVersion(promise: Promise) {
        try {
            AppUpdateManagerFactory.create(reactApplicationContext).appUpdateInfo
                .addOnSuccessListener { info ->
                    val available = info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE &&
                        info.availableVersionCode() > BuildConfig.VERSION_CODE
                    promise.resolve(if (available) info.availableVersionCode() else 0)
                }
                .addOnFailureListener { promise.reject("PLAY_UNAVAILABLE", it) }
        } catch (error: Exception) {
            promise.reject("PLAY_UNAVAILABLE", error)
        }
    }
}
