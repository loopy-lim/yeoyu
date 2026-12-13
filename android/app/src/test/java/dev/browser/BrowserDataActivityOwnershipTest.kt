package dev.browser

import android.app.Activity
import android.app.Application
import android.content.Intent
import android.net.Uri
import android.os.Looper
import org.junit.After
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.ByteArrayInputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], application = Application::class)
class BrowserDataActivityOwnershipTest {
    private val controllers = mutableListOf<org.robolectric.android.controller.ActivityController<Activity>>()

    private class RecordingCallback : HostCallback {
        val latch = CountDownLatch(1)
        @Volatile var resolved: Any? = null
        @Volatile var rejectedCode: String? = null
        @Volatile var rejectedMessage: String? = null

        override fun resolve(value: Any?) {
            resolved = value
            latch.countDown()
        }

        override fun reject(code: String, message: String?, error: Throwable?) {
            rejectedCode = code
            rejectedMessage = message
            latch.countDown()
        }
    }

    private fun makeActivity(): Activity {
        val ctrl = Robolectric.buildActivity(Activity::class.java).create().start().resume()
        controllers.add(ctrl)
        return ctrl.get()
    }

    @After
    fun cleanup() {
        controllers.forEach {
            BrowserDataCoordinator.cancelForActivity(it.get())
            it.destroy()
        }
        controllers.clear()
        shadowOf(Looper.getMainLooper()).idle()
    }

    @Test
    fun rejectsFinishingOrDestroyedOwnerWithoutLaunchingPicker() {
        val owner = makeActivity()
        owner.finish()
        val cb = RecordingCallback()
        BrowserDataCoordinator.chooseImport(owner, cb)
        shadowOf(Looper.getMainLooper()).idle()
        assertEquals("PORTABLE_FILE", cb.rejectedCode)
        assertNull(shadowOf(owner).nextStartedActivityForResult)
    }

    @Test
    fun ignoresResultsFromAnotherActivityAndCompletesForOwner() {
        val owner = makeActivity()
        val other = makeActivity()
        val uri = Uri.parse("content://yeoyu.test/work.json")
        val content = """{"format":"yeoyu","version":1}"""
        shadowOf(owner.contentResolver).registerInputStream(uri, ByteArrayInputStream(content.toByteArray()))

        val cb = RecordingCallback()
        BrowserDataCoordinator.chooseImport(owner, cb)
        shadowOf(Looper.getMainLooper()).idle()
        val started = requireNotNull(shadowOf(owner).nextStartedActivityForResult)

        // Wrong activity result must be ignored.
        BrowserDataCoordinator.handleActivityResult(other, started.requestCode, Activity.RESULT_OK, Intent().setData(uri))
        shadowOf(Looper.getMainLooper()).idle()
        assertEquals(1L, cb.latch.count)

        // Owner result resolves with file contents.
        BrowserDataCoordinator.handleActivityResult(owner, started.requestCode, Activity.RESULT_OK, Intent().setData(uri))
        val deadline = System.currentTimeMillis() + 5_000L
        while (cb.latch.count > 0 && System.currentTimeMillis() < deadline) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(10)
        }
        assertEquals(0L, cb.latch.count)
        assertNull(cb.rejectedCode)
        assertEquals(content, cb.resolved)
    }

    @Test
    fun cancelsWaitingPickerWhenOwnerCloses() {
        val owner = makeActivity()
        val cb = RecordingCallback()
        BrowserDataCoordinator.chooseImport(owner, cb)
        shadowOf(Looper.getMainLooper()).idle()
        requireNotNull(shadowOf(owner).nextStartedActivityForResult)

        BrowserDataCoordinator.cancelForActivity(owner)
        shadowOf(Looper.getMainLooper()).idle()
        assertEquals("PORTABLE_FILE", cb.rejectedCode)
    }
}
