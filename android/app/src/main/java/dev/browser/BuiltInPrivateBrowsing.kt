package dev.browser

/**
 * Changing private-browsing access restarts an extension, and a restart drops every live
 * content-script port of that extension. The grant survives in the profile, so it is requested only
 * while it is missing; requesting it again on each start would restart the extension every time.
 */
internal object BuiltInPrivateBrowsing {
    fun needsGrant(alreadyAllowed: Boolean?) = alreadyAllowed != true
}
