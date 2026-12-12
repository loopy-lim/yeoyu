package dev.browser
import android.content.ClipData
import android.content.ClipboardManager
import android.os.Build
import android.view.HapticFeedbackConstants
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

/** Platform storage and configuration only; all snapshot validation/mutation remains in Rust. */
class BrowserModule(context:ReactApplicationContext):ReactContextBaseJavaModule(context) {
 override fun getName()="BrowserRuntime"
 @ReactMethod fun getDeviceLanguage(promise:Promise) {
  promise.resolve(Locale.getDefault().toLanguageTag())
 }
 @ReactMethod fun setAppLanguage(language:String) {
  BrowserAppStrings.setLanguage(language)
 }
 override fun initialize() {
  GeckoSessionRegistry.emit={name,payload -> if(reactApplicationContext.hasActiveReactInstance())
   reactApplicationContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(name,payload)}
  GeckoSessionRegistry.activityProvider={ reactApplicationContext.currentActivity }
  PendingExternalLinks.initialize(reactApplicationContext)
  DownloadCoordinator.initialize(reactApplicationContext)
 }
 private fun <T> complete(promise:Promise, result:Result<T>) {
  result.fold({ promise.resolve(if(it is Unit) null else it) }, { promise.reject("BROWSER",it) })
 }
 private fun onUi(promise:Promise, operation:()->Unit) {
  UiThreadUtil.runOnUiThread {
   try { operation() } catch(failure:Exception) { promise.reject("BROWSER",failure) }
  }
 }
 private fun requireUiActivity(): android.app.Activity =
  reactApplicationContext.currentActivity?.takeUnless { it.isFinishing || it.isDestroyed }
   ?: throw IllegalStateException("No active browser window")
 private fun pictureInPicture(): BrowserPictureInPicture =
  (reactApplicationContext.currentActivity as? com.workspacebrowser.MainActivity)?.browserPip
   ?: com.workspacebrowser.MainActivity.current?.browserPip
   ?: throw IllegalStateException("No active browser window")
 @ReactMethod fun getPictureInPictureState(promise:Promise) = onUi(promise) {
  promise.resolve(pictureInPicture().status())
 }
 @ReactMethod fun prepareSpaceTransition(previousTabId:String?,nextTabId:String?,promise:Promise) = onUi(promise) {
  SpaceTransitionCover.prepare(reactApplicationContext.currentActivity,previousTabId,nextTabId) { promise.resolve(null) }
 }
 @ReactMethod fun prepareColdSpaceTransition(previousTabId:String,nextTabId:String,nextUrl:String,promise:Promise) = onUi(promise) {
  SpaceTransitionCover.prepareCold(reactApplicationContext.currentActivity,previousTabId,nextTabId,nextUrl) { promise.resolve(null) }
 }
 @ReactMethod fun prepareTabTransition(previousTabId:String?,nextTabId:String?,nextVisibleTabIdsJson:String?,promise:Promise) = onUi(promise) {
  ExternalPictureInPicture.prepare(previousTabId,nextTabId,nextVisibleTabIdsJson) { promise.resolve(null) }
 }
 @ReactMethod fun configureExternalPictureInPicture(enabled:Boolean,visibleTabIdsJson:String,blocked:Boolean) {
  UiThreadUtil.runOnUiThread { ExternalPictureInPicture.configure(enabled,visibleTabIdsJson,blocked) }
 }
 @ReactMethod fun getExternalPictureInPictureState(promise:Promise) = onUi(promise) {
  promise.resolve(ExternalPictureInPicture.status())
 }
 @ReactMethod fun acknowledgeExternalPictureInPictureReturn(token:Double) {
  UiThreadUtil.runOnUiThread { ExternalPictureInPicture.acknowledge(token) }
 }
 @ReactMethod fun configurePictureInPicture(enabled:Boolean,tabId:String?,blocked:Boolean) {
  UiThreadUtil.runOnUiThread {
   (reactApplicationContext.currentActivity as? com.workspacebrowser.MainActivity)
    ?.browserPip?.configure(enabled,tabId,blocked)
  }
 }
 @ReactMethod fun enterPictureInPicture(promise:Promise) = onUi(promise) {
  promise.resolve(pictureInPicture().enter())
 }
 @ReactMethod fun openPictureInPictureSettings(promise:Promise) = onUi(promise) {
  pictureInPicture().openSettings()
  promise.resolve(null)
 }
 @ReactMethod fun goHome(promise:Promise) = onUi(promise) {
  val activity=reactApplicationContext.currentActivity as? com.workspacebrowser.MainActivity
   ?: throw IllegalStateException("No active browser window")
  activity.goHome()
  promise.resolve(null)
 }
 @ReactMethod fun minimizeToCaller(promise:Promise) = onUi(promise) {
  val activity = reactApplicationContext.currentActivity
  if (activity != null) {
   val moved = activity.moveTaskToBack(true)
   promise.resolve(moved)
  } else {
   promise.resolve(false)
  }
 }
 @ReactMethod fun setWindowTranslucent(translucent:Boolean, promise:Promise) = onUi(promise) {
  val activity = reactApplicationContext.currentActivity as? com.workspacebrowser.MainActivity
  if (activity != null) {
   val window = activity.window
   if (translucent) {
    window.setBackgroundDrawable(android.graphics.drawable.ColorDrawable(android.graphics.Color.TRANSPARENT))
   } else {
    BrowserAppearance.refreshSystemBars(activity)
   }
   promise.resolve(true)
  } else {
   promise.resolve(false)
  }
 }
 @ReactMethod fun exitContentFullscreen(id:String) {
  UiThreadUtil.runOnUiThread { GeckoSessionRegistry.exitContentFullscreen(id) }
 }
 @ReactMethod fun initializeBrowserTools(promise:Promise) = onUi(promise) {
  GeckoSessionRegistry.initializeTools(reactApplicationContext) { complete(promise,it) }
 }
 @ReactMethod fun configureBrowserTools(json:String,promise:Promise) = onUi(promise) {
  GeckoSessionRegistry.configureTools(reactApplicationContext,json) { complete(promise,it) }
 }
 @ReactMethod fun getBrowserDiagnostics(promise:Promise) = onUi(promise) {
  promise.resolve(GeckoSessionRegistry.diagnostics())
 }
 @ReactMethod fun clearBrowserData(host:String?,category:String,promise:Promise) = onUi(promise) {
  BrowserWebNotifications.dismissAll()
  GeckoSessionRegistry.clearBrowsingData(reactApplicationContext,host,category) { complete(promise,it) }
 }
 @ReactMethod fun releaseInactiveTabs(promise:Promise) = onUi(promise) {
  GeckoSessionRegistry.releaseInactive { complete(promise,it) }
 }
 @ReactMethod fun retryTab(id:String,promise:Promise) = onUi(promise) {
  GeckoSessionRegistry.retry(reactApplicationContext,id) { complete(promise,it) }
 }
 @ReactMethod fun pendingExternalLinks(promise:Promise) {
  try { promise.resolve(PendingExternalLinks.pendingJson()) } catch(failure:Exception) { promise.reject("EXTERNAL_LINK",failure) }
 }
 @ReactMethod fun pendingShortcutCommands(promise:Promise) {
  try { promise.resolve(PendingShortcuts.drainJson()) } catch(failure:Exception) { promise.reject("SHORTCUT",failure) }
 }
 /** OS-level windows (tablet free-form). tabId=null opens a fresh tab window. */
 @ReactMethod fun openInNewWindow(tabId:String?,promise:Promise) = onUi(promise) {
  val activity=requireUiActivity()
  if(!BrowserWindowCoordinator.launch(activity,tabId?.takeIf{it.isNotBlank()})) promise.reject("WINDOW","A new window could not be opened") else promise.resolve(null)
 }
 @ReactMethod fun bindWindowTab(tabId:String,promise:Promise) = onUi(promise) {
  val activity=reactApplicationContext.currentActivity
  if(activity != null) BrowserWindowCoordinator.bind(activity,tabId)
  promise.resolve(null)
 }
 @ReactMethod fun windowMissionFor(windowId:String,promise:Promise) = onUi(promise) {
  val mission=BrowserWindowCoordinator.missionFor(windowId)
  if(mission == null) promise.reject("WINDOW","The browser window is closed") else promise.resolve(mission)
 }
 @ReactMethod fun bindWindowTabFor(windowId:String,tabId:String,promise:Promise) = onUi(promise) {
  if(!BrowserWindowCoordinator.bindFor(windowId,tabId))
   promise.reject("WINDOW","The browser window is closed or the tab belongs to another window")
  else promise.resolve(null)
 }
 @ReactMethod fun visibleWindowPreview(windowId:String, tabId:String, promise:Promise) = onUi(promise) {
  val bound = BrowserWindowCoordinator.missionFor(windowId) ?: error("Window closed")
  val entry = GeckoSessionRegistry.entry(tabId)
  val owner = entry?.owner
  if (bound == tabId || owner == null || !owner.isShown || !owner.isAttachedToWindow) {
   promise.resolve(null); return@onUi
  }
  val current = GeckoSessionRegistry.entry(bound)
  require(!entry.privateSession && current != null && !current.privateSession && current.session.settings.contextId == entry.session.settings.contextId)
  val generation = entry.documentGeneration
  owner.gecko.capturePixels().accept({ bitmap ->
   if (bitmap == null || BrowserWindowCoordinator.missionFor(windowId) != bound || GeckoSessionRegistry.entry(bound) !== current || GeckoSessionRegistry.entry(tabId) !== entry || entry.owner !== owner || entry.documentGeneration != generation) {
    promise.reject("WINDOW", "Preview expired"); return@accept
   }
   runCatching {
    val scale = minOf(1.0, 640.0 / maxOf(bitmap.width, bitmap.height))
    val thumb = android.graphics.Bitmap.createScaledBitmap(bitmap, maxOf(1,(bitmap.width*scale).toInt()), maxOf(1,(bitmap.height*scale).toInt()), true)
    val bytes = java.io.ByteArrayOutputStream()
    check(thumb.compress(android.graphics.Bitmap.CompressFormat.JPEG, 70, bytes))
    "data:image/jpeg;base64," + android.util.Base64.encodeToString(bytes.toByteArray(), android.util.Base64.NO_WRAP)
   }.onSuccess { promise.resolve(it) }.onFailure { promise.reject("WINDOW", "Could not read preview", it) }
  }, { promise.reject("WINDOW", "Could not read preview", it) })
 }
 @ReactMethod fun closeWindowFor(windowId:String,promise:Promise) = onUi(promise) {
  if(!BrowserWindowCoordinator.closeFor(windowId)) promise.reject("WINDOW","The browser window is closed")
  else promise.resolve(null)
 }
 @ReactMethod fun closeWindowForTab(tabId:String,promise:Promise) = onUi(promise) {
  promise.resolve(BrowserWindowCoordinator.closeForTab(tabId))
 }
 @ReactMethod fun closeWindow(promise:Promise) = onUi(promise) {
  reactApplicationContext.currentActivity?.finish()
  promise.resolve(null)
 }
 @ReactMethod fun getInputViewport(scope:String,promise:Promise) = onUi(promise) {
  promise.resolve(BrowserInputViewport.snapshot(scope).json())
 }
 @ReactMethod fun windowTabs(promise:Promise) {
  try { promise.resolve(BrowserWindowCoordinator.tabsJson()) } catch(failure:Exception) { promise.reject("WINDOW",failure) }
 }
 @ReactMethod fun configureWindowPermissionPrompt(tabId:String,enabled:Boolean) {
  UiThreadUtil.runOnUiThread { BrowserWindowCoordinator.setPermissionPrompt(tabId,enabled) }
 }
 @ReactMethod fun windowMission(promise:Promise) {
  val activity=reactApplicationContext.currentActivity
  promise.resolve(activity?.let{BrowserWindowCoordinator.missionOf(it)})
 }
 @ReactMethod fun acknowledgeExternalLink(id:String,promise:Promise) {
  try { PendingExternalLinks.acknowledge(id); promise.resolve(null) } catch(failure:Exception) { promise.reject("EXTERNAL_LINK",failure) }
 }
 @ReactMethod fun rejectExternalLink(id:String,promise:Promise) {
  try { PendingExternalLinks.reject(id); promise.resolve(null) } catch(failure:Exception) { promise.reject("EXTERNAL_LINK",failure) }
 }
 @ReactMethod fun getDefaultBrowserStatus(promise:Promise) {
  try { promise.resolve(DefaultBrowserCoordinator.status(reactApplicationContext)) } catch(failure:Exception) { promise.reject("BROWSER_ROLE",failure) }
 }
 @ReactMethod fun requestDefaultBrowser(promise:Promise) = onUi(promise) {
  val activity=requireUiActivity()
  DefaultBrowserCoordinator.request(activity) { promise.resolve(it) }
 }
 @ReactMethod fun setAppearance(mode:String,resolvedMode:String,chromeColor:String,promise:Promise) = onUi(promise) {
  BrowserAppearance.apply(reactApplicationContext.currentActivity as? androidx.appcompat.app.AppCompatActivity,mode,resolvedMode,chromeColor)
  promise.resolve(null)
 }
 @ReactMethod fun getDownloadHistoryStatus(promise:Promise) {
  try { promise.resolve(DownloadCoordinator.historyStatus(reactApplicationContext)) } catch(failure:Exception) { promise.reject("DOWNLOAD_HISTORY",failure) }
 }
 @ReactMethod fun recoverDownloadHistory(promise:Promise) {
  try { promise.resolve(DownloadCoordinator.recoverHistory(reactApplicationContext)) } catch(failure:Exception) { promise.reject("DOWNLOAD_HISTORY",failure) }
 }
 @ReactMethod fun listDownloads(promise:Promise) {
  try { promise.resolve(DownloadCoordinator.list(reactApplicationContext)) } catch(failure:Exception) { promise.reject("DOWNLOAD",failure) }
 }
 @ReactMethod fun cancelDownload(id:String,promise:Promise) {
  try { promise.resolve(DownloadCoordinator.cancel(id)) } catch(failure:Exception) { promise.reject("DOWNLOAD",failure) }
 }
 @ReactMethod fun openDownload(id:String,promise:Promise) {
  try {
   val activity=reactApplicationContext.currentActivity ?: throw IllegalStateException("No active browser window")
   DownloadCoordinator.open(activity,id)
   promise.resolve(null)
  } catch(failure:Exception) { promise.reject("DOWNLOAD",failure) }
 }
 @ReactMethod fun shareUrl(url:String,promise:Promise) = onUi(promise) {
  val activity=requireUiActivity()
  ExternalNavigationCoordinator.share(activity,url)
  promise.resolve(null)
 }
 @ReactMethod fun capturePagePdf(tabId:String,promise:Promise) {
  try {
   GeckoSessionRegistry.capturePagePdf(tabId) { path,failure ->
    if(failure!=null) promise.reject("CAPTURE",failure) else promise.resolve(path)
   }
  } catch(failure:Exception) { promise.reject("CAPTURE",failure) }
 }
 @ReactMethod fun sharePagePdf(path:String,promise:Promise) = onUi(promise) {
  val activity=requireUiActivity()
  val file=java.io.File(path)
  if(!file.isFile) throw java.io.IOException("The captured page is unavailable")
  val content=androidx.core.content.FileProvider.getUriForFile(activity,"${activity.packageName}.downloads",file)
  val intent=android.content.Intent(android.content.Intent.ACTION_SEND)
   .setType("application/pdf")
   .putExtra(android.content.Intent.EXTRA_STREAM,content)
   .addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)
   .apply { clipData=ClipData.newRawUri("Captured page",content) }
  activity.startActivity(android.content.Intent.createChooser(intent,"Share page"))
  promise.resolve(null)
 }
 @ReactMethod fun consumeContentContext(requestId:String,target:String,promise:Promise) = onUi(promise) {
  promise.resolve(ExternalNavigationCoordinator.consumeContext(requestId,target))
 }
 @ReactMethod fun downloadUrl(tabId:String,url:String,promise:Promise) {
  try {
   GeckoSessionRegistry.downloadUrl(tabId,url) { failure ->
    if(failure!=null) promise.reject("DOWNLOAD",failure) else promise.resolve(null)
   }
  } catch(failure:Exception) { promise.reject("DOWNLOAD",failure) }
 }
 @ReactMethod fun addListener(name:String) {}
 @ReactMethod fun removeListeners(count:Double) {}
 @ReactMethod fun setAddressInputActive(enabled:Boolean) {
  UiThreadUtil.runOnUiThread {
   InputRouter.engine.addressInputActive=enabled && reactApplicationContext.currentActivity?.hasWindowFocus()==true
  }
 }
 /** Keyboard-invoked editors open with showSoftInputOnFocus=false, which skips
  *  the IME start request; without a live session hardware Korean composition
  *  has no target. Ask the IME explicitly — hardware-mode IMEs keep their view
  *  hidden while composing, so this does not pop the soft keyboard. */
 @ReactMethod fun ensureAddressImeSession() {
  UiThreadUtil.runOnUiThread {
   val activity=reactApplicationContext.currentActivity ?: return@runOnUiThread
   if(!activity.hasWindowFocus()) return@runOnUiThread
   if(activity.resources.configuration.keyboard == android.content.res.Configuration.KEYBOARD_NOKEYS) return@runOnUiThread
   val view=activity.currentFocus ?: return@runOnUiThread
   val imm=activity.getSystemService(android.content.Context.INPUT_METHOD_SERVICE) as? android.view.inputmethod.InputMethodManager ?: return@runOnUiThread
   imm.showSoftInput(view, android.view.inputmethod.InputMethodManager.SHOW_IMPLICIT)
  }
 }
 @ReactMethod fun setChromeModalActive(enabled:Boolean) {
  UiThreadUtil.runOnUiThread {
   InputRouter.engine.chromeModalActive=enabled && reactApplicationContext.currentActivity?.hasWindowFocus()==true
  }
 }
 @ReactMethod fun configureKeys(json:String) {
  val list=JSONArray(json)
  val bindings=(0 until list.length()).map { val v=list.getJSONObject(it)
   KeyBinding(v.getString("key"),v.optBoolean("meta"),v.optBoolean("ctrl"),v.optBoolean("alt"),v.optBoolean("shift"),v.getString("command")) }
  UiThreadUtil.runOnUiThread { InputRouter.engine.bindings=bindings }
 }
 /** Tab payloads carry {id, private}; the registry keeps both the live id set
  *  and each tab's browsing mode so sessions adopt the right engine profile. */
 @ReactMethod fun setTabMetadataCount(count:Int) {
  UiThreadUtil.runOnUiThread { GeckoSessionRegistry.setTabMetadataCount(count) }
 }
 @ReactMethod fun reconcileTabs(payload:ReadableArray, workspaces:ReadableArray) {
  val storage=reactApplicationContext.getSharedPreferences("gecko-space-contexts", android.content.Context.MODE_PRIVATE)
  val ids=(0 until workspaces.size()).mapNotNull { workspaces.getString(it) }.toSet()
  val known = storage.getStringSet("known", emptySet()).orEmpty()
  val multipleContexts=storage.getBoolean("multiple",false) || (known + ids).size > 1
  if (!known.containsAll(ids)) check(storage.edit().putStringSet("known",known + ids).putBoolean("multiple",multipleContexts).commit())
  val firstAdmission = currentSpaceKeys == null
  currentSpaceKeys = ids
  if (firstAdmission && !ids.containsAll(known)) requestRetiredSpaceClears(known - ids)
  val keep=HashSet<String>(); val privateIds=HashSet<String>(); val spaces=HashMap<String,String>(); val automaticPreviewIds=HashSet<String>(); val panelIds=HashSet<String>()
  val routePolicies = mutableMapOf<String,String>()
  for(i in 0 until payload.size()) {
   if(payload.getType(i) != com.facebook.react.bridge.ReadableType.Map) continue
   val v=payload.getMap(i) ?: continue
   val id=v.getString("id") ?: continue
   val space=v.getString("spaceKey")?.takeIf { it.isNotBlank() } ?: continue
   if (space !in ids) continue
   if(v.hasKey("routePolicy")) v.getString("routePolicy")?.let { routePolicies[id] = it }
   spaces[id]=space
   keep.add(id)
   if(v.hasKey("panel") && v.getBoolean("panel")) panelIds.add(id)
   if(v.getBoolean("private")) privateIds.add(id)
   else if(v.hasKey("automaticPreview") && v.getBoolean("automaticPreview")) automaticPreviewIds.add(id)
  }
  UiThreadUtil.runOnUiThread {
   BrowserLinkPreview.reconcile(automaticPreviewIds,panelIds,routePolicies)
   GeckoSessionRegistry.reconcile(keep, privateIds, spaces, multipleContexts)
  }
 }
 @ReactMethod fun refreshMedia() {UiThreadUtil.runOnUiThread {GeckoSessionRegistry.allMedia()}}
 @ReactMethod fun loadTabUrl(id:String,url:String) {
  UiThreadUtil.runOnUiThread { GeckoSessionRegistry.load(reactApplicationContext,id,url) }
 }
 @ReactMethod fun resolveNewSession(requestId:Int,tabId:String,isPrivate:Boolean,promise:Promise) {
  UiThreadUtil.runOnUiThread {
   GeckoSessionRegistry.resolveNewSession(reactApplicationContext,requestId,tabId,isPrivate) { error ->
    if(error == null) promise.resolve(null) else promise.reject("POPUP",error)
   }
  }
 }
 @ReactMethod fun cancelNewSession(requestId:Int) {
  UiThreadUtil.runOnUiThread { GeckoSessionRegistry.cancelNewSession(requestId) }
 }
 @ReactMethod fun pauseMedia(id:String) {UiThreadUtil.runOnUiThread {GeckoSessionRegistry.pause(id)}}
 @ReactMethod fun readSnapshot(promise:Promise) {
  promise.resolve(reactApplicationContext.getSharedPreferences("browser",0).getString("snapshot",null))
 }
 private var currentSpaceKeys: Set<String>? = null
 private val requestedSpaceClears = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()
 private fun requestRetiredSpaceClears(retired: Set<String>) {
  val prefs=reactApplicationContext.getSharedPreferences("browser",0)
  val removable = removableSpaceContexts(retired, prefs.getString("snapshot", null), prefs.getString("snapshot.lastGood", null))
  for (key in removable) if (requestedSpaceClears.add(key)) UiThreadUtil.runOnUiThread {
   runCatching { GeckoSessionRegistry.clearSpaceContext(reactApplicationContext, key) }
    .onFailure { requestedSpaceClears.remove(key) }
  }
 }
 @ReactMethod fun saveSnapshot(json:String,promise:Promise) {
  val containers = reactApplicationContext.getSharedPreferences("gecko-space-contexts",0)
  val known = containers.getStringSet("known",emptySet()).orEmpty().toSet()
  val retired = currentSpaceKeys?.let { known - it - requestedSpaceClears }.orEmpty()
  val prefs=reactApplicationContext.getSharedPreferences("browser",0)
  try {
   SnapshotPersistence({ key -> prefs.getString(key,null) }) { changes ->
    val edit=prefs.edit()
    changes.forEach { (key,value) -> if(value==null) edit.remove(key) else edit.putString(key,value) }
    if (retired.isEmpty()) { edit.apply(); true } else edit.commit()
   }.save(json)
   if (retired.isNotEmpty()) requestRetiredSpaceClears(retired)
   promise.resolve(null)
  } catch(_:Exception) { promise.reject("STORAGE","Snapshot write failed; previous data has been retained") }
 }
 @ReactMethod fun readLastGoodSnapshot(promise:Promise) {
  promise.resolve(reactApplicationContext.getSharedPreferences("browser",0).getString("snapshot.lastGood",null))
 }
 /** Preserves a damaged snapshot under a timestamped key before any
  *  recovery path can overwrite it with defaults. */
 @ReactMethod fun quarantineSnapshot(json:String,promise:Promise) {
  val prefs=reactApplicationContext.getSharedPreferences("browser",0)
  val edit=prefs.edit().putString("snapshot.corrupt-"+System.currentTimeMillis(),json)
  // Move the corrupt main value into quarantine in the same transaction.
  // The next restored save must not rotate these bad bytes over lastGood.
  if(prefs.getString("snapshot",null)==json) edit.remove("snapshot")
  if(edit.commit())promise.resolve(null)
  else promise.reject("STORAGE","Snapshot quarantine failed")
 }
 @ReactMethod fun readUiPreferences(promise:Promise) {
  promise.resolve(reactApplicationContext.getSharedPreferences("browser-ui",0).getString("preferences",null))
 }
 @ReactMethod fun saveUiPreferences(json:String,promise:Promise) {
  // apply(), like the snapshot path: small writes must not block the bridge queue.
  reactApplicationContext.getSharedPreferences("browser-ui",0).edit().putString("preferences",json).apply()
  promise.resolve(null)
 }
 @ReactMethod fun setFullscreen(enabled:Boolean) {
  UiThreadUtil.runOnUiThread {
   (reactApplicationContext.currentActivity as? com.workspacebrowser.MainActivity)?.setBrowserFullscreen(enabled)
  }
 }
 @ReactMethod fun readFavicon(host:String,promise:Promise) {
  promise.resolve(reactApplicationContext.getSharedPreferences("browser-favicons",0).getString(host,null))
 }
 @ReactMethod fun saveFavicon(host:String,data:String,promise:Promise) {
  reactApplicationContext.getSharedPreferences("browser-favicons",0).edit().putString(host,data).apply()
  promise.resolve(null)
 }
 @ReactMethod fun clearFavicon(host:String) {
  reactApplicationContext.getSharedPreferences("browser-favicons",0).edit().remove(host).apply()
 }
 @ReactMethod fun findInPage(id:String,text:String,backward:Boolean) {
  UiThreadUtil.runOnUiThread {GeckoSessionRegistry.find(id,text,backward)}
 }
 @ReactMethod fun findClose(id:String) {UiThreadUtil.runOnUiThread {GeckoSessionRegistry.findClear(id)}}
 @ReactMethod fun zoom(id:String,direction:String) {UiThreadUtil.runOnUiThread {GeckoSessionRegistry.zoom(id,direction)}}
 @ReactMethod fun setReaderMode(tabId:String,enabled:Boolean,promise:Promise) = onUi(promise) {
  BrowserReaderMode.setReaderMode(tabId,enabled) { complete(promise,it) }
 }
 @ReactMethod fun translatePage(tabId:String, target:String, promise:Promise) = onUi(promise) {
  val entry = requireNotNull(GeckoSessionRegistry.entry(tabId))
  val api = requireNotNull(entry.session.sessionTranslation)
  val result = if (target.isEmpty()) api.restoreOriginalPage() else {
   require(target in setOf("en", "ko"))
   val source = requireNotNull(entry.translationSource)
   require(!source.substringBefore('-').equals(target, ignoreCase = true))
   api.translate(source, target, org.mozilla.geckoview.TranslationsController.SessionTranslation.TranslationOptions.Builder().downloadModel(true).build())
  }
  result.accept({ promise.resolve(null) }, { error -> promise.reject("E_TRANSLATE", "Translation unavailable", error) })
 }
 @ReactMethod fun configureReaderStyle(json:String) {
  UiThreadUtil.runOnUiThread { BrowserReaderMode.configureStyle(json) }
 }
 @ReactMethod fun copyToClipboard(text:String) {
  reactApplicationContext.getSystemService(ClipboardManager::class.java)
   .setPrimaryClip(ClipData.newPlainText("URL",text))
 }
 /** "tick" for tab switches, "click" for favorites/spaces. Uses the view
  *  haptic feedback path: no VIBRATE permission needed, and it no-ops when
  *  the user disabled haptics system-wide. */
 @ReactMethod fun haptic(kind:String) {
  UiThreadUtil.runOnUiThread {
   val view=reactApplicationContext.currentActivity?.window?.decorView ?: return@runOnUiThread
   val constant=if(kind == "click")
    if(Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY
   else HapticFeedbackConstants.CLOCK_TICK
   try { view.performHapticFeedback(constant) } catch (_:Exception) {}
  }
 }
 /** Host→css list (already filtered to enabled entries by JS) for boost injection. */
 @ReactMethod fun setBoosts(json:String) {
  val list=JSONArray(json)
  val map=(0 until list.length()).mapNotNull { val v=list.getJSONObject(it)
   val host=v.getString("host").lowercase()
   if(host.isEmpty()) null else host to v.getString("css") }.toMap()
  UiThreadUtil.runOnUiThread { GeckoSessionRegistry.setBoosts(map) }
 }
 /** Per-site permission rules from JS: [{origin, kind, allow}]. Requests
  *  without a stored rule are surfaced to the user by GeckoSessionRegistry. */
 @ReactMethod fun setSitePermissionRules(json:String) {
  val list=JSONArray(json)
  val rules=(0 until list.length()).mapNotNull { val v=list.getJSONObject(it)
   val origin=v.optString("origin"); val kind=v.optString("kind")
   if(origin.isEmpty() || kind.isEmpty()) null
   else GeckoSessionRegistry.SitePermissionRule(origin,kind,v.getBoolean("allow")) }
  UiThreadUtil.runOnUiThread { GeckoSessionRegistry.setSitePermissionRules(rules) }
 }
 /** Resolves a pending permission request raised via BrowserPermissionRequest. */
 @ReactMethod fun resolvePermission(requestId:Int, allow:Boolean, rememberDenial:Boolean) {
  UiThreadUtil.runOnUiThread { GeckoSessionRegistry.resolvePermission(requestId,allow,rememberDenial) }
 }
 /** Freezes the tab's last composited frame over the surface so focus
  *  transitions to chrome inputs don't blink the page. */
 @ReactMethod fun captureRendering(id:String) {
  UiThreadUtil.runOnUiThread { GeckoSessionRegistry.captureForTransition(id) }
 }
 /** Resolves true when the Android runtime permission is (now) held; false on denial.
  *  Known policy-only kinds and pre-33 notifications need no runtime grant. */
 @ReactMethod fun requestAndroidPermission(kind:String,promise:Promise) {
  val wanted=when(kind) {
   "camera"->arrayOf(android.Manifest.permission.CAMERA)
   "microphone"->arrayOf(android.Manifest.permission.RECORD_AUDIO)
   "geolocation"->arrayOf(android.Manifest.permission.ACCESS_FINE_LOCATION,android.Manifest.permission.ACCESS_COARSE_LOCATION)
   "notifications"->if(Build.VERSION.SDK_INT >= 33) arrayOf(android.Manifest.permission.POST_NOTIFICATIONS) else emptyArray()
   else->{ promise.resolve(false); return }
  }
  if(wanted.isEmpty()) { promise.resolve(true); return }
  if(requestedAndroidPermissionsHeld(wanted) { androidx.core.content.ContextCompat.checkSelfPermission(reactApplicationContext,it) == android.content.pm.PackageManager.PERMISSION_GRANTED }) {
   promise.resolve(true); return
  }
  val activity=reactApplicationContext.currentActivity
  if(activity == null) { promise.resolve(false); return }
  UiThreadUtil.runOnUiThread { PermissionCoordinator.request(activity,wanted,promise) }
 }
 @ReactMethod fun readHistory(promise:Promise) {
  promise.resolve(reactApplicationContext.getSharedPreferences("browser-history",0).getString("entries",null))
 }
 @ReactMethod fun saveHistory(json:String,promise:Promise) {
  reactApplicationContext.getSharedPreferences("browser-history",0).edit().putString("entries",json).apply()
  promise.resolve(null)
 }
 @ReactMethod fun getAndroidPermissionStatus(promise:Promise) {
  fun held(permission:String)=androidx.core.content.ContextCompat.checkSelfPermission(reactApplicationContext,permission)==android.content.pm.PackageManager.PERMISSION_GRANTED
  promise.resolve(JSONObject().apply {
   put("camera",if(held(android.Manifest.permission.CAMERA)) "allowed" else "not-allowed")
   put("microphone",if(held(android.Manifest.permission.RECORD_AUDIO)) "allowed" else "not-allowed")
   put("geolocation",when { held(android.Manifest.permission.ACCESS_FINE_LOCATION)->"allowed"; held(android.Manifest.permission.ACCESS_COARSE_LOCATION)->"approximate"; else->"not-allowed" })
   put("notifications",if(androidx.core.app.NotificationManagerCompat.from(reactApplicationContext).areNotificationsEnabled()) "allowed" else "not-allowed")
  }.toString())
 }
 @ReactMethod fun openAndroidPermissionSettings(promise:Promise) = onUi(promise) {
  val activity=requireUiActivity()
  activity.startActivity(android.content.Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,android.net.Uri.parse("package:${reactApplicationContext.packageName}")))
  promise.resolve(null)
 }
 @ReactMethod fun resetSitePermission(origin:String?,kind:String?,promise:Promise) = onUi(promise) {
  BrowserPermissionRevocation.reset(GeckoSessionRegistry.extensionRuntime(reactApplicationContext),origin,kind) {
   if(it.isSuccess && (kind==null || kind=="notifications")) BrowserWebNotifications.dismissForOrigin(origin)
   complete(promise,it)
  }
 }
 @ReactMethod fun readSitePermissions(promise:Promise) {
  promise.resolve(reactApplicationContext.getSharedPreferences("browser-site-permissions",0).getString("rules",null))
 }
 @ReactMethod fun saveSitePermissions(json:String,promise:Promise) {
  reactApplicationContext.getSharedPreferences("browser-site-permissions",0).edit().putString("rules",json).apply()
  promise.resolve(null)
 }
 // ---- Firefox Sync (receive-only Phase 1) ----
 /** All sync storage/network runs off the RN bridge queue; these payloads are
  *  tiny (credentials) or large (bookmark tree), never latency-sensitive. */
 private val syncIo=java.util.concurrent.Executors.newSingleThreadExecutor { job ->
  Thread(job,"yeoyu-sync-store").apply { isDaemon=true } }
 /** Gecko-stack HTTP for the sync protocol; see GeckoSessionRegistry.syncFetch. */
 @ReactMethod fun httpRequest(requestJson:String,promise:Promise) = onUi(promise) {
  GeckoSessionRegistry.syncFetch(reactApplicationContext,JSONObject(requestJson)) { complete(promise,it) }
 }
 @ReactMethod fun readSyncSecrets(promise:Promise) {
  syncIo.execute {
   try { promise.resolve(SyncSecretsStore.read(reactApplicationContext)) }
   catch(failure:Exception) { promise.reject("SYNC",failure) }
  }
 }
 @ReactMethod fun saveSyncSecrets(json:String,promise:Promise) {
  syncIo.execute {
   try { SyncSecretsStore.save(reactApplicationContext,json); promise.resolve(null) }
   catch(failure:Exception) { promise.reject("SYNC",failure) }
  }
 }
 @ReactMethod fun clearSyncSecrets(promise:Promise) {
  syncIo.execute {
   try { SyncSecretsStore.clear(reactApplicationContext); promise.resolve(null) }
   catch(failure:Exception) { promise.reject("SYNC",failure) }
  }
 }
 @ReactMethod fun readSyncTree(promise:Promise) {
  syncIo.execute {
   try { promise.resolve(SyncTreeStore.read(reactApplicationContext)) }
   catch(failure:Exception) { promise.reject("SYNC",failure) }
  }
 }
 @ReactMethod fun saveSyncTree(json:String,promise:Promise) {
  syncIo.execute {
   try { SyncTreeStore.save(reactApplicationContext,json); promise.resolve(null) }
   catch(failure:Exception) { promise.reject("SYNC",failure) }
  }
 }
 @ReactMethod fun clearSyncTree(promise:Promise) {
  syncIo.execute {
   try { SyncTreeStore.clear(reactApplicationContext); promise.resolve(null) }
   catch(failure:Exception) { promise.reject("SYNC",failure) }
  }
 }
 @ReactMethod fun loadOutbound(promise:Promise) {
  syncIo.execute {
   try { promise.resolve(OutboundStore.read(reactApplicationContext)) }
   catch(failure:Exception) { promise.reject("SYNC",failure) }
  }
 }
 @ReactMethod fun saveOutbound(json:String,promise:Promise) {
  syncIo.execute {
   try { OutboundStore.save(reactApplicationContext,json); promise.resolve(null) }
   catch(failure:Exception) { promise.reject("SYNC",failure) }
  }
 }
 @ReactMethod fun clearOutbound(promise:Promise) {
  syncIo.execute {
   try { OutboundStore.clear(reactApplicationContext); promise.resolve(null) }
   catch(failure:Exception) { promise.reject("SYNC",failure) }
  }
 }
 /** URL-safe base64 (no padding) random bytes for OAuth state/PKCE/nonce. */
 @ReactMethod fun secureRandomB64(count:Double,promise:Promise) {
  syncIo.execute {
   try {
    val n=count.toInt().coerceIn(1,1024)
    val bytes=ByteArray(n); java.security.SecureRandom().nextBytes(bytes)
    promise.resolve(android.util.Base64.encodeToString(bytes,
     android.util.Base64.URL_SAFE or android.util.Base64.NO_WRAP or android.util.Base64.NO_PADDING))
   } catch(failure:Exception) { promise.reject("SYNC",failure) }
  }
 }
 /** Arms the FxA webchannel URN interception for the login tab's lifetime. */
 @ReactMethod fun setSyncLoginCapture(enabled:Boolean,tabId:String?) {
  UiThreadUtil.runOnUiThread { GeckoSessionRegistry.setSyncLoginCapture(enabled,tabId) }
 }
 override fun invalidate() {
  val retiringEmitter = GeckoSessionRegistry.emit
  UiThreadUtil.runOnUiThread {
   // Complete requests while their JS bridge still owns the registry. A
   // delayed cleanup must not tear down a replacement React instance.
   if (GeckoSessionRegistry.emit === retiringEmitter) {
    BrowserExtensionHost.closeUi()
    ExternalPictureInPicture.shutdown()
    InputRouter.engine.reset()
    GeckoSessionRegistry.cancelPendingRequests()
    GeckoSessionRegistry.dismissPrompts()
    CredentialActivityCoordinator.cancelAll()
    ExternalNavigationCoordinator.clearContextRequests()
    GeckoSessionRegistry.activityProvider=null
    GeckoSessionRegistry.emit=null
   }
  }
  super.invalidate()
 }
}
