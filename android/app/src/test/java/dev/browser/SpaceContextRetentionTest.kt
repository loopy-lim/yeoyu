package dev.browser

import org.junit.Assert.assertEquals
import org.junit.Test

class SpaceContextRetentionTest {
    private val retired = setOf("space-1:old", "space-2:")
    private val current = """{"workspaces":[{"id":"space-1","contextKey":"new"}]}"""
    private val backup = """{"workspaces":[{"id":"space-1","contextKey":"old"},{"id":"space-2"}]}"""

    @Test fun aRecoverableBackupKeepsItsOwnLoginContexts() {
        assertEquals(emptySet<String>(), removableSpaceContexts(retired, current, backup))
        assertEquals(retired, removableSpaceContexts(retired, current, current))
    }

    @Test fun unverifiedSnapshotsNeverAuthorizeDeletion() {
        assertEquals(emptySet<String>(), removableSpaceContexts(retired, null, null))
        assertEquals(emptySet<String>(), removableSpaceContexts(retired, current, "bad json"))
    }
}
