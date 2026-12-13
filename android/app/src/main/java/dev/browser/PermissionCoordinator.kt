package dev.browser

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager

/** Bridges Activity.requestPermissions results back to the host callback that asked. */
object PermissionCoordinator {
    private var nextCode = 1
    private data class Request(val activity: Activity, val permissions: Array<String>, val callback: HostCallback)
    private val pending = mutableMapOf<Int, Request>()

    fun request(activity: Activity, permissions: Array<String>, callback: HostCallback) {
        if (activity.isFinishing || activity.isDestroyed) {
            callback.resolve(false)
            return
        }
        val code = nextCode++
        pending[code] = Request(activity, permissions.copyOf(), callback)
        try {
            activity.requestPermissions(permissions, code)
        } catch (_: Exception) {
            pending.remove(code)
            callback.resolve(false)
        }
    }

    fun handle(code: Int, grantResults: IntArray) {
        val request = pending.remove(code) ?: return
        request.callback.resolve(
            grantResults.isNotEmpty() && grantResults.size == request.permissions.size &&
                requestedAndroidPermissionsHeld(request.permissions) { permission ->
                    grantResults[request.permissions.indexOf(permission)] == PackageManager.PERMISSION_GRANTED
                },
        )
    }

    fun cancelForActivity(activity: Activity) {
        val codes = pending.filterValues { it.activity === activity }.keys.toList()
        val cancelled = codes.mapNotNull { pending.remove(it) }
        cancelled.forEach { it.callback.resolve(false) }
    }
}

/** Approximate location is a valid answer when both accuracy levels are offered.
 * Camera, microphone and every non-location capability remain independent. */
internal fun requestedAndroidPermissionsHeld(
    permissions: Array<out String>,
    held: (String) -> Boolean,
): Boolean {
    val fine = Manifest.permission.ACCESS_FINE_LOCATION
    val coarse = Manifest.permission.ACCESS_COARSE_LOCATION
    val locationPair = permissions.contains(fine) && permissions.contains(coarse)
    return permissions.all { permission ->
        if (locationPair && (permission == fine || permission == coarse)) held(fine) || held(coarse)
        else held(permission)
    }
}
