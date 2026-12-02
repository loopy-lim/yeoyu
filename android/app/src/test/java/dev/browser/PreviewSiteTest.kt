package dev.browser

import org.junit.Assert.*
import org.junit.Test

class PreviewSiteTest {
    @Test fun registrableDomainsNotOriginsOrSuffixStrings() {
        val site = PreviewSite.from("https://mail.example.co.uk/")!!
        assertTrue(site.contains("http://shop.example.co.uk:8080/"))
        assertFalse(site.contains("https://notexample.co.uk/"))
        assertFalse(site.contains("https://example.co.uk.attacker.net/"))
        assertFalse(PreviewSite.from("https://a.github.io/")!!.contains("https://b.github.io/"))
    }
    @Test fun nonRegistrableHostsMatchExactly() {
        assertTrue(PreviewSite.from("http://[::1]/")!!.contains("http://[::1]:8080/path"))
        assertFalse(PreviewSite.from("http://localhost/")!!.contains("http://x.localhost/"))
        assertFalse(PreviewSite.from("http://127.0.0.1/")!!.contains("http://127.0.0.2/"))
    }
}
