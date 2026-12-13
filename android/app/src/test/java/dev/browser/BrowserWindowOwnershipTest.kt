package dev.browser

import android.app.Activity
import android.app.Application
import android.os.Looper
import org.junit.After
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], application = Application::class)
class BrowserWindowOwnershipTest {
    private val controllers = mutableListOf<org.robolectric.android.controller.ActivityController<Activity>>()

    private fun makeHost(): Activity {
        val ctrl = Robolectric.buildActivity(Activity::class.java).create().start()
        controllers.add(ctrl)
        return ctrl.get()
    }

    @After
    fun cleanup() {
        controllers.forEach {
            BrowserWindowCoordinator.unregister(it.get())
            it.destroy()
        }
        controllers.clear()
        shadowOf(Looper.getMainLooper()).idle()
    }

    @Test
    fun windowCoordinatorTracksOwnsTabAndUnregistersCleanly() {
        val first = makeHost()
        val second = makeHost()
        BrowserWindowCoordinator.register(first, "tab-1")
        BrowserWindowCoordinator.register(second, "tab-2")

        assertTrue(BrowserWindowCoordinator.ownsTab("tab-1"))
        assertTrue(BrowserWindowCoordinator.ownsTab("tab-2"))
        assertEquals("tab-1", BrowserWindowCoordinator.tabOf(first))
        assertTrue(BrowserWindowCoordinator.tabsJson().contains("tab-1"))
        assertTrue(BrowserWindowCoordinator.tabsJson().contains("tab-2"))

        BrowserWindowCoordinator.unregister(first)
        assertFalse(BrowserWindowCoordinator.ownsTab("tab-1"))
        assertTrue(BrowserWindowCoordinator.ownsTab("tab-2"))
    }

    @Test
    fun staleWindowIdIsRejectedByCoordinator() {
        assertNull(BrowserWindowCoordinator.missionFor("missing-window-id"))
        assertFalse(BrowserWindowCoordinator.bindFor("missing-window-id", "tab-9"))
        assertFalse(BrowserWindowCoordinator.closeFor("missing-window-id"))
    }
}
