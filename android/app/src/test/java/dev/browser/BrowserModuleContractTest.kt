package dev.browser

import org.junit.Assert.*
import org.junit.Test

class BrowserModuleContractTest {
    @Test fun nshHostBridgeAndPrimitivesExposeExpectedContracts() {
        val payload = eventMap {
            putString("tabId", "tab-1")
            putBoolean("loading", true)
            putInt("progress", 42)
        }
        assertEquals("tab-1", payload["tabId"])
        assertEquals(true, payload["loading"])
        assertEquals(42, payload["progress"])
        assertNotNull(NshHostBridge)
        assertNotNull(YeoyuCoreBridge)
        assertNotNull(BrowserDataCoordinator)
    }
}
