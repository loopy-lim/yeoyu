package dev.browser

import android.icu.text.IDNA
import java.net.URI

internal data class LinkAddress(val scheme: String, val host: String, val port: Int?,
    val path: String, val query: String?, val fragment: String?) {
    val siteHost: String get() = host.removePrefix("[").removeSuffix("]").removeSuffix(".")

    override fun toString() = "$scheme://$host${port?.let { ":$it" }.orEmpty()}$path" +
        (query?.let { "?$it" }.orEmpty()) + (fragment?.let { "#$it" }.orEmpty())

    companion object {
        private const val hex = "0123456789abcdefABCDEF"
        private const val forbiddenHostChars = "#/:<>?@[\\]^|%"
        private val idna by lazy { IDNA.getUTS46Instance(IDNA.NONTRANSITIONAL_TO_ASCII or IDNA.CHECK_BIDI or IDNA.CHECK_CONTEXTJ) }

        fun parse(value: String?): LinkAddress? {
            if (value.isNullOrEmpty() || value.length > 16_384 || value.any { it.isISOControl() }) return null
            val scheme = when {
                value.startsWith("https://", ignoreCase = true) -> "https"
                value.startsWith("http://", ignoreCase = true) -> "http"
                else -> return null
            }
            val rest = value.substring(scheme.length + 3)
            val authorityEnd = rest.indexOfFirst { it == '/' || it == '?' || it == '#' }.let { if (it == -1) rest.length else it }
            val authority = rest.substring(0, authorityEnd)
            if (authority.isEmpty() || '@' in authority) return null
            val (hostText, portText) = splitAuthority(authority) ?: return null
            val host = (if (hostText.startsWith('[')) ipv6(hostText) else domain(hostText)) ?: return null
            val port = portText.takeIf { it.isNotEmpty() }?.let {
                if (it.length > 5 || it.any { digit -> digit !in '0'..'9' }) return null
                it.toInt()
            }
            if (port != null && port !in 0..65_535) return null
            val tail = rest.substring(authorityEnd)
            if (!escaped(tail)) return null
            val hash = tail.indexOf('#')
            val beforeHash = if (hash == -1) tail else tail.substring(0, hash)
            val question = beforeHash.indexOf('?')
            return LinkAddress(scheme, host, port?.takeUnless { it == if (scheme == "https") 443 else 80 },
                (if (question == -1) beforeHash else beforeHash.substring(0, question)).ifEmpty { "/" },
                if (question == -1) null else beforeHash.substring(question + 1),
                if (hash == -1) null else tail.substring(hash + 1))
        }

        private fun splitAuthority(authority: String): Pair<String, String>? {
            if (!authority.startsWith('[')) {
                val colon = authority.lastIndexOf(':')
                return if (colon == -1) authority to "" else authority.substring(0, colon) to authority.substring(colon + 1)
            }
            val close = authority.indexOf(']')
            if (close == -1) return null
            val after = authority.substring(close + 1)
            if (after.isNotEmpty() && !after.startsWith(':')) return null
            return authority.substring(0, close + 1) to after.drop(1)
        }

        private fun domain(text: String): String? {
            val root = text.endsWith('.')
            val body = text.dropLast(if (root) 1 else 0)
            val ascii = if (body.all { it.code in 0x21..0x7e } && !body.contains("xn--", ignoreCase = true)) body.lowercase() else {
                val info = IDNA.Info()
                val converted = idna.nameToASCII(body, StringBuilder(), info).toString().lowercase()
                if (info.hasErrors()) return null
                converted
            }
            if (ascii.isEmpty() || ascii.startsWith('.') || ascii.endsWith('.') || ".." in ascii) return null
            if (!ascii.all { it.code in 0x21..0x7e && it !in forbiddenHostChars }) return null
            return ascii + if (root) "." else ""
        }

        private fun ipv6(literal: String) = literal.takeIf { '%' !in it }?.let { runCatching { URI("http://$it/").host }.getOrNull() }?.lowercase()

        private fun escaped(text: String): Boolean {
            var i = 0
            while (i < text.length) {
                val c = text[i]
                if (c.code !in 0x21..0x7e) return false
                if (c == '%') {
                    if (i + 2 >= text.length || text[i + 1] !in hex || text[i + 2] !in hex) return false
                    i += 3
                } else i++
            }
            return true
        }
    }
}
