// Which of a server's two addresses a download uses.
package app.lelap.download

import app.lelap.netfs.NetFailure
import java.net.ConnectException
import java.net.NoRouteToHostException
import java.net.SocketTimeoutException
import java.net.UnknownHostException

/**
 * A server with a home and an away address (M146): a download held for Wi-Fi or a charger starts
 * later, maybe on another network, so the address is chosen as it runs (M159), not when queued.
 * The same rule as the app's `tryAddresses`: on no answer at all, once at the other address.
 */
object ServerAddresses {
  /**
   * The file's addresses in the order to try: its own first, or the other one when [preferAlso],
   * as the book's file before came from there in this run.
   */
  fun order(file: JobFile, preferAlso: Boolean): List<String> {
    val all = listOfNotNull(file.url, file.also?.takeIf { it != file.url })
    return if (preferAlso) all.reversed() else all
  }

  /**
   * No answer at all: the address is not there on this network. Any HTTP status is an answer. An
   * SFTP server with another key is another machine, so the server is not there either.
   */
  fun silent(e: Exception): Boolean = when (e) {
    is UnknownHostException, is ConnectException, is NoRouteToHostException, is SocketTimeoutException -> true
    is NetFailure -> e.kind == NetFailure.Kind.UNREACHABLE || e.kind == NetFailure.Kind.TIMEOUT
    is PermanentFailure -> e.otherMachine
    else -> false
  }

  /**
   * Runs [fetch] at each address in turn while the one before is silent, and returns the address
   * that answered. When every one is silent, the first one's error; any other error at once. One
   * that only didn't answer comes before another machine's key, which would end the download for
   * good: away from home the server may just be out of reach for now.
   */
  suspend fun firstAnswering(addresses: List<String>, fetch: suspend (String) -> Unit): String {
    var first: Exception? = null
    for (address in addresses) {
      try {
        fetch(address)
        return address
      } catch (e: Exception) {
        if (!silent(e)) throw e
        if (first == null || (first is PermanentFailure && e !is PermanentFailure)) first = e
      }
    }
    throw first ?: java.io.IOException("No address to download from")
  }
}
