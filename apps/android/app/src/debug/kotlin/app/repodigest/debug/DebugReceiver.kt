package app.repodigest.debug

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import app.repodigest.app
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import java.time.Instant
import androidx.core.content.edit

/**
 * Debug builds only, for E2E tests:
 *   adb shell am broadcast -n app.repodigest/.debug.DebugReceiver --es api http://10.0.2.2:8787   (fake GitHub; "clear" for the real one)
 *   adb shell am broadcast -n app.repodigest/.debug.DebugReceiver --es now 2026-12-15T01:00:00Z    (travel; "clear" to return)
 *   adb shell am broadcast -n app.repodigest/.debug.DebugReceiver --es sync now                    (sync and wait)
 *   adb shell am broadcast -n app.repodigest/.debug.DebugReceiver --es token <token> --es sync now  (set up without the setup screens)
 *   adb shell am broadcast -n app.repodigest/.debug.DebugReceiver --es clip <base64 text>          (put text on the clipboard)
 */
class DebugReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val app = context.app
        intent.getStringExtra("api")?.let {
            context.getSharedPreferences("debug", Context.MODE_PRIVATE).edit(commit = true) { if (it == "clear") remove("api") else putString("api", it) }
        }
        intent.getStringExtra("clip")?.let {
            val text = String(android.util.Base64.decode(it, android.util.Base64.DEFAULT), Charsets.UTF_8)
            context.getSystemService(android.content.ClipboardManager::class.java).setPrimaryClip(android.content.ClipData.newPlainText("test", text))
        }
        intent.getStringExtra("now")?.let { app.clock.travel(if (it == "clear") null else Instant.parse(it)) }
        val token = intent.getStringExtra("token")
        val sync = intent.getStringExtra("sync") != null
        if (token != null || sync) {
            val pending = goAsync()
            app.scope.launch {
                try {
                    // Right after `pm clear` the store is still loading, and loading would overwrite the token.
                    app.store.state.first { it.loaded }
                    token?.let(app.store::setToken)
                    if (sync) app.syncer.syncNow()
                } finally {
                    pending.finish()
                }
            }
        }
    }
}
