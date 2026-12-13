package dev.browser

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Base64
import android.util.Log
import android.view.HapticFeedbackConstants
import android.view.inputmethod.InputMethodManager
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.longbridge.nsh.NshHostReply
import com.longbridge.nsh.NshView
import com.workspacebrowser.MainActivity
import org.json.JSONArray
import org.json.JSONObject
import org.mozilla.geckoview.TranslationsController
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.security.SecureRandom
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/** Wires `NshView` host handlers (`yeoyu.core`, `runtime.*`, `data.*`, `extensions.*`)
 *  and registers the GeckoView-backed `yeoyu.browserSurface` native component. */
object NshHostBridge {
    private const val TAG = "YeoyuNshHost"

    private val coreIo = Executors.newSingleThreadExecutor { job ->
        Thread(job, "yeoyu-core-jni").apply { isDaemon = true }
    }

    private val syncIo = Executors.newSingleThreadExecutor { job ->
        Thread(job, "yeoyu-sync-store").apply { isDaemon = true }
    }

    @Volatile
    private var currentSpaceKeys: Set<String>? = null
    private val requestedSpaceClears = ConcurrentHashMap.newKeySet<String>()

    fun attach(nshView: NshView, activity: AppCompatActivity, params: Map<String, Any?>) {
        val appContext = activity.applicationContext
        GeckoSessionRegistry.emit = NshEventBus::emit
        GeckoSessionRegistry.activityProvider = { ActiveActivityTracker.current() ?: MainActivity.current }
        PendingExternalLinks.initialize(appContext)
        DownloadCoordinator.initialize(appContext)

        nshView.setErrorListener { message ->
            Log.e(TAG, "NSH error: $message")
        }
        nshView.setParams(params)
        nshView.registerComponent("yeoyu.browserSurface") { ctx -> BrowserSurfaceNshComponent(ctx) }
        registerCoreHandlers(nshView)
        registerRuntimeHandlers(nshView, activity, appContext)
        registerDataHandlers(nshView, activity)
        registerExtensionHandlers(nshView, appContext)
        NshEventBus.attach(nshView)
    }

    fun detach(nshView: NshView) {
        NshEventBus.detach(nshView)
    }

    fun loadApp(nshView: NshView, devServerUrl: String? = null) {
        if (!devServerUrl.isNullOrBlank()) {
            if (nshView.connectDevServer(devServerUrl)) return
        }
        nshView.loadAssetBundle("nsh")
    }

    private fun argsOf(data: Any?): Map<*, *> = (data as? Map<*, *>) ?: emptyMap<String, Any?>()
    private fun str(args: Map<*, *>, key: String): String? = args[key] as? String
    private fun reqStr(args: Map<*, *>, key: String): String =
        (args[key] as? String) ?: throw IllegalArgumentException("Missing string arg: $key")
    private fun bool(args: Map<*, *>, key: String, default: Boolean = false): Boolean =
        (args[key] as? Boolean) ?: default
    private fun num(args: Map<*, *>, key: String, default: Double = 0.0): Double =
        (args[key] as? Number)?.toDouble() ?: default
    private fun intArg(args: Map<*, *>, key: String, default: Int = 0): Int =
        (args[key] as? Number)?.toInt() ?: default

    private fun handleSync(nshView: NshView, name: String, block: (Map<*, *>, HostCallback) -> Unit) {
        nshView.handle(name) { data, reply ->
            val cb = ReplyHostCallback(reply)
            try {
                block(argsOf(data), cb)
            } catch (failure: Exception) {
                cb.reject("BROWSER", failure)
            }
        }
    }

    private fun handlePost(nshView: NshView, name: String, block: (Map<*, *>) -> Unit) {
        nshView.handle(name) { data, reply ->
            try {
                block(argsOf(data))
                if (!reply.isPost) reply.resolve(null)
            } catch (failure: Exception) {
                if (!reply.isPost) reply.reject(failure.message ?: name)
                else Log.w(TAG, "Post handler $name failed", failure)
            }
        }
    }

    private fun <T> complete(cb: HostCallback, result: Result<T>) {
        result.fold({ cb.resolve(if (it is Unit) null else it) }, { cb.reject("BROWSER", it) })
    }

    private fun registerCoreHandlers(nshView: NshView) {
        nshView.handle("yeoyu.core") { data, reply: NshHostReply ->
            val args = argsOf(data)
            val command = str(args, "command")
            val payload = str(args, "payload") ?: "{}"
            if (command.isNullOrBlank()) {
                reply.reject("browser.invalid_input: missing command")
                return@handle
            }
            coreIo.execute {
                try {
                    val result = YeoyuCoreBridge.invoke(command, payload)
                    reply.resolve(result)
                } catch (failure: Throwable) {
                    reply.reject("browser.core_error: ${failure.message ?: failure.javaClass.simpleName}")
                }
            }
        }
    }

    private fun registerDataHandlers(nshView: NshView, ownerActivity: AppCompatActivity) {
        handleSync(nshView, "data.chooseImport") { _, cb ->
            BrowserDataCoordinator.chooseImport(ActiveActivityTracker.current() ?: ownerActivity, cb)
        }
        handleSync(nshView, "data.chooseExport") { args, cb ->
            BrowserDataCoordinator.chooseExport(
                ActiveActivityTracker.current() ?: ownerActivity,
                reqStr(args, "contents"),
                bool(args, "html"),
                cb,
            )
        }
    }

