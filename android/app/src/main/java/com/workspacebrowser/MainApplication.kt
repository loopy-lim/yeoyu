package com.workspacebrowser

import android.app.Application

class MainApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        dev.browser.ActiveActivityTracker.install(this)
        dev.browser.CrashJournal.install(this)
        dev.browser.BrowserShortcuts.push(this)
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        // UI_HIDDEN signals visibility, not memory pressure. Preserve active media.
        if (level == android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW ||
            level == android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL ||
            level >= android.content.ComponentCallbacks2.TRIM_MEMORY_BACKGROUND
        ) {
            android.os.Handler(android.os.Looper.getMainLooper()).post {
                dev.browser.GeckoSessionRegistry.onMemoryPressure()
            }
        }
    }
}
