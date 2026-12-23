// Tests that the native scrypt gives the bytes the JavaScript one does.
package app.lelap.netfs

import org.junit.Assert.assertEquals
import org.junit.Test

class PairingScryptTest {
  private fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it) }

  /** The second test vector of RFC 7914, section 12. */
  @Test
  fun theStandardsOwnExample() {
    val out = PairingScrypt.derive("password".toByteArray(), "NaCl".toByteArray(), 1024, 8, 16, 64)
    assertEquals(
      "fdbabe1c9d3472007856e7190d01e9fe7c6ad7cbc8237830e77376634b3731622" +
        "eaf30d92e22a3886ff109279d9830dac727afb94a83ee6d8360cbdfa2cc0640",
      hex(out),
    )
  }

  /** The code, cost and bytes of packages/core/src/sync/sync.test.ts: what every app pairs with. */
  @Test
  fun aPairingCodeGivesTheSameKeysAsInJavaScript() {
    val out = PairingScrypt.derive(
      "7KQM-2XPA-9HRT".toByteArray(), "lelap pairing v1".toByteArray(), 1 shl 15, 8, 1, 64,
    )
    assertEquals("df8168d926d2605b2de9750efb7daa7c6f63bdd2cf8a9cdedaecb947bd4e2b9c", hex(out.copyOfRange(0, 32)))
    assertEquals("72ae76ec9df14af32b2d0d4870b6fccf9a4e895cf57e48f230918143be45a7fa", hex(out.copyOfRange(32, 64)))
  }
}
