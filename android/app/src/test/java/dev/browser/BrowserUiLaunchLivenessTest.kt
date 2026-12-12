package dev.browser

import android.app.Activity
import android.app.Application
import android.os.Looper
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], application = Application::class)
class BrowserUiLaunchLivenessTest {
    @Test
    fun activeActivityTrackerSkipsFinishingAndDestroyedOwners() {
        for (destroyed in listOf(false, true)) {
            val controller = Robolectric.buildActivity(Activity::class.java).create().start().resume()
            val owner = controller.get()
            ActiveActivityTracker.onActivityResumed(owner)
            assertSame(owner, ActiveActivityTracker.current())

            if (destroyed) {
                controller.destroy()
                ActiveActivityTracker.onActivityDestroyed(owner)
            } else {
                owner.finish()
            }
            assertNull(ActiveActivityTracker.current())
            if (!destroyed) controller.destroy()
        }
    }

    @Test
    fun permissionCoordinatorRejectsFinishingAndDestroyedOwners() {
        for (destroyed in listOf(false, true)) {
            val controller = Robolectric.buildActivity(Activity::class.java).create().start()
            val owner = controller.get()
            if (destroyed) controller.destroy() else owner.finish()
            var granted: Boolean? = null
            PermissionCoordinator.request(owner, arrayOf(android.Manifest.permission.CAMERA), object : HostCallback {
                override fun resolve(value: Any?) { granted = value as? Boolean }
                override fun reject(code: String, message: String?, error: Throwable?) { fail("unexpected reject $code") }
            })
            shadowOf(Looper.getMainLooper()).idle()
            assertEquals(false, granted)
            if (!destroyed) controller.destroy()
        }
    }
}
