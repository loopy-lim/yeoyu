package dev.browser

import android.app.Application
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], manifest = Config.NONE, application = Application::class)
class LinkAddressTest {
    private fun canonical(value: String) = LinkAddress.parse(value)?.toString()

    @Test fun serializesTheAuthorityFromItsCanonicalComponents() {
        assertEquals("https://example.com/image?a=1", canonical("HTTPS://Example.COM:443/image?a=1"))
        assertEquals("https://example.com:444/x", canonical("https://example.com:444/x"))
        assertEquals("http://example.com/", canonical("http://example.com"))
        assertEquals("http://localhost/", canonical("http://localhost:0080"))
        assertEquals("http://example.com/x", canonical("http://example.com:/x"))
        assertEquals("http://example.com:0/", canonical("http://example.com:0/"))
        assertEquals("http://ok.localhost:18573/plain", canonical("http://ok.localhost:18573/plain"))
        assertEquals("http://[::1]:8080/panel", canonical("http://[::1]:8080/panel"))
        assertEquals("http://[0:0:0:0:0:0:0:1]/x", canonical("http://[0:0:0:0:0:0:0:1]/x"))
        assertEquals("http://[::1]/x", canonical("http://[::1]:80/x"))
    }

    @Test fun mapsInternationalHostsNontransitionallyLikeThePageParser() {
        assertEquals("https://xn--fa-hia.de/", canonical("https://faß.de/"))
        assertEquals("https://fass.de/", canonical("https://fass.de/"))
        assertEquals("https://xn--bcher-kva.example/p", canonical("https://BÜCHER.Example/p"))
        assertEquals("http://xn--bj0bj06e.localhost:18573/ko", canonical("http://한글.localhost:18573/ko"))
        assertEquals("https://xn--fa-hia.de/", canonical("https://XN--FA-HIA.de/"))
        assertEquals("https://a.example.com./", canonical("https://a.example.com./"))
        assertEquals("https://xn--bcher-kva.example./p", canonical("https://bücher.example./p"))
        assertNull(canonical("https://xn--a.example.com/"))
        assertNull(canonical("https://example.com../"))
        assertNull(canonical("https://.example.com/"))
        assertNull(canonical("https://./"))
        assertNull(canonical("https://。/"))
        assertNull(canonical("https://example.com。/"))
    }

    @Test fun keepsPathQueryAndFragmentVerbatim() {
        val tails = listOf("pipe?q=one|two", "braces?q={one}", "hash#state={tab:1}", "seg[0]?k=1", "f#x#y", "f?q=a\\b", "f?a^b#`c",
            "f?q=it's", "a%7Eb?q=%2f#%e9", "f?", "f#", "p/q?r#s", "a%22b?q=<c>")
        for (tail in tails) assertEquals("http://ok.localhost:18573/$tail", canonical("http://ok.localhost:18573/$tail"))
        for (tail in listOf("a%zzb", "a%1Gb", "%", "a b", "a\u007fb", "é", "a\nb", "a\u0085b"))
            assertNull(tail, canonical("http://ok.localhost:18573/$tail"))
    }

    @Test fun rejectsNonWebAddressesCredentialsAndUnaddressableAuthorities() {
        val bad = listOf("", "javascript:alert(1)", "ftp://example.com/", "//example.com/", "https:///no-host", "https://example.com\\@evil.com/",
            "https://name:pw@example.com/", "https://@example.com/", "https://example.com:65536/", "https://example.com:99999/",
            "https://example.com:abc/", "https://example.com:+80/", "https://example.com:8080:90/", "https://[::1/", "https://[]/",
            "https://[zz]/", "https://[::1]80/", "https://a..example.com/", "https://a%2eb.com/", "https://exam ple.com/",
            "https://example.com%40evil.com/", "https://evil.com\\@example.com/", "https://[::1]:8080@evil.com/", "https://example.com:80:80/",
            "https://example.com\u0000.evil.com/", "https://example.com\u00a0.evil.com/", "https://[fe80::1%25eth0]/",
            "https://example.com\r\nInjected: value", "https://example.com/" + "x".repeat(16_385))
        for (url in bad) assertNull(url, LinkAddress.parse(url))
        assertNull(LinkAddress.parse(null))
        assertNotNull(LinkAddress.parse("https://example.com/" + "x".repeat(16_384 - "https://example.com/".length)))
        assertNotNull(LinkAddress.parse("https://foo_bar.example.com/x"))
        assertNotNull(LinkAddress.parse("https://" + "a".repeat(64) + ".example.com/"))
    }
}