    private fun registerExtensionHandlers(nshView: NshView, appContext: Context) {
        fun onExtUi(cb: HostCallback, task: () -> Unit) {
            UiMain.run {
                try {
                    GeckoSessionRegistry.extensionRuntime(appContext)
                    task()
                } catch (error: Exception) {
                    cb.reject("EXTENSION", error)
                }
            }
        }
        fun extReply(cb: HostCallback): (Result<String>) -> Unit = { result ->
            result.fold({ cb.resolve(it) }, { cb.reject("EXTENSION", it) })
        }

        handleSync(nshView, "extensions.list") { _, cb ->
            onExtUi(cb) { BrowserExtensionHost.refresh(extReply(cb)) }
        }
        handleSync(nshView, "extensions.install") { args, cb ->
            val slug = reqStr(args, "slug")
            onExtUi(cb) { BrowserExtensionHost.install(slug, extReply(cb)) }
        }
        handleSync(nshView, "extensions.search") { args, cb ->
            val query = reqStr(args, "query")
            onExtUi(cb) { BrowserExtensionHost.search(query, extReply(cb)) }
        }
        handleSync(nshView, "extensions.revokeOptional") { args, cb ->
            val id = reqStr(args, "id")
            val kind = reqStr(args, "kind")
            val value = reqStr(args, "value")
            onExtUi(cb) { BrowserExtensionHost.revokeOptional(id, kind, value, extReply(cb)) }
        }
        handleSync(nshView, "extensions.modify") { args, cb ->
            val id = reqStr(args, "id")
            val operation = reqStr(args, "operation")
            val value = bool(args, "value")
            onExtUi(cb) { BrowserExtensionHost.modify(id, operation, value, extReply(cb)) }
        }
        handleSync(nshView, "extensions.openAction") { args, cb ->
            val id = reqStr(args, "id")
            val x = num(args, "anchorX").toFloat()
            val y = num(args, "anchorY").toFloat()
            onExtUi(cb) { BrowserExtensionHost.openAction(id, x, y); cb.resolve(null) }
        }
        handleSync(nshView, "extensions.openOptions") { args, cb ->
            val id = reqStr(args, "id")
            onExtUi(cb) { BrowserExtensionHost.openOptions(id); cb.resolve(null) }
        }
        handlePost(nshView, "extensions.setActiveTab") { args ->
            val id = str(args, "id")
            UiMain.run { BrowserExtensionHost.setActiveTab(id) }
        }
        handleSync(nshView, "extensions.claimTabRequest") { args, cb ->
            val id = intArg(args, "id")
            onExtUi(cb) { cb.resolve(BrowserExtensionHost.claimTabRequest(id)) }
        }
        handlePost(nshView, "extensions.resolveTabRequest") { args ->
            val id = intArg(args, "id")
            val success = bool(args, "success")
            UiMain.run { BrowserExtensionHost.resolveTabRequest(id, success) }
        }
    }

