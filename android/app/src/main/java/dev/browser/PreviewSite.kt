package dev.browser

import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

internal data class PreviewSite(val name: String, val subdomains: Boolean) {
    fun contains(target: String): Boolean {
        val host = target.toHttpUrlOrNull()?.host?.trimEnd('.') ?: return false
        return host == name || (subdomains && host.endsWith(".$name"))
    }

    companion object {
        fun from(source: String): PreviewSite? {
            val url = source.toHttpUrlOrNull() ?: return null
            val domain = url.topPrivateDomain()?.trimEnd('.')
            return PreviewSite(domain ?: url.host.trimEnd('.'), domain != null)
        }
    }
}
