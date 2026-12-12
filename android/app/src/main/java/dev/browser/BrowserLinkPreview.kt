package dev.browser

import org.json.JSONObject
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoRuntime
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.WebExtension
import java.util.IdentityHashMap

internal object BrowserLinkPreview {
    private const val ID = "link-preview@yeoyu"
    private const val APP = "yeoyu_preview"
    private class Binding(val id: String, val session: GeckoSession, val generation: () -> Long,
        val visible: () -> Boolean, val location: () -> String) {
        var peer: WebExtension.Port? = null
        var site: PreviewSite? = null
    }
    private val bindings = IdentityHashMap<GeckoSession, Binding>()
    private var automaticIds: Set<String> = emptySet()
    private var panelIds: Set<String> = emptySet()
    private var extension: WebExtension? = null

    fun initialize(runtime: GeckoRuntime): GeckoResult<Void> {
        val done = GeckoResult<Void>()
        runtime.webExtensionController.ensureBuiltIn("resource://android/assets/yeoyu-preview/", ID).accept({ ext ->
            if (ext != null && ext.isBuiltIn && ext.id == ID) {
                extension = ext
                bindings.values.forEach { attach(it, ext) }
            }
            done.complete(null)
        }, { done.complete(null) })
        return done
    }

    private var routePolicies: Map<String,String> = emptyMap()

    fun reconcile(ids: Set<String>, panels: Set<String>, routes: Map<String,String>) {
        if (automaticIds == ids && panelIds == panels && routePolicies == routes) return
        routePolicies = routes
        automaticIds = ids
        panelIds = panels
        refreshPolicies()
    }

    fun refreshPolicies() = bindings.values.forEach(::sendPolicy)

    private fun enabled(id: String) = id !in panelIds && !BrowserWindowCoordinator.ownsTab(id)

    internal data class Offer(val url: LinkAddress, val document: LinkAddress, val trigger: String) {
        fun admitted(routed: Boolean, automatic: Boolean, site: PreviewSite) = when (trigger) {
            "alt" -> true
            "route" -> routed
            "cross-site" -> automatic && !site.contains(url)
            else -> false
        }
    }

    internal fun offer(message: JSONObject, site: PreviewSite): Offer? {
        val url = LinkAddress.parse(message.optString("url")) ?: return null
        val document = LinkAddress.parse(message.optString("source")) ?: return null
        val trigger = message.optString("trigger")
        return if (site.contains(document) && trigger in setOf("alt", "cross-site", "route")) Offer(url, document, trigger) else null
    }

    internal fun sameDocument(location: String, document: LinkAddress) = LinkAddress.parse(location) == document

    internal fun policyMessage(site: PreviewSite, automatic: Boolean, enabled: Boolean, routesJson: String?) =
        JSONObject().put("type", "policy").put("automatic", automatic).put("enabled", enabled)
            .put("routesJson", routesJson ?: "[]").put("site", site.name).put("subdomains", site.subdomains)

    private fun sendPolicy(b: Binding) {
        val site = b.site ?: return
        runCatching { b.peer?.postMessage(policyMessage(site, b.id in automaticIds, enabled(b.id), routePolicies[b.id])) }
    }

    fun bind(id: String, session: GeckoSession, generation: () -> Long, visible: () -> Boolean, location: () -> String) {
        if (session.settings.usePrivateMode) return
        val b = Binding(id, session, generation, visible, location)
        bindings[session] = b
        extension?.let { attach(b, it) }
    }

    private fun attach(b: Binding, ext: WebExtension) {
        b.session.webExtensionController.setMessageDelegate(ext, object : WebExtension.MessageDelegate {
            override fun onConnect(port: WebExtension.Port) {
                val sender = port.sender
                val source = LinkAddress.parse(sender.url)
                val site = source?.let(PreviewSite::from)
                if (site == null || bindings[b.session] !== b || port.name != APP || sender.session !== b.session ||
                    !sender.isTopLevel || sender.webExtension.id != ID ||
                    sender.environmentType != WebExtension.MessageSender.ENV_TYPE_CONTENT_SCRIPT) {
                    runCatching { port.disconnect() }; return
                }
                navigationStarted(b.session)
                val generation = b.generation()
                b.peer = port
                b.site = site
                port.setDelegate(object : WebExtension.PortDelegate {
                    override fun onPortMessage(message: Any, p: WebExtension.Port) {
                        val offered = offer(message as? JSONObject ?: return, site) ?: return
                        fun live() = bindings[b.session] === b && b.peer === p && b.generation() == generation &&
                            enabled(b.id) && b.visible() && sameDocument(b.location(), offered.document) &&
                            offered.admitted(b.id in routePolicies, b.id in automaticIds, site)
                        if (live()) ExternalNavigationCoordinator.offerPreview(b.id, offered.url.toString(), offered.trigger, ::live)
                    }
                    override fun onDisconnect(p: WebExtension.Port) { if (b.peer === p) b.peer = null }
                })
                sendPolicy(b)
            }
        }, APP)
    }

    fun navigationStarted(session: GeckoSession) {
        val b = bindings[session] ?: return
        val old = b.peer
        b.peer = null
        old?.requestDocumentRetirement()
    }

    fun retire(session: GeckoSession) {
        navigationStarted(session)
        bindings.remove(session)
    }
}
