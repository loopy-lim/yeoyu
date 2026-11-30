package dev.browser

import org.junit.Assert.*
import org.junit.Test

class BuiltInReadyGateTest {
    @Test fun documentsWaitForEveryExtensionThenStartOnceInOrder() {
        val gate = BuiltInReadyGate()
        val started = mutableListOf<String>()
        gate.whenReady { started += "first" }
        gate.whenReady { started += "second" }
        assertEquals(emptyList<String>(), started)
        gate.open()
        assertEquals(listOf("first", "second"), started)
        gate.open()
        assertEquals(listOf("first", "second"), started)
        gate.whenReady { started += "late" }
        assertEquals(listOf("first", "second", "late"), started)
    }

    @Test fun oneFailingDocumentNeverHoldsBackTheOthers() {
        val failures = mutableListOf<Throwable>()
        val gate = BuiltInReadyGate { failures += it }
        val started = mutableListOf<String>()
        gate.whenReady { started += "first"; error("open failed") }
        gate.whenReady { started += "second" }
        gate.open()
        assertEquals(listOf("first", "second"), started)
        assertEquals("open failed", failures.single().message)
    }
}
