package dev.browser

import org.json.JSONObject
import org.mozilla.geckoview.WebExtension

internal fun WebExtension.Port.requestDocumentRetirement() {
    runCatching { postMessage(JSONObject().put("type", "retire")) }
}
