package dev.browser

import android.app.Application
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.gecko.util.GeckoBundle
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], manifest = Config.NONE, application = Application::class)
class LinkPreviewPolicyTest {
    private val site = PreviewSite("example.co.uk", true)
    private fun address(url: String) = LinkAddress.parse(url)!!
    private fun message(url: String, source: String = "https://a.example.co.uk/home", trigger: String = "route") =
        JSONObject().put("url", url).put("source", source).put("trigger", trigger)

    @Test fun routePolicySurvivesGeckoNativeMessaging() {
        val routes = """[["127.0.0.1",true],["*.example.com",false]]"""
        val message = BrowserLinkPreview.policyMessage(PreviewSite("localhost", false), false, true, routes)
        val received = GeckoBundle.fromJSONObject(message)
        assertEquals(routes, received.getString("routesJson"))
    }

    @Test fun pageAddressesKeepTheCharactersThePageParserLeavesRaw() {
        for (tail in listOf("pipe?q=one|two", "braces?q={one}", "hash#state={tab:1}", "seg[0]?k=1", "f#x#y", "f?q=a\\b", "f?a^b#`c", "a%7Eb?q=%2f"))
            assertEquals("https://b.example.co.uk/$tail", BrowserLinkPreview.offer(message("https://b.example.co.uk/$tail"), site)!!.url.toString())
        assertEquals("https://b.example.co.uk/x",
            BrowserLinkPreview.offer(message("https://b.example.co.uk/x", "https://a.example.co.uk/pipe?q=one|two"), site)!!.url.toString())
    }

    @Test fun liveDocumentIdentityCanonicalizesInternationalHostsNontransitionally() {
        fun same(live: String, page: String) = BrowserLinkPreview.sameDocument(live, address(page))
        assertTrue(same("http://한글.localhost:18573/ko", "http://xn--bj0bj06e.localhost:18573/ko"))
        assertTrue(same("http://bücher.localhost:18573/books", "http://xn--bcher-kva.localhost:18573/books"))
        assertTrue(same("http://faß.localhost:18573/sharp", "http://xn--fa-hia.localhost:18573/sharp"))
        assertFalse(same("http://fass.localhost:18573/sharp", "http://xn--fa-hia.localhost:18573/sharp"))
        assertFalse(same("http://faß.localhost:18573/sharp", "http://fass.localhost:18573/sharp"))
        assertTrue(same("http://xn--fa-hia.localhost.:18573/sharp", "http://xn--fa-hia.localhost.:18573/sharp"))
    }

    @Test fun liveDocumentIdentityKeepsSchemePortPathQueryAndFragmentExact() {
        val document = address("https://a.example.co.uk:8443/p?q=1#s")
        assertTrue(BrowserLinkPreview.sameDocument("https://a.example.co.uk:8443/p?q=1#s", document))
        assertTrue(BrowserLinkPreview.sameDocument("https://A.Example.CO.UK:08443/p?q=1#s", document))
        for (live in listOf("https://a.example.co.uk:8443/q?q=1#s", "https://a.example.co.uk:8443/p#s", "https://a.example.co.uk:8443/p?q=2#s",
            "https://a.example.co.uk:8443/p?q=1#t", "https://a.example.co.uk/p?q=1#s", "https://b.example.co.uk:8443/p?q=1#s",
            "http://a.example.co.uk:8443/p?q=1#s", "https://a.example.co.uk:8443/p%2Fq?q=1#s", "https://a.example.co.uk:8443/p?q=1",
            "about:blank", ""))
            assertFalse(live, BrowserLinkPreview.sameDocument(live, document))
    }

    @Test fun sameDocumentHistoryChangesRetireOffersForThePreviousLocation() {
        val ledger = ContentContextLedger()
        var location = "https://a.example.co.uk/home"
        val document = address(location)
        val request = ledger.offer("https://elsewhere.net/", null, 100) { BrowserLinkPreview.sameDocument(location, document) }
        assertEquals("https://elsewhere.net/", ledger.consume(request, "link", 101))
        val pushed = ledger.offer("https://elsewhere.net/", null, 200) { BrowserLinkPreview.sameDocument(location, document) }
        location = "https://a.example.co.uk/home?tab=2#panel"
        try { ledger.consume(pushed, "link", 201); fail("offer for the previous location accepted") }
        catch (_: IllegalStateException) { }
        val current = ledger.offer("https://elsewhere.net/", null, 300) {
            BrowserLinkPreview.sameDocument(location, address("https://a.example.co.uk/home?tab=2#panel"))
        }
        assertEquals("https://elsewhere.net/", ledger.consume(current, "link", 301))
    }

