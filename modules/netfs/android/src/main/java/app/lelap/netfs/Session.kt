// What a connection to an SMB or SFTP server can do, and how it fails.
package app.lelap.netfs

import app.lelap.text.Explained
import app.lelap.text.NativeCatalog
import java.io.Closeable
import java.io.IOException
import java.io.InterruptedIOException

/** One entry of a folder on the server. [modifiedAt] is in milliseconds since 1970. */
data class NetEntry(
  val name: String,
  val folder: Boolean,
  val size: Long,
  val modifiedAt: Long,
  /** A symbolic link (SFTP): what it points at is looked up with [NetSession.stat]. */
  val link: Boolean = false,
)

/** An open file. [read] fills from [position] and returns -1 at the end, like a stream. */
interface NetFile : Closeable {
  val length: Long
  fun read(position: Long, buffer: ByteArray, offset: Int, length: Int): Int
}

/**
 * A logged-in connection to one server folder tree. Paths are `/`-separated below the share (SMB)
 * or absolute (SFTP), without a trailing slash; the share's root is "".
 */
interface NetSession : Closeable {
  fun list(path: String): List<NetEntry>
  fun stat(path: String): NetEntry
  fun open(path: String): NetFile
  /** False once the connection dropped; the pool then opens a new one. */
  val alive: Boolean
}

/**
 * Why a server could not be used. [Kind.permanent]: trying again will not help (a refused login,
 * a changed host key); the others may pass, such as a server asleep. Its message is for logs; a
 * listener reads [reason], also when it is wrapped in another failure.
 */
class NetFailure(val kind: Kind, message: String, cause: Throwable? = null) : IOException(message, cause), Explained {
  override fun reason(text: NativeCatalog): String = Messages.describe(text, this)

  enum class Kind(val code: String, val permanent: Boolean) {
    LOGIN("ERR_NETFS_LOGIN", true),
    HOST_KEY_CHANGED("ERR_NETFS_HOST_KEY_CHANGED", true),
    HOST_KEY_UNKNOWN("ERR_NETFS_HOST_KEY_UNKNOWN", true),
    PRIVATE_KEY("ERR_NETFS_PRIVATE_KEY", true),
    NOT_FOUND("ERR_NETFS_NOT_FOUND", true),
    /** Logged in, but this folder or file may not be read. */
    DENIED("ERR_NETFS_DENIED", true),
    ADDRESS("ERR_NETFS_ADDRESS", true),
    TIMEOUT("ERR_NETFS_TIMEOUT", false),
    UNREACHABLE("ERR_NETFS_UNREACHABLE", false),
  }
}

/** A missing or forbidden file, or a seek that interrupted the read, leaves the connection as it was. */
internal fun breaksConnection(e: Throwable): Boolean {
  if (e is NetFailure && (e.kind == NetFailure.Kind.NOT_FOUND || e.kind == NetFailure.Kind.DENIED)) return false
  return !interrupted(e)
}

internal fun interrupted(e: Throwable): Boolean =
  generateSequence(e) { it.cause }.any { it is InterruptedException || it is InterruptedIOException }
