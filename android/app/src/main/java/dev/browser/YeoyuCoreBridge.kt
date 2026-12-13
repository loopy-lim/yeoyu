package dev.browser

/** Direct JNI bridge to `libyeoyu_core.so` (`yeoyu-core` Rust domain engine). */
object YeoyuCoreBridge {
    @Volatile
    private var loaded = false

    private fun ensureLoaded() {
        if (loaded) return
        synchronized(this) {
            if (!loaded) {
                System.loadLibrary("yeoyu_core")
                loaded = true
            }
        }
    }

    @JvmStatic
    private external fun nativeInvoke(command: String, payloadJson: String): String

    fun invoke(command: String, payloadJson: String): String {
        ensureLoaded()
        return nativeInvoke(command, payloadJson)
    }
}