    @Test fun offersRequireTheDocumentSiteAndAKnownTrigger() {
        assertNotNull(BrowserLinkPreview.offer(message("https://elsewhere.net/x", "https://a.example.co.uk:8443/home"), site))
        assertNotNull(BrowserLinkPreview.offer(message("https://elsewhere.net/x", "https://sub.a.example.co.uk/home"), site))
        assertNull(BrowserLinkPreview.offer(message("https://elsewhere.net/x", "https://notexample.co.uk/home"), site))
        assertNull(BrowserLinkPreview.offer(message("https://elsewhere.net/x", "https://a.example.co.uk.attacker.net/home"), site))
        assertNull(BrowserLinkPreview.offer(message("https://elsewhere.net/x", trigger = "popup"), site))
        assertNull(BrowserLinkPreview.offer(message("https://elsewhere.net/x", trigger = ""), site))
    }

    @Test fun onlyAltOffersIgnoreRoutingAndSiteMembership() {
        val elsewhere = address("https://elsewhere.net/x")
        val document = address("https://a.example.co.uk/home")
        fun admitted(trigger: String, routed: Boolean, automatic: Boolean, url: LinkAddress = elsewhere) =
            BrowserLinkPreview.Offer(url, document, trigger).admitted(routed, automatic, site)
        assertTrue(admitted("alt", routed = false, automatic = false))
        assertTrue(admitted("alt", routed = true, automatic = true, url = address("https://a.example.co.uk/other")))
        assertTrue(admitted("route", routed = true, automatic = false))
        assertFalse(admitted("route", routed = false, automatic = true))
        assertTrue(admitted("cross-site", routed = false, automatic = true))
        assertFalse(admitted("cross-site", routed = true, automatic = false))
        assertFalse(admitted("cross-site", routed = false, automatic = true, url = address("https://b.example.co.uk/x")))
        assertFalse(admitted("popup", routed = true, automatic = true))
    }

    @Test fun offersRejectMalformedAddressesAndFields() {
        val bad = listOf("", "javascript:alert(1)", "ftp://b.example.co.uk/x", "https://name:pw@b.example.co.uk/x", "https://b.example.co.uk:65536/",
            "https://b.example.co.uk:x/", "https:///x", "https://b.example.co.uk/a b", "https://b.example.co.uk/a%zzb", "https://b.example.co.uk/\u0000",
            "https://b.example.co.uk/" + "x".repeat(16_385))
        for (url in bad) assertNull(url, BrowserLinkPreview.offer(message(url), site))
        for (source in bad) assertNull(source, BrowserLinkPreview.offer(message("https://b.example.co.uk/x", source), site))
        assertNull(BrowserLinkPreview.offer(JSONObject().put("source", "https://a.example.co.uk/home").put("trigger", "route"), site))
        assertNull(BrowserLinkPreview.offer(JSONObject().put("url", 1).put("source", "https://a.example.co.uk/home").put("trigger", "route"), site))
        assertNull(BrowserLinkPreview.offer(JSONObject().put("url", "https://b.example.co.uk/x").put("source", JSONObject.NULL).put("trigger", "route"), site))
    }

    @Test fun previewSitesUseTheCanonicalHostForm() {
        val sharp = PreviewSite.from(address("https://faß.de/"))
        val flat = PreviewSite.from(address("https://fass.de/"))
        assertEquals("xn--fa-hia.de", sharp.name)
        assertEquals("fass.de", flat.name)
        assertTrue(sharp.subdomains)
        assertEquals("example.co.uk", PreviewSite.from(address("https://a.example.co.uk/")).name)
        assertTrue(sharp.contains(address("https://sub.faß.de.:8443/x")))
        assertFalse(sharp.contains(address("https://fass.de/x")))
        assertFalse(flat.contains(address("https://faß.de/x")))
        val korean = PreviewSite.from(address("http://한글.localhost:18573/ko"))
        assertEquals("xn--bj0bj06e.localhost", korean.name)
        assertTrue(korean.subdomains)
        assertTrue(korean.contains(address("http://xn--bj0bj06e.localhost.:18573/ko")))
        assertFalse(korean.contains(address("http://fass.localhost/x")))
    }
}
