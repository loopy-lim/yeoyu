package dev.browser

import android.app.Activity
import android.content.Intent
import android.os.Handler
import android.os.Looper
import java.io.Closeable
import java.io.IOException
import java.lang.ref.WeakReference
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/** User-selected portable files only. Browser state validation belongs to Rust. */
object BrowserDataCoordinator {
    private const val MAX_BYTES = 8 * 1024 * 1024

    private class Operation(
        owner: Activity,
        val requestCode: Int,
        val callback: HostCallback,
        val bytes: ByteArray?,
    ) {
        val owner = WeakReference(owner)
        val appContext = owner.applicationContext
        var awaitingResult = true
        val cancelled = AtomicBoolean(false)
        val stream = AtomicReference<Closeable?>()
        fun cancel() {
            cancelled.set(true)
            try { stream.getAndSet(null)?.close() } catch (_: Exception) {}
        }
    }

    private var pending: Operation? = null
    private var nextRequest = 47130
    private val main by lazy { Handler(Looper.getMainLooper()) }
    private val timeout = Runnable { cancelPending() }
    private val io = Executors.newSingleThreadExecutor { work ->
        Thread(work, "yeoyu-portable-files").apply { isDaemon = true }
    }

    fun chooseImport(activity: Activity?, callback: HostCallback) = launch(activity, callback, null) {
        Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
            .putExtra(
                Intent.EXTRA_MIME_TYPES,
                arrayOf("application/json", "text/html", "text/plain", "application/octet-stream"),
            )
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }

    fun chooseExport(activity: Activity?, contents: String, html: Boolean, callback: HostCallback) {
        if (contents.length > MAX_BYTES) {
            callback.reject("PORTABLE_FILE", "The export exceeds the 8 MB file limit")
            return
        }
        val bytes = contents.toByteArray(Charsets.UTF_8)
        if (bytes.size > MAX_BYTES) {
            callback.reject("PORTABLE_FILE", "The export exceeds the 8 MB file limit")
            return
        }
        launch(activity, callback, bytes) {
            Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(if (html) "text/html" else "application/json")
                .putExtra(Intent.EXTRA_TITLE, if (html) "Yeoyu-bookmarks.html" else "Yeoyu-work.json")
                .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
        }
    }

    fun handleActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
        val operation = pending ?: return
        if (requestCode != operation.requestCode || operation.owner.get() !== activity || !operation.awaitingResult) return
        if (activity.isFinishing || activity.isDestroyed) {
            cancelPending()
            return
        }
        operation.awaitingResult = false
        if (resultCode != Activity.RESULT_OK) {
            finish(operation, Result.success(null))
            return
        }
        val uri = data?.data
        if (uri == null || uri.scheme != "content") {
            finish(operation, Result.failure(IOException("No supported document was selected")))
            return
        }
        io.execute {
            val result = runCatching {
                if (operation.cancelled.get()) throw IOException("File operation was cancelled")
                val resolver = operation.appContext.contentResolver
                if (operation.bytes == null) {
                    val stream = resolver.openInputStream(uri)
                        ?: throw IOException("The selected file could not be opened")
                    operation.stream.set(stream)
                    stream.use { PortableDocumentIO.read(it, MAX_BYTES) { operation.cancelled.get() } }
                } else {
                    val stream = resolver.openOutputStream(uri, "wt")
                        ?: throw IOException("The selected destination could not be opened")
                    operation.stream.set(stream)
                    stream.use { PortableDocumentIO.write(it, operation.bytes) { operation.cancelled.get() } }
                    "saved"
                }
            }
            operation.stream.set(null)
            UiMain.run { finish(operation, result) }
        }
    }

    private fun launch(activity: Activity?, callback: HostCallback, bytes: ByteArray?, intent: () -> Intent) {
        UiMain.run {
            if (pending != null) {
                callback.reject("PORTABLE_FILE", "Another file operation is still open")
                return@run
            }
            if (activity == null || activity.isFinishing || activity.isDestroyed) {
                callback.reject("PORTABLE_FILE", "Open the browser window and try again")
                return@run
            }
            if (nextRequest > 65530) {
                callback.reject("PORTABLE_FILE", "Restart the browser before opening another file")
                return@run
            }
            val operation = Operation(activity, nextRequest++, callback, bytes)
            pending = operation
            main.postDelayed(timeout, 5 * 60_000L)
            try {
                activity.startActivityForResult(intent(), operation.requestCode)
            } catch (_: Exception) {
                finish(operation, Result.failure(IOException("The document picker could not be opened")))
            }
        }
    }

    private fun finish(operation: Operation, result: Result<String?>) {
        if (pending !== operation) return
        pending = null
        main.removeCallbacks(timeout)
        result.fold({ operation.callback.resolve(it) }, {
            operation.callback.reject(
                "PORTABLE_FILE",
                if (operation.bytes == null)
                    "The file could not be read. It may be too large, invalid UTF-8 or unavailable. Existing data has been kept."
                else "The export could not be completed. The selected destination may contain an incomplete file.",
            )
        })
    }

    private fun cancelPending() {
        val operation = pending ?: return
        operation.cancel()
        finish(operation, Result.failure(IOException("Browser window closed")))
    }

    internal fun cancelForActivity(activity: Activity) {
        UiMain.run {
            val operation = pending
            if (operation?.awaitingResult == true && operation.owner.get() === activity) {
                cancelPending()
            }
        }
    }
}
