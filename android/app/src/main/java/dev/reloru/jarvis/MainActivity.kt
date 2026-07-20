package dev.reloru.jarvis

import android.Manifest
import android.content.pm.PackageManager
import android.os.Bundle
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat

/**
 * Thin native shell around the Jarvis PWA. The web UI (public/) is reused as-is; this class's
 * only real job is to grant microphone access to the WebView (so the same Web Speech API code
 * in app.js works here) and to host JarvisNativeBridge, which lets the page trigger REAL Android
 * Intents (alarms, timers, Settings panes, app launches) instead of the more fragile intent://
 * URL tricks the plain browser path (public/actions.js) has to fall back to. See CLAUDE.md
 * "Android app" for the full rationale.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView

    private val requestMicPermission =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { /* no-op: WebView re-checks on next request */ }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        webView = findViewById(R.id.webview)
        webView.settings.javaScriptEnabled = true
        webView.settings.domStorageEnabled = true
        webView.settings.mediaPlaybackRequiresUserGesture = false

        webView.addJavascriptInterface(JarvisNativeBridge(this), "JarvisNative")

        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                val needsAudio = request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                if (needsAudio && ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    requestMicPermission.launch(Manifest.permission.RECORD_AUDIO)
                }
                runOnUiThread { request.grant(request.resources) }
            }
        }

        if (savedInstanceState == null) {
            webView.loadUrl(BuildConfig.SERVER_URL)
        }
    }

    override fun onBackPressed() {
        if (webView.canGoBack()) webView.goBack() else super.onBackPressed()
    }
}
