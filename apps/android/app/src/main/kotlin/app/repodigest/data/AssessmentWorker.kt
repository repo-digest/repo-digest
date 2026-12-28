package app.repodigest.data

import android.content.Context
import android.content.pm.ServiceInfo
import android.util.Log
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.ForegroundInfo
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import app.repodigest.RepoDigestApp
import app.repodigest.app
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull

/**
 * FR-021i: follows the assessment in progress after the user leaves the app, with a progress notification. While the
 * app is on screen, the app itself asks GitHub. Whoever finds the end, RepoDigestApp shows the notification of it.
 */
class AssessmentWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext.app
        app.store.state.first { it.loaded }
        val request = app.store.value.data.assessing ?: return Result.success()
        val notifications = AssessmentNotifications(app)
        try {
            setForeground(ForegroundInfo(AssessmentNotifications.PROGRESS_ID, notifications.progress(request), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC))
        } catch (e: IllegalStateException) {
            // Android refuses this when the app is already in the background. It then allows about 10 minutes.
            Log.w("RepoDigest", "assessment: no foreground service", e)
        }
        try {
            // The workflow stops after 30 minutes, so a longer wait means that GitHub can't be reached.
            withTimeoutOrNull(GIVE_UP_MS) { follow(app, request, notifications) }
        } finally {
            notifications.clearProgress()
        }
        return Result.success()
    }

    private suspend fun follow(app: RepoDigestApp, request: AssessmentRequest, notifications: AssessmentNotifications) {
        while (app.store.value.data.assessing == request && app.store.value.token != null) {
            notifications.showProgress(request)
            withTimeoutOrNull(RepoDigestApp.ASSESSMENT_CHECK_MS) { app.store.state.first { it.data.assessing != request } }
            if (!app.isOnScreen) app.syncer.checkAssessment()
        }
    }

    companion object {
        private const val GIVE_UP_MS = 45 * 60_000L

        fun enqueue(context: Context, request: AssessmentRequest) {
            WorkManager.getInstance(context).enqueueUniqueWork(
                "assessment-${request.runId}", ExistingWorkPolicy.KEEP, OneTimeWorkRequestBuilder<AssessmentWorker>().build(),
            )
        }
    }
}
