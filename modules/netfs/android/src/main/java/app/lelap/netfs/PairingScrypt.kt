// The slow key derivation behind a pairing code, for sync.
package app.lelap.netfs

import org.bouncycastle.crypto.generators.SCrypt

/**
 * scrypt from Bouncy Castle, which this module ships for SFTP. The caller chooses the cost: sync's
 * is in packages/core/src/sync/crypto.ts, and every device must use the same one to pair.
 */
object PairingScrypt {
  fun derive(password: ByteArray, salt: ByteArray, n: Int, r: Int, p: Int, length: Int): ByteArray =
    SCrypt.generate(password, salt, n, r, p, length)
}
