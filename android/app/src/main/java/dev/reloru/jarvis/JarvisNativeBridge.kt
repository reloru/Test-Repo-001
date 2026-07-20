package dev.reloru.jarvis

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.provider.AlarmClock
import android.provider.Settings
import android.util.Log
import android.webkit.JavascriptInterface
import android.widget.Toast
import org.json.JSONObject

/**
 * Executes DeviceAction JSON (see src/types.ts DeviceAction, public/actions.js) using real
 * Android Intents. Exposed to the WebView as `window.JarvisNative`; public/actions.js calls
 * `JarvisNative.runAction(json)` whenever it detects this bridge is present instead of falling
 * back to the intent:// URL hacks it needs in a plain browser tab.
 */
class JarvisNativeBridge(private val context: Context) {

    private val mainHandler = Handler(Looper.getMainLooper())

    private val settingsActions = mapOf(
        "wifi" to Settings.ACTION_WIFI_SETTINGS,
        "bluetooth" to Settings.ACTION_BLUETOOTH_SETTINGS,
        "notifications" to Settings.ACTION_APP_NOTIFICATION_SETTINGS,
        "display" to Settings.ACTION_DISPLAY_SETTINGS,
        "battery" to Settings.ACTION_BATTERY_SAVER_SETTINGS,
        "location" to Settings.ACTION_LOCATION_SOURCE_SETTINGS,
        "sound" to Settings.ACTION_SOUND_SETTINGS,
        "apps" to Settings.ACTION_APPLICATION_SETTINGS,
        "security" to Settings.ACTION_SECURITY_SETTINGS,
        "date" to Settings.ACTION_DATE_SETTINGS,
        "accessibility" to Settings.ACTION_ACCESSIBILITY_SETTINGS,
        "general" to Settings.ACTION_SETTINGS,
    )

    @JavascriptInterface
    fun runAction(actionJson: String) {
        mainHandler.post {
            try {
                dispatch(JSONObject(actionJson))
            } catch (e: Exception) {
                Log.e("JarvisNativeBridge", "Failed to run action: $actionJson", e)
                toast("Couldn't complete that action.")
            }
        }
    }

    private fun dispatch(action: JSONObject) {
        val type = action.optString("type")
        val target = action.optString("target", "")
        val params = action.optJSONObject("params") ?: JSONObject()

        val intent = when (type) {
            "open_settings" -> Intent(settingsActions[target] ?: Settings.ACTION_SETTINGS)

            "open_app" -> context.packageManager.getLaunchIntentForPackage(target)
                ?: Intent(settingsActions.getOrDefault(target, Settings.ACTION_SETTINGS))

            "set_alarm" -> Intent(AlarmClock.ACTION_SET_ALARM).apply {
                putExtra(AlarmClock.EXTRA_HOUR, params.optInt("hour", 8))
                putExtra(AlarmClock.EXTRA_MINUTES, params.optInt("minute", 0))
                if (params.has("label")) putExtra(AlarmClock.EXTRA_MESSAGE, params.optString("label"))
                putExtra(AlarmClock.EXTRA_SKIP_UI, true)
            }

            "set_timer" -> Intent(AlarmClock.ACTION_SET_TIMER).apply {
                putExtra(AlarmClock.EXTRA_LENGTH, params.optInt("seconds", 60))
                if (params.has("label")) putExtra(AlarmClock.EXTRA_MESSAGE, params.optString("label"))
                putExtra(AlarmClock.EXTRA_SKIP_UI, true)
            }

            "create_note" -> Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_SUBJECT, params.optString("title", ""))
                putExtra(Intent.EXTRA_TEXT, params.optString("body", ""))
            }

            "open_url" -> Intent(Intent.ACTION_VIEW, android.net.Uri.parse(params.optString("url", "https://")))

            else -> null
        } ?: return toast("Unsupported action: $type")

        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            if (type == "create_note") {
                context.startActivity(Intent.createChooser(intent, "Add to notes app").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            } else {
                context.startActivity(intent)
            }
        } catch (e: ActivityNotFoundException) {
            toast("No app found to handle that.")
        }
    }

    private fun toast(message: String) {
        Toast.makeText(context, message, Toast.LENGTH_SHORT).show()
    }
}
