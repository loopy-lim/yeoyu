package dev.browser

/**
 * Holds the first document of a session until every packaged extension has settled. A port that
 * connects before its session delegate exists is replayed later against a dispatcher the extension
 * may already have dropped, so no document may start a content script until then. Main thread only.
 */
internal class BuiltInReadyGate(private val onActionFailure: (Throwable) -> Unit = {}) {
    private val deferred = mutableListOf<() -> Unit>()

    var isReady: Boolean = false
        private set

    fun whenReady(action: () -> Unit) {
        if (isReady) action() else deferred.add(action)
    }

    /** Settled, failed, or timed out: opens once, and one failing action never holds the rest back. */
    fun open() {
        if (isReady) return
        isReady = true
        val actions = deferred.toList()
        deferred.clear()
        actions.forEach { runCatching(it).onFailure(onActionFailure) }
    }
}
