package app.repodigest

import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import app.repodigest.data.AppClock
import app.repodigest.data.AppStore
import app.repodigest.data.GitHubClient
import app.repodigest.data.SyncStatus
import app.repodigest.data.SyncWorker
import app.repodigest.data.Syncer
import app.repodigest.data.TokenVault
import app.repodigest.data.TopicCache
import app.repodigest.receptionist.AvatarAssets
import app.repodigest.receptionist.ReceptionistState
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

class RepoDigestApp : Application() {
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    lateinit var clock: AppClock
    lateinit var store: AppStore
    lateinit var syncer: Syncer
    lateinit var topics: TopicCache
    lateinit var receptionist: ReceptionistState
    lateinit var avatar: AvatarAssets
    private lateinit var connectivity: ConnectivityManager

    /** The GitHub API base. Debug builds can point it at the E2E fake (see DebugReceiver). */
    val api: String get() = getSharedPreferences("debug", MODE_PRIVATE).getString("api", null) ?: GitHubClient.DEFAULT_API

    fun client(token: String) = GitHubClient(token, BuildConfig.DATA_REPO, api)

    override fun onCreate() {
        super.onCreate()
        clock = AppClock(this)
        store = AppStore(filesDir, TokenVault(this), clock, scope)
        connectivity = getSystemService(ConnectivityManager::class.java)
        syncer = Syncer(store, scope, ::client, ::isOnline)
        store.onLocalChange = syncer::schedule
        topics = TopicCache(this) { clock.now().toEpochMilli() }
        receptionist = ReceptionistState(this, clock)
        avatar = AvatarAssets(this, scope)

        scope.launch {
            store.state.first { it.loaded }
            syncer.syncNow()
        }
        connectivity.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                scope.launch { syncer.syncNow() }
            }

            override fun onLost(network: Network) {
                if (!isOnline()) store.update { it.copy(syncStatus = SyncStatus.Offline) }
            }
        })
        ProcessLifecycleOwner.get().lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onStop(owner: LifecycleOwner) {
                if (store.value.data.dirty) SyncWorker.enqueue(this@RepoDigestApp)
            }

            override fun onStart(owner: LifecycleOwner) {
                if (store.value.loaded) scope.launch { syncer.syncNow() }
            }
        })
    }

    fun isOnline(): Boolean = connectivity.getNetworkCapabilities(connectivity.activeNetwork)
        ?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
}

val Context.app: RepoDigestApp get() = applicationContext as RepoDigestApp
