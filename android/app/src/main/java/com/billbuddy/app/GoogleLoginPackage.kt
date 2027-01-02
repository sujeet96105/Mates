package com.billbuddy.app

import androidx.credentials.*
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.NoCredentialException
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import kotlinx.coroutines.*

class GoogleLoginPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
        listOf(GoogleLoginModule(reactContext))
    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

class GoogleLoginModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    override fun getName() = "BillBuddyGoogle"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val manager by lazy { CredentialManager.create(reactApplicationContext) }

    @ReactMethod
    fun choose(promise: Promise) {
        scope.launch {
            val host = reactApplicationContext.currentActivity
            if (host == null || host.isFinishing) {
                promise.reject("google/unavailable", "Activity unavailable")
                return@launch
            }
            try {
                val option = GetSignInWithGoogleOption.Builder(host.getString(R.string.default_web_client_id)).build()
                val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
                val result = manager.getCredential(host, request).credential
                require(result.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL)
                val google = GoogleIdTokenCredential.createFrom(result.data)
                promise.resolve(Arguments.createMap().apply {
                    putString("email", google.id)
                    putString("token", google.idToken)
                })
            } catch (_: GetCredentialCancellationException) {
                promise.reject("google/cancelled", "Cancelled")
            } catch (_: NoCredentialException) {
                promise.reject("google/no-account", "No account available")
            } catch (_: Exception) {
                promise.reject("google/unavailable", "Google sign-in unavailable")
            }
        }
    }

    @ReactMethod
    fun clear() {
        scope.launch { runCatching { manager.clearCredentialState(ClearCredentialStateRequest()) } }
    }

    override fun invalidate() {
        scope.cancel()
        super.invalidate()
    }
}
