package dev.browser

import org.junit.Assert.*
import org.junit.Test

class PreviewSiteTest {
    private fun address(url: String) = LinkAddress.parse(url)!!
    private fun contains(site: PreviewSite, url: String) = site.contains(address(url))
    @Test fun registrableDomainsNotOriginsOrSuffixStrings() {
        val site = PreviewSite.from(address("https://mail.example.co.uk/"))
        assertTrue(contains(site, "http://shop.example.co.uk:8080/"))
        assertFalse(contains(site, "https://notexample.co.uk/"))
        assertFalse(contains(site, "https://example.co.uk.attacker.net/"))
        assertFalse(contains(PreviewSite.from(address("https://a.github.io/")), "https://b.github.io/"))
    }
    @Test fun nonRegistrableHostsMatchExactly() {
        val literal = PreviewSite.from(address("http://[::1]/"))
        assertEquals("::1", literal.name)
        assertTrue(literal.contains(address("http://[::1]:8080/path")))
        assertFalse(literal.contains(address("http://[::2]:8080/path")))
        assertFalse(contains(PreviewSite.from(address("http://localhost/")), "http://x.localhost/"))
        assertFalse(contains(PreviewSite.from(address("http://127.0.0.1/")), "http://127.0.0.2/"))
        assertTrue(contains(PreviewSite.from(address("http://source.localhost:18573/latin")), "http://source.localhost:18573/latin"))
    }
}
