package dev.browser

import org.junit.Assert.*
import org.junit.Test

class BuiltInPrivateBrowsingTest {
    @Test fun privateBrowsingIsRequestedOnlyWhileItIsMissing() {
        assertTrue(BuiltInPrivateBrowsing.needsGrant(null))
        assertTrue(BuiltInPrivateBrowsing.needsGrant(false))
        assertFalse(BuiltInPrivateBrowsing.needsGrant(true))
    }
}
