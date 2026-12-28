// FR-021i: the notifications of an assessment: a quiet one with its progress, and one that says how it ended.
package app.repodigest.data

import android.Manifest
import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import app.repodigest.MainActivity
import app.repodigest.R
import app.repodigest.RepoDigestApp
import app.repodigest.domain.assessmentProgress
import app.repodigest.ui.plural

class AssessmentNotifications(private val app: RepoDigestApp) {
    private val manager = NotificationManagerCompat.from(app)

    init {
        manager.createNotificationChannelsCompat(
            listOf(
                NotificationChannelCompat.Builder(PROGRESS, NotificationManagerCompat.IMPORTANCE_LOW).setName("Assessment progress").build(),
                NotificationChannelCompat.Builder(RESULT, NotificationManagerCompat.IMPORTANCE_DEFAULT).setName("Assessment results").build(),
            ),
        )
    }

    fun progress(request: AssessmentRequest): Notification {
        val progress = assessmentProgress(app.store.value.assessmentStage, request.repos, app.clock.now())
        return builder(PROGRESS, "Assessing ${plural(request.repos, "repo")}", progress.text)
            .setProgress(100, progress.percent, false)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build()
    }

    fun showProgress(request: AssessmentRequest) = show(PROGRESS_ID, progress(request))

    fun clearProgress() = manager.cancel(PROGRESS_ID)

    fun showEnd(request: AssessmentRequest) {
        val data = app.store.value.data
        val run = data.assessments?.runs?.find { it.id == request.runId.toString() }
        val (title, text) = when {
            run != null -> "${plural(run.verdicts.size, "verdict")} ready" to run.verdicts.joinToString("\n") { "${it.name}: ${it.verdict.name}" }
            else -> "The assessment failed" to "Nothing changed in your list. Tap to see more."
        }
        show(RESULT_ID, builder(RESULT, title, text).setStyle(NotificationCompat.BigTextStyle().bigText(text)).setAutoCancel(true).build())
    }

    private fun builder(channel: String, title: String, text: String): NotificationCompat.Builder {
        val open = Intent(app, MainActivity::class.java).setAction(ACTION_OPEN)
        return NotificationCompat.Builder(app, channel)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(PendingIntent.getActivity(app, 0, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
    }

    private fun show(id: Int, notification: Notification) {
        if (ContextCompat.checkSelfPermission(app, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED ||
            android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.TIRAMISU
        ) manager.notify(id, notification)
    }

    companion object {
        const val PROGRESS_ID = 1
        private const val RESULT_ID = 2
        private const val PROGRESS = "assessment-progress"
        private const val RESULT = "assessment-result"

        /** A tap on a notification: open the Saved tab, and the verdicts when they wait. */
        const val ACTION_OPEN = "app.repodigest.OPEN_ASSESSMENT"

        /** The app is on screen, so it shows the result itself. */
        fun clearEnd(context: Context) = NotificationManagerCompat.from(context).cancel(RESULT_ID)
    }
}