    private fun registerRuntimeHandlers(
        nshView: NshView,
        ownerActivity: AppCompatActivity,
        appContext: Context,
    ) {
        fun activeActivity(): Activity =
            ActiveActivityTracker.current()?.takeUnless { it.isFinishing || it.isDestroyed }
                ?: ownerActivity.takeUnless { it.isFinishing || it.isDestroyed }
                ?: throw IllegalStateException("No active browser window")

        fun mainActivity(): MainActivity =
            (ActiveActivityTracker.current() as? MainActivity)
                ?: (ownerActivity as? MainActivity)
                ?: MainActivity.current
                ?: throw IllegalStateException("No active browser window")

        fun pip(): BrowserPictureInPicture = mainActivity().browserPip

        fun requestRetiredSpaceClears(retired: Set<String>) {
            val prefs = appContext.getSharedPreferences("browser", 0)
            val removable = removableSpaceContexts(
                retired,
                prefs.getString("snapshot", null),
                prefs.getString("snapshot.lastGood", null),
            )
            for (key in removable) {
                if (requestedSpaceClears.add(key)) {
                    UiMain.run {
                        runCatching { GeckoSessionRegistry.clearSpaceContext(appContext, key) }
                            .onFailure { requestedSpaceClears.remove(key) }
                    }
                }
            }
        }

        handleSync(nshView, "runtime.getDeviceLanguage") { _, cb ->
            cb.resolve(Locale.getDefault().toLanguageTag())
        }
        handlePost(nshView, "runtime.setAppLanguage") { args ->
            BrowserAppStrings.setLanguage(reqStr(args, "language"))
        }
        handleSync(nshView, "runtime.getPictureInPictureState") { _, cb ->
            cb.resolve(pip().status())
        }
        handleSync(nshView, "runtime.prepareSpaceTransition") { args, cb ->
            SpaceTransitionCover.prepare(
                ActiveActivityTracker.current() ?: ownerActivity,
                str(args, "previousTabId"),
                str(args, "nextTabId"),
            ) { cb.resolve(null) }
        }
        handleSync(nshView, "runtime.prepareColdSpaceTransition") { args, cb ->
            SpaceTransitionCover.prepareCold(
                ActiveActivityTracker.current() ?: ownerActivity,
                reqStr(args, "previousTabId"),
                reqStr(args, "nextTabId"),
                reqStr(args, "nextUrl"),
            ) { cb.resolve(null) }
        }
        handleSync(nshView, "runtime.prepareTabTransition") { args, cb ->
            ExternalPictureInPicture.prepare(
                str(args, "previousTabId"),
                str(args, "nextTabId"),
                str(args, "nextVisibleTabIdsJson"),
            ) { cb.resolve(null) }
        }
        handlePost(nshView, "runtime.configureExternalPictureInPicture") { args ->
            ExternalPictureInPicture.configure(
                bool(args, "enabled"),
                reqStr(args, "visibleTabIdsJson"),
                bool(args, "blocked"),
            )
        }
        handleSync(nshView, "runtime.getExternalPictureInPictureState") { _, cb ->
            cb.resolve(ExternalPictureInPicture.status())
        }
        handlePost(nshView, "runtime.acknowledgeExternalPictureInPictureReturn") { args ->
            ExternalPictureInPicture.acknowledge(num(args, "token"))
        }
        handlePost(nshView, "runtime.configurePictureInPicture") { args ->
            ((ActiveActivityTracker.current() as? MainActivity) ?: (ownerActivity as? MainActivity))
                ?.browserPip?.configure(bool(args, "enabled"), str(args, "tabId"), bool(args, "blocked"))
        }
        handleSync(nshView, "runtime.enterPictureInPicture") { _, cb ->
            cb.resolve(pip().enter())
        }
        handleSync(nshView, "runtime.openPictureInPictureSettings") { _, cb ->
            pip().openSettings()
            cb.resolve(null)
        }
        handleSync(nshView, "runtime.goHome") { _, cb ->
            mainActivity().goHome()
            cb.resolve(null)
        }
        handleSync(nshView, "runtime.minimizeToCaller") { _, cb ->
            val activity = ActiveActivityTracker.current() ?: ownerActivity
            cb.resolve(activity.moveTaskToBack(true))
        }
        handleSync(nshView, "runtime.setWindowTranslucent") { args, cb ->
            val activity = (ActiveActivityTracker.current() as? MainActivity) ?: (ownerActivity as? MainActivity)
            if (activity != null) {
                val translucent = bool(args, "translucent")
                if (translucent) {
                    activity.window.setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
                } else {
                    BrowserAppearance.refreshSystemBars(activity)
                }
                cb.resolve(true)
            } else {
                cb.resolve(false)
            }
        }
        handlePost(nshView, "runtime.exitContentFullscreen") { args ->
            GeckoSessionRegistry.exitContentFullscreen(reqStr(args, "id"))
        }
        handleSync(nshView, "runtime.initializeBrowserTools") { _, cb ->
            GeckoSessionRegistry.initializeTools(appContext) { complete(cb, it) }
        }
        handleSync(nshView, "runtime.configureBrowserTools") { args, cb ->
            GeckoSessionRegistry.configureTools(appContext, reqStr(args, "json")) { complete(cb, it) }
        }
        handleSync(nshView, "runtime.getBrowserDiagnostics") { _, cb ->
            cb.resolve(GeckoSessionRegistry.diagnostics())
        }
        handleSync(nshView, "runtime.clearBrowserData") { args, cb ->
            BrowserWebNotifications.dismissAll()
            GeckoSessionRegistry.clearBrowsingData(appContext, str(args, "host"), reqStr(args, "category")) {
                complete(cb, it)
            }
        }
        handleSync(nshView, "runtime.releaseInactiveTabs") { _, cb ->
            GeckoSessionRegistry.releaseInactive { complete(cb, it) }
        }
        handleSync(nshView, "runtime.retryTab") { args, cb ->
            GeckoSessionRegistry.retry(appContext, reqStr(args, "tabId")) { complete(cb, it) }
        }
        handleSync(nshView, "runtime.pendingExternalLinks") { _, cb ->
            cb.resolve(PendingExternalLinks.pendingJson())
        }
        handleSync(nshView, "runtime.pendingShortcutCommands") { _, cb ->
            cb.resolve(PendingShortcuts.drainJson())
        }
        handleSync(nshView, "runtime.openInNewWindow") { args, cb ->
            val activity = activeActivity()
            if (!BrowserWindowCoordinator.launch(activity, str(args, "tabId")?.takeIf { it.isNotBlank() })) {
                cb.reject("WINDOW", "A new window could not be opened")
            } else {
                cb.resolve(null)
            }
        }
        handleSync(nshView, "runtime.bindWindowTab") { args, cb ->
            BrowserWindowCoordinator.bind(ownerActivity, reqStr(args, "tabId"))
            cb.resolve(null)
        }
        handleSync(nshView, "runtime.windowMissionFor") { args, cb ->
            val mission = BrowserWindowCoordinator.missionFor(reqStr(args, "windowId"))
            if (mission == null) cb.reject("WINDOW", "The browser window is closed") else cb.resolve(mission)
        }
        handleSync(nshView, "runtime.bindWindowTabFor") { args, cb ->
            if (!BrowserWindowCoordinator.bindFor(reqStr(args, "windowId"), reqStr(args, "tabId"))) {
                cb.reject("WINDOW", "The browser window is closed or the tab belongs to another window")
            } else {
                cb.resolve(null)
            }
        }
        handleSync(nshView, "runtime.visibleWindowPreview") { args, cb ->
            val windowId = reqStr(args, "windowId")
            val tabId = reqStr(args, "tabId")
            val bound = BrowserWindowCoordinator.missionFor(windowId) ?: error("Window closed")
            val entry = GeckoSessionRegistry.entry(tabId)
            val owner = entry?.owner
            if (bound == tabId || owner == null || !owner.isShown || !owner.isAttachedToWindow) {
                cb.resolve(null)
                return@handleSync
            }
            val current = GeckoSessionRegistry.entry(bound)
            require(
                !entry.privateSession && current != null && !current.privateSession &&
                    current.session.settings.contextId == entry.session.settings.contextId
            )
            val generation = entry.documentGeneration
            owner.gecko.capturePixels().accept({ bitmap ->
                if (bitmap == null || BrowserWindowCoordinator.missionFor(windowId) != bound ||
                    GeckoSessionRegistry.entry(bound) !== current ||
                    GeckoSessionRegistry.entry(tabId) !== entry ||
                    entry.owner !== owner || entry.documentGeneration != generation
                ) {
                    cb.reject("WINDOW", "Preview expired")
                    return@accept
                }
                runCatching {
                    val scale = minOf(1.0, 640.0 / maxOf(bitmap.width, bitmap.height))
                    val thumb = Bitmap.createScaledBitmap(
                        bitmap,
                        maxOf(1, (bitmap.width * scale).toInt()),
                        maxOf(1, (bitmap.height * scale).toInt()),
                        true,
                    )
                    val bytes = ByteArrayOutputStream()
                    check(thumb.compress(Bitmap.CompressFormat.JPEG, 70, bytes))
                    "data:image/jpeg;base64," + Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP)
                }.onSuccess { cb.resolve(it) }.onFailure { cb.reject("WINDOW", "Could not read preview", it) }
            }, { cb.reject("WINDOW", "Could not read preview", it) })
        }
        handleSync(nshView, "runtime.closeWindowFor") { args, cb ->
            if (!BrowserWindowCoordinator.closeFor(reqStr(args, "windowId"))) {
                cb.reject("WINDOW", "The browser window is closed")
            } else {
                cb.resolve(null)
            }
        }
        handleSync(nshView, "runtime.closeWindowForTab") { args, cb ->
            cb.resolve(BrowserWindowCoordinator.closeForTab(reqStr(args, "tabId")))
        }
        handleSync(nshView, "runtime.closeWindow") { _, cb ->
            ownerActivity.finish()
            cb.resolve(null)
        }
        handleSync(nshView, "runtime.getInputViewport") { args, cb ->
            cb.resolve(BrowserInputViewport.snapshot(reqStr(args, "scope")).json())
        }
        handleSync(nshView, "runtime.windowTabs") { _, cb ->
            cb.resolve(BrowserWindowCoordinator.tabsJson())
        }
        handlePost(nshView, "runtime.configureWindowPermissionPrompt") { args ->
            BrowserWindowCoordinator.setPermissionPrompt(reqStr(args, "tabId"), bool(args, "enabled"))
        }
        handleSync(nshView, "runtime.windowMission") { _, cb ->
            cb.resolve(BrowserWindowCoordinator.missionOf(ownerActivity))
        }
        handleSync(nshView, "runtime.acknowledgeExternalLink") { args, cb ->
            PendingExternalLinks.acknowledge(reqStr(args, "id"))
            cb.resolve(null)
        }
        handleSync(nshView, "runtime.rejectExternalLink") { args, cb ->
            PendingExternalLinks.reject(reqStr(args, "id"))
            cb.resolve(null)
        }
        handleSync(nshView, "runtime.getDefaultBrowserStatus") { _, cb ->
            cb.resolve(DefaultBrowserCoordinator.status(appContext))
        }
        handleSync(nshView, "runtime.requestDefaultBrowser") { _, cb ->
            DefaultBrowserCoordinator.request(activeActivity()) { cb.resolve(it) }
        }
        handleSync(nshView, "runtime.setAppearance") { args, cb ->
            BrowserAppearance.apply(
                (ActiveActivityTracker.current() as? AppCompatActivity) ?: ownerActivity,
                reqStr(args, "colorMode"),
                reqStr(args, "resolvedMode"),
                reqStr(args, "chromeColor"),
            )
            cb.resolve(null)
        }
        handleSync(nshView, "runtime.getDownloadHistoryStatus") { _, cb ->
            cb.resolve(DownloadCoordinator.historyStatus(appContext))
        }
        handleSync(nshView, "runtime.recoverDownloadHistory") { _, cb ->
            cb.resolve(DownloadCoordinator.recoverHistory(appContext))
        }
        handleSync(nshView, "runtime.listDownloads") { _, cb ->
            cb.resolve(DownloadCoordinator.list(appContext))
        }
        handleSync(nshView, "runtime.cancelDownload") { args, cb ->
            cb.resolve(DownloadCoordinator.cancel(reqStr(args, "id")))
        }
        handleSync(nshView, "runtime.openDownload") { args, cb ->
            DownloadCoordinator.open(activeActivity(), reqStr(args, "id"))
            cb.resolve(null)
        }
        handleSync(nshView, "runtime.shareUrl") { args, cb ->
            ExternalNavigationCoordinator.share(activeActivity(), reqStr(args, "url"))
            cb.resolve(null)
        }
        handleSync(nshView, "runtime.capturePagePdf") { args, cb ->
            GeckoSessionRegistry.capturePagePdf(reqStr(args, "tabId")) { path, failure ->
                if (failure != null) cb.reject("CAPTURE", failure) else cb.resolve(path)
            }
        }
        handleSync(nshView, "runtime.sharePagePdf") { args, cb ->
            val activity = activeActivity()
            val file = File(reqStr(args, "path"))
            if (!file.isFile) throw IOException("The captured page is unavailable")
            val content = FileProvider.getUriForFile(activity, "${activity.packageName}.downloads", file)
            val intent = Intent(Intent.ACTION_SEND)
                .setType("application/pdf")
                .putExtra(Intent.EXTRA_STREAM, content)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                .apply { clipData = ClipData.newRawUri("Captured page", content) }
            activity.startActivity(Intent.createChooser(intent, "Share page"))
            cb.resolve(null)
        }
        handleSync(nshView, "runtime.consumeContentContext") { args, cb ->
            cb.resolve(ExternalNavigationCoordinator.consumeContext(reqStr(args, "requestId"), reqStr(args, "target")))
        }
        handleSync(nshView, "runtime.downloadUrl") { args, cb ->
            GeckoSessionRegistry.downloadUrl(reqStr(args, "tabId"), reqStr(args, "url")) { failure ->
                if (failure != null) cb.reject("DOWNLOAD", failure) else cb.resolve(null)
            }
        }
        handlePost(nshView, "runtime.setAddressInputActive") { args ->
            InputRouter.engine.addressInputActive = bool(args, "enabled") && ownerActivity.hasWindowFocus()
        }
        handlePost(nshView, "runtime.ensureAddressImeSession") {
            val activity = ActiveActivityTracker.current() ?: ownerActivity
            if (!activity.hasWindowFocus()) return@handlePost
            if (activity.resources.configuration.keyboard == android.content.res.Configuration.KEYBOARD_NOKEYS) return@handlePost
            val view = activity.currentFocus ?: return@handlePost
            val imm = activity.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager ?: return@handlePost
            imm.showSoftInput(view, InputMethodManager.SHOW_IMPLICIT)
        }
        handlePost(nshView, "runtime.setChromeModalActive") { args ->
            InputRouter.engine.chromeModalActive = bool(args, "enabled") && ownerActivity.hasWindowFocus()
        }
        handlePost(nshView, "runtime.configureKeys") { args ->
            val list = JSONArray(reqStr(args, "json"))
            val bindings = (0 until list.length()).map { idx ->
                val v = list.getJSONObject(idx)
                KeyBinding(
                    v.getString("key"),
                    v.optBoolean("meta"),
                    v.optBoolean("ctrl"),
                    v.optBoolean("alt"),
                    v.optBoolean("shift"),
                    v.getString("command"),
                )
            }
            InputRouter.engine.bindings = bindings
        }
        handlePost(nshView, "runtime.setTabMetadataCount") { args ->
            GeckoSessionRegistry.setTabMetadataCount(intArg(args, "count"))
        }
        handlePost(nshView, "runtime.reconcileTabs") { args ->
            val tabsList = (args["tabs"] as? List<*>) ?: emptyList<Any?>()
            val workspacesList = (args["workspaces"] as? List<*>) ?: emptyList<Any?>()
            val storage = appContext.getSharedPreferences("gecko-space-contexts", Context.MODE_PRIVATE)
            val ids = workspacesList.mapNotNull { it as? String }.toSet()
            val known = storage.getStringSet("known", emptySet()).orEmpty()
            val multipleContexts = storage.getBoolean("multiple", false) || (known + ids).size > 1
            if (!known.containsAll(ids)) {
                check(storage.edit().putStringSet("known", known + ids).putBoolean("multiple", multipleContexts).commit())
            }
            val firstAdmission = currentSpaceKeys == null
            currentSpaceKeys = ids
            if (firstAdmission && !ids.containsAll(known)) requestRetiredSpaceClears(known - ids)
            val keep = HashSet<String>()
            val privateIds = HashSet<String>()
            val spaces = HashMap<String, String>()
            val automaticPreviewIds = HashSet<String>()
            val panelIds = HashSet<String>()
            for (item in tabsList) {
                val map = item as? Map<*, *> ?: continue
                val id = map["id"] as? String ?: continue
                val space = (map["spaceKey"] as? String)?.takeIf { it.isNotBlank() } ?: continue
                if (space !in ids) continue
                spaces[id] = space
                keep.add(id)
                if (map["panel"] == true) panelIds.add(id)
                if (map["private"] == true) privateIds.add(id)
                else if (map["automaticPreview"] == true) automaticPreviewIds.add(id)
            }
            BrowserLinkPreview.reconcile(automaticPreviewIds, panelIds)
            GeckoSessionRegistry.reconcile(keep, privateIds, spaces, multipleContexts)
        }
        handlePost(nshView, "runtime.refreshMedia") { GeckoSessionRegistry.allMedia() }
        handlePost(nshView, "runtime.loadTabUrl") { args ->
            GeckoSessionRegistry.load(appContext, reqStr(args, "id"), reqStr(args, "url"))
        }
        handleSync(nshView, "runtime.resolveNewSession") { args, cb ->
            GeckoSessionRegistry.resolveNewSession(
                appContext,
                intArg(args, "requestId"),
                reqStr(args, "tabId"),
                bool(args, "isPrivate"),
            ) { error ->
                if (error == null) cb.resolve(null) else cb.reject("POPUP", error)
            }
        }
        handlePost(nshView, "runtime.cancelNewSession") { args ->
            GeckoSessionRegistry.cancelNewSession(intArg(args, "requestId"))
        }
        handlePost(nshView, "runtime.pauseMedia") { args ->
            GeckoSessionRegistry.pause(reqStr(args, "id"))
        }
        handleSync(nshView, "runtime.readSnapshot") { _, cb ->
            cb.resolve(appContext.getSharedPreferences("browser", 0).getString("snapshot", null))
        }
        handleSync(nshView, "runtime.saveSnapshot") { args, cb ->
            val json = reqStr(args, "json")
            val containers = appContext.getSharedPreferences("gecko-space-contexts", 0)
            val known = containers.getStringSet("known", emptySet()).orEmpty().toSet()
            val retired = currentSpaceKeys?.let { known - it - requestedSpaceClears }.orEmpty()
            val prefs = appContext.getSharedPreferences("browser", 0)
            try {
                SnapshotPersistence({ key -> prefs.getString(key, null) }) { changes ->
                    val edit = prefs.edit()
                    changes.forEach { (key, value) -> if (value == null) edit.remove(key) else edit.putString(key, value) }
                    if (retired.isEmpty()) { edit.apply(); true } else edit.commit()
                }.save(json)
                if (retired.isNotEmpty()) requestRetiredSpaceClears(retired)
                cb.resolve(null)
            } catch (_: Exception) {
                cb.reject("STORAGE", "Snapshot write failed; previous data has been retained")
            }
        }
        handleSync(nshView, "runtime.readLastGoodSnapshot") { _, cb ->
            cb.resolve(appContext.getSharedPreferences("browser", 0).getString("snapshot.lastGood", null))
        }
        handleSync(nshView, "runtime.quarantineSnapshot") { args, cb ->
            val json = reqStr(args, "json")
            val prefs = appContext.getSharedPreferences("browser", 0)
            val edit = prefs.edit().putString("snapshot.corrupt-" + System.currentTimeMillis(), json)
            if (prefs.getString("snapshot", null) == json) edit.remove("snapshot")
            if (edit.commit()) cb.resolve(null) else cb.reject("STORAGE", "Snapshot quarantine failed")
        }
        handleSync(nshView, "runtime.readUiPreferences") { _, cb ->
            cb.resolve(appContext.getSharedPreferences("browser-ui", 0).getString("preferences", null))
        }
        handleSync(nshView, "runtime.saveUiPreferences") { args, cb ->
            appContext.getSharedPreferences("browser-ui", 0).edit().putString("preferences", reqStr(args, "json")).apply()
            cb.resolve(null)
        }
        handlePost(nshView, "runtime.setFullscreen") { args ->
            ((ActiveActivityTracker.current() as? MainActivity) ?: (ownerActivity as? MainActivity))
                ?.setBrowserFullscreen(bool(args, "enabled"))
        }
        handleSync(nshView, "runtime.readFavicon") { args, cb ->
            cb.resolve(appContext.getSharedPreferences("browser-favicons", 0).getString(reqStr(args, "host"), null))
        }
        handleSync(nshView, "runtime.saveFavicon") { args, cb ->
            appContext.getSharedPreferences("browser-favicons", 0).edit()
                .putString(reqStr(args, "host"), reqStr(args, "data")).apply()
            cb.resolve(null)
        }
        handlePost(nshView, "runtime.clearFavicon") { args ->
            appContext.getSharedPreferences("browser-favicons", 0).edit().remove(reqStr(args, "host")).apply()
        }
        handlePost(nshView, "runtime.findInPage") { args ->
            GeckoSessionRegistry.find(reqStr(args, "tabId"), reqStr(args, "text"), bool(args, "backward"))
        }
        handlePost(nshView, "runtime.findClose") { args ->
            GeckoSessionRegistry.findClear(reqStr(args, "tabId"))
        }
        handlePost(nshView, "runtime.zoom") { args ->
            GeckoSessionRegistry.zoom(reqStr(args, "tabId"), reqStr(args, "direction"))
        }
        handleSync(nshView, "runtime.setReaderMode") { args, cb ->
            BrowserReaderMode.setReaderMode(reqStr(args, "tabId"), bool(args, "enabled")) { complete(cb, it) }
        }
        handleSync(nshView, "runtime.translatePage") { args, cb ->
            val tabId = reqStr(args, "tabId")
            val target = reqStr(args, "target")
            val entry = requireNotNull(GeckoSessionRegistry.entry(tabId))
            val api = requireNotNull(entry.session.sessionTranslation)
            val result = if (target.isEmpty()) {
                api.restoreOriginalPage()
            } else {
                require(target in setOf("en", "ko"))
                val source = requireNotNull(entry.translationSource)
                require(!source.substringBefore('-').equals(target, ignoreCase = true))
                api.translate(
                    source,
                    target,
                    TranslationsController.SessionTranslation.TranslationOptions.Builder()
                        .downloadModel(true)
                        .build(),
                )
            }
            result.accept({ cb.resolve(null) }, { error -> cb.reject("E_TRANSLATE", "Translation unavailable", error) })
        }
        handlePost(nshView, "runtime.configureReaderStyle") { args ->
            BrowserReaderMode.configureStyle(reqStr(args, "json"))
        }
        handlePost(nshView, "runtime.copyToClipboard") { args ->
            appContext.getSystemService(ClipboardManager::class.java)
                ?.setPrimaryClip(ClipData.newPlainText("URL", reqStr(args, "text")))
        }
        handlePost(nshView, "runtime.haptic") { args ->
            val kind = reqStr(args, "kind")
            val view = (ActiveActivityTracker.current() ?: ownerActivity).window?.decorView ?: return@handlePost
            val constant = if (kind == "click") {
                if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY
            } else {
                HapticFeedbackConstants.CLOCK_TICK
            }
            try { view.performHapticFeedback(constant) } catch (_: Exception) {}
        }
        handlePost(nshView, "runtime.setBoosts") { args ->
            val list = JSONArray(reqStr(args, "json"))
            val map = (0 until list.length()).mapNotNull { idx ->
                val v = list.getJSONObject(idx)
                val host = v.getString("host").lowercase()
                if (host.isEmpty()) null else host to v.getString("css")
            }.toMap()
            GeckoSessionRegistry.setBoosts(map)
        }
        handlePost(nshView, "runtime.setSitePermissionRules") { args ->
            val list = JSONArray(reqStr(args, "json"))
            val rules = (0 until list.length()).mapNotNull { idx ->
                val v = list.getJSONObject(idx)
                val origin = v.optString("origin")
                val kind = v.optString("kind")
                if (origin.isEmpty() || kind.isEmpty()) null
                else GeckoSessionRegistry.SitePermissionRule(origin, kind, v.getBoolean("allow"))
            }
            GeckoSessionRegistry.setSitePermissionRules(rules)
        }
        handlePost(nshView, "runtime.resolvePermission") { args ->
            GeckoSessionRegistry.resolvePermission(
                intArg(args, "requestId"),
                bool(args, "allow"),
                bool(args, "rememberDenial"),
            )
        }
        handlePost(nshView, "runtime.captureRendering") { args ->
            GeckoSessionRegistry.captureForTransition(reqStr(args, "tabId"))
        }
        handleSync(nshView, "runtime.requestAndroidPermission") { args, cb ->
            val kind = reqStr(args, "kind")
            val wanted = when (kind) {
                "camera" -> arrayOf(android.Manifest.permission.CAMERA)
                "microphone" -> arrayOf(android.Manifest.permission.RECORD_AUDIO)
                "geolocation" -> arrayOf(
                    android.Manifest.permission.ACCESS_FINE_LOCATION,
                    android.Manifest.permission.ACCESS_COARSE_LOCATION,
                )
                "notifications" -> if (Build.VERSION.SDK_INT >= 33) arrayOf(android.Manifest.permission.POST_NOTIFICATIONS) else emptyArray()
                else -> { cb.resolve(false); return@handleSync }
            }
            if (wanted.isEmpty()) { cb.resolve(true); return@handleSync }
            if (requestedAndroidPermissionsHeld(wanted) {
                    ContextCompat.checkSelfPermission(appContext, it) == PackageManager.PERMISSION_GRANTED
                }
            ) {
                cb.resolve(true)
                return@handleSync
            }
            PermissionCoordinator.request(activeActivity(), wanted, cb)
        }
        handleSync(nshView, "runtime.readHistory") { _, cb ->
            cb.resolve(appContext.getSharedPreferences("browser-history", 0).getString("entries", null))
        }
        handleSync(nshView, "runtime.saveHistory") { args, cb ->
            appContext.getSharedPreferences("browser-history", 0).edit().putString("entries", reqStr(args, "json")).apply()
            cb.resolve(null)
        }
        handleSync(nshView, "runtime.getAndroidPermissionStatus") { _, cb ->
            fun held(permission: String) =
                ContextCompat.checkSelfPermission(appContext, permission) == PackageManager.PERMISSION_GRANTED
            cb.resolve(JSONObject().apply {
                put("camera", if (held(android.Manifest.permission.CAMERA)) "allowed" else "not-allowed")
                put("microphone", if (held(android.Manifest.permission.RECORD_AUDIO)) "allowed" else "not-allowed")
                put("geolocation", when {
                    held(android.Manifest.permission.ACCESS_FINE_LOCATION) -> "allowed"
                    held(android.Manifest.permission.ACCESS_COARSE_LOCATION) -> "approximate"
                    else -> "not-allowed"
                })
                put("notifications", if (NotificationManagerCompat.from(appContext).areNotificationsEnabled()) "allowed" else "not-allowed")
            }.toString())
        }
        handleSync(nshView, "runtime.openAndroidPermissionSettings") { _, cb ->
            activeActivity().startActivity(
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${appContext.packageName}"))
            )
            cb.resolve(null)
        }
        handleSync(nshView, "runtime.resetSitePermission") { args, cb ->
            val origin = str(args, "origin")
            val kind = str(args, "kind")
            BrowserPermissionRevocation.reset(GeckoSessionRegistry.extensionRuntime(appContext), origin, kind) {
                if (it.isSuccess && (kind == null || kind == "notifications")) {
                    BrowserWebNotifications.dismissForOrigin(origin)
                }
                complete(cb, it)
            }
        }
        handleSync(nshView, "runtime.readSitePermissions") { _, cb ->
            cb.resolve(appContext.getSharedPreferences("browser-site-permissions", 0).getString("rules", null))
        }
        handleSync(nshView, "runtime.saveSitePermissions") { args, cb ->
            appContext.getSharedPreferences("browser-site-permissions", 0).edit()
                .putString("rules", reqStr(args, "json")).apply()
            cb.resolve(null)
        }
        handleSync(nshView, "runtime.httpRequest") { args, cb ->
            GeckoSessionRegistry.syncFetch(appContext, JSONObject(reqStr(args, "requestJson"))) { complete(cb, it) }
        }
        handleSync(nshView, "runtime.readSyncSecrets") { _, cb ->
            syncIo.execute {
                try { cb.resolve(SyncSecretsStore.read(appContext)) }
                catch (failure: Exception) { cb.reject("SYNC", failure) }
            }
        }
        handleSync(nshView, "runtime.saveSyncSecrets") { args, cb ->
            val json = reqStr(args, "json")
            syncIo.execute {
                try { SyncSecretsStore.save(appContext, json); cb.resolve(null) }
                catch (failure: Exception) { cb.reject("SYNC", failure) }
            }
        }
        handleSync(nshView, "runtime.clearSyncSecrets") { _, cb ->
            syncIo.execute {
                try { SyncSecretsStore.clear(appContext); cb.resolve(null) }
                catch (failure: Exception) { cb.reject("SYNC", failure) }
            }
        }
        handleSync(nshView, "runtime.readSyncTree") { _, cb ->
            syncIo.execute {
                try { cb.resolve(SyncTreeStore.read(appContext)) }
                catch (failure: Exception) { cb.reject("SYNC", failure) }
            }
        }
        handleSync(nshView, "runtime.saveSyncTree") { args, cb ->
            val json = reqStr(args, "json")
            syncIo.execute {
                try { SyncTreeStore.save(appContext, json); cb.resolve(null) }
                catch (failure: Exception) { cb.reject("SYNC", failure) }
            }
        }
        handleSync(nshView, "runtime.clearSyncTree") { _, cb ->
            syncIo.execute {
                try { SyncTreeStore.clear(appContext); cb.resolve(null) }
                catch (failure: Exception) { cb.reject("SYNC", failure) }
            }
        }
        handleSync(nshView, "runtime.loadOutbound") { _, cb ->
            syncIo.execute {
                try { cb.resolve(OutboundStore.read(appContext)) }
                catch (failure: Exception) { cb.reject("SYNC", failure) }
            }
        }
        handleSync(nshView, "runtime.saveOutbound") { args, cb ->
            val json = reqStr(args, "json")
            syncIo.execute {
                try { OutboundStore.save(appContext, json); cb.resolve(null) }
                catch (failure: Exception) { cb.reject("SYNC", failure) }
            }
        }
        handleSync(nshView, "runtime.clearOutbound") { _, cb ->
            syncIo.execute {
                try { OutboundStore.clear(appContext); cb.resolve(null) }
                catch (failure: Exception) { cb.reject("SYNC", failure) }
            }
        }
        handleSync(nshView, "runtime.secureRandomB64") { args, cb ->
            val count = num(args, "count", 32.0)
            syncIo.execute {
                try {
                    val n = count.toInt().coerceIn(1, 1024)
                    val bytes = ByteArray(n)
                    SecureRandom().nextBytes(bytes)
                    cb.resolve(
                        Base64.encodeToString(
                            bytes,
                            Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING,
                        )
                    )
                } catch (failure: Exception) {
                    cb.reject("SYNC", failure)
                }
            }
        }
        handlePost(nshView, "runtime.setSyncLoginCapture") { args ->
            GeckoSessionRegistry.setSyncLoginCapture(bool(args, "enabled"), str(args, "tabId"))
        }
    }
}
