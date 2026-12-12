package dev.browser

import android.app.Application
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.gecko.util.GeckoBundle
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], manifest = Config.NONE, application = Application::class)
class LinkPreviewPolicyTest {
    @Test fun routePolicySurvivesGeckoNativeMessaging() {
        val routes = """[["127.0.0.1",true],["*.example.com",false]]"""
        val message = BrowserLinkPreview.policyMessage(PreviewSite("localhost", false), false, true, routes)
        val received = GeckoBundle.fromJSONObject(message)
        assertEquals(routes, received.getString("routesJson"))
    }
}
