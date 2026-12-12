package dev.browser

import android.app.Activity
import android.app.Application
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import com.longbridge.nsh.NshHostReply
import com.longbridge.nsh.NshView
import java.lang.ref.WeakReference
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.atomic.AtomicBoolean

typealias EventPayload = Map<String, Any?>

class EventMapBuilder {
    private val map = LinkedHashMap<String, Any?>()
    fun putString(key: String, value: String?) { map[key] = value }
    fun putInt(key: String, value: Int) { map[key] = value }
    fun putDouble(key: String, value: Double) { map[key] = value }
    fun putBoolean(key: String, value: Boolean) { map[key] = value }
    fun putNull(key: String) { map[key] = null }
    fun putMap(key: String, value: Map<String, Any?>?) { map[key] = value }
    fun putArray(key: String, value: List<Any?>?) { map[key] = value }
    fun build(): Map<String, Any?> = map
}

fun eventMap(block: EventMapBuilder.() -> Unit = {}): Map<String, Any?> =
    EventMapBuilder().apply(block).build()

interface HostCallback {
    fun resolve(value: Any?)
    fun reject(code: String, message: String? = null, error: Throwable? = null)
    fun reject(code: String, error: Throwable) = reject(code, error.message, error)
}

class ReplyHostCallback(private val reply: NshHostReply) : HostCallback {
    private val settled = AtomicBoolean(false)

    override fun resolve(value: Any?) {
        if (!settled.compareAndSet(false, true)) return
        if (reply.isPost) return
        reply.resolve(value)
    }

    override fun reject(code: String, message: String?, error: Throwable?) {
        if (!settled.compareAndSet(false, true)) return
        if (reply.isPost) return
        val detail = message?.takeIf { it.isNotBlank() }
            ?: error?.message?.takeIf { it.isNotBlank() }
            ?: code
        reply.reject("$code: $detail")
    }
}

object UiMain {
    private val handler = Handler(Looper.getMainLooper())

    fun run(block: () -> Unit) {
        if (Looper.myLooper() == Looper.getMainLooper()) block() else handler.post(block)
    }

    fun assertOnMain() {
        check(Looper.myLooper() == Looper.getMainLooper()) { "Expected main thread" }
    }
}

object NshEventBus {
    private val views = CopyOnWriteArraySet<NshView>()

    fun attach(view: NshView) {
        views.add(view)
    }

    fun detach(view: NshView) {
        views.remove(view)
    }

    fun emit(name: String, payload: EventPayload = emptyMap()) {
        for (view in views) {
            view.send(name, payload)
        }
    }
}

object ActiveActivityTracker : Application.ActivityLifecycleCallbacks {
    @Volatile
    private var resumed: WeakReference<Activity>? = null

    @Volatile
    private var lastStarted: WeakReference<Activity>? = null

    fun install(application: Application) {
        application.registerActivityLifecycleCallbacks(this)
    }

    fun current(): Activity? {
        resumed?.get()?.takeUnless { it.isFinishing || it.isDestroyed }?.let { return it }
        lastStarted?.get()?.takeUnless { it.isFinishing || it.isDestroyed }?.let { return it }
        return com.workspacebrowser.MainActivity.current?.takeUnless { it.isFinishing || it.isDestroyed }
    }

    override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {
        lastStarted = WeakReference(activity)
    }

    override fun onActivityStarted(activity: Activity) {
        lastStarted = WeakReference(activity)
    }

    override fun onActivityResumed(activity: Activity) {
        resumed = WeakReference(activity)
        lastStarted = WeakReference(activity)
    }

    override fun onActivityPaused(activity: Activity) {
        if (resumed?.get() === activity) resumed = null
    }

    override fun onActivityStopped(activity: Activity) {}
    override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}

    override fun onActivityDestroyed(activity: Activity) {
        if (resumed?.get() === activity) resumed = null
        if (lastStarted?.get() === activity) lastStarted = null
    }
}
