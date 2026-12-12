package dev.browser

import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

internal data class PreviewSite(val name: String, val subdomains: Boolean) {
    fun contains(target: LinkAddress): Boolean {
        val host = target.siteHost
        return host == name || (subdomains && host.endsWith(".$name"))
    }

    companion object {
        fun from(source: LinkAddress): PreviewSite {
            val url = source.toString().toHttpUrlOrNull()
            val domain = url?.topPrivateDomain()
            return PreviewSite((domain ?: url?.host ?: source.siteHost).removeSuffix("."), domain != null)
        }
    }
}
