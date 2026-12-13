package dev.browser

import android.Manifest
import android.app.Activity
import android.app.Application
import android.content.pm.PackageManager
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
class BrowserWindowActivityResultsTest {
    private val controllers = mutableListOf<org.robolectric.android.controller.ActivityController<Activity>>()

    private fun makeActivity(): Activity {
        val ctrl = Robolectric.buildActivity(Activity::class.java).create().start().resume()
        controllers.add(ctrl)
        return ctrl.get()
    }

    @After
    fun cleanup() {
        controllers.forEach {
            PermissionCoordinator.cancelForActivity(it.get())
            it.destroy()
        }
        controllers.clear()
        shadowOf(Looper.getMainLooper()).idle()
    }

    @Test
    fun permissionCoordinatorResolvesGrantAndCancelsOnlyDestroyedOwner() {
        val first = makeActivity()
        val second = makeActivity()
        var firstResult: Boolean? = null
        var secondResult: Boolean? = null

        PermissionCoordinator.request(first, arrayOf(Manifest.permission.CAMERA), object : HostCallback {
            override fun resolve(value: Any?) { firstResult = value as? Boolean }
            override fun reject(code: String, message: String?, error: Throwable?) { fail(code) }
        })
        PermissionCoordinator.request(second, arrayOf(Manifest.permission.RECORD_AUDIO), object : HostCallback {
            override fun resolve(value: Any?) { secondResult = value as? Boolean }
            override fun reject(code: String, message: String?, error: Throwable?) { fail(code) }
        })

        PermissionCoordinator.cancelForActivity(first)
        assertEquals(false, firstResult)
        assertNull(secondResult)

        // Approximate location satisfies the fine+coarse pair.
        assertTrue(
            requestedAndroidPermissionsHeld(
                arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
            ) { it == Manifest.permission.ACCESS_COARSE_LOCATION },
        )
        assertFalse(
            requestedAndroidPermissionsHeld(arrayOf(Manifest.permission.CAMERA)) { false },
        )
        assertEquals(PackageManager.PERMISSION_GRANTED, 0)
    }
}
