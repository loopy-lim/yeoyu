package dev.browser

import org.json.JSONObject

internal fun removableSpaceContexts(retired: Set<String>, primary: String?, backup: String?): Set<String> {
    if (primary == null) return emptySet()
    return runCatching {
        val retained = listOfNotNull(primary, backup).flatMap { raw ->
            val spaces = JSONObject(raw).getJSONArray("workspaces")
            (0 until spaces.length()).map { i ->
                val space = spaces.getJSONObject(i)
                "${space.getString("id")}:${space.optString("contextKey", "")}"
            }
        }
        retired - retained.toSet()
    }.getOrDefault(emptySet())
}
