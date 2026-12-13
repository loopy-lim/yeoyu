package dev.browser

import android.view.View
import com.longbridge.nsh.NshComponent
import com.longbridge.nsh.NshComponentContext

/** Bridges Yeoyu's GeckoView-backed `BrowserSurfaceView` into NSH's `nativeComponent`. */
class BrowserSurfaceNshComponent(
    private val componentContext: NshComponentContext,
) : NshComponent {
    private val surface = BrowserSurfaceView(componentContext.context)
    private var pendingBind = false
    private val bindRunnable = Runnable {
        pendingBind = false
        surface.bind()
    }

    init {
        surface.eventSink = { eventName, payload ->
            val mapped = when (eventName) {
                "topNavigation" -> "navigation"
                "topFocused" -> "focused"
                "topRefresh" -> "refresh"
                "topEdgeNavigate" -> "edgeNavigate"
                else -> eventName
            }
            componentContext.emit(mapped, payload)
        }
    }

    override fun view(): View = surface

    private fun scheduleBind() {
        if (pendingBind) return
        pendingBind = true
        surface.post(bindRunnable)
    }

    override fun setProp(name: String, value: Any?) {
        when (name) {
            "tabId" -> {
                surface.tabId = (value as? String).orEmpty()
                scheduleBind()
            }
            "initialUrl" -> {
                surface.initialUrl = (value as? String) ?: "about:blank"
                scheduleBind()
            }
            "active" -> {
                if (value == true) surface.gecko.requestFocus()
            }
            "pullToRefreshDisabled" -> {
                surface.setPullToRefreshDisabled(value == true)
            }
            "canEdgeBack" -> {
                surface.setCanEdgeBack(value == true)
            }
            "canEdgeForward" -> {
                surface.setCanEdgeForward(value == true)
            }
            "edgeSwipeDisabled" -> {
                surface.setEdgeSwipeDisabled(value == true)
            }
            "refreshAccentColor" -> {
                surface.setRefreshColors(value as? String, null)
            }
            "refreshSurfaceColor" -> {
                surface.setRefreshColors(null, value as? String)
            }
        }
    }

    override fun command(name: String, args: Any?) {
        val map = args as? Map<*, *>
        when (name) {
            "loadUrl" -> {
                val url = (map?.get("url") as? String) ?: (args as? String)
                if (url != null) GeckoSessionRegistry.load(surface.context, surface.tabId, url)
            }
            "goBack" -> GeckoSessionRegistry.navigate(surface.context, surface.tabId, "back")
            "goForward" -> GeckoSessionRegistry.navigate(surface.context, surface.tabId, "forward")
            "reload" -> GeckoSessionRegistry.navigate(surface.context, surface.tabId, "reload")
            "stop" -> GeckoSessionRegistry.navigate(surface.context, surface.tabId, "stop")
            "focusContent" -> surface.gecko.requestFocus()
        }
    }

    override fun destroy() {
        surface.removeCallbacks(bindRunnable)
        pendingBind = false
        surface.eventSink = null
        surface.release()
    }
}
