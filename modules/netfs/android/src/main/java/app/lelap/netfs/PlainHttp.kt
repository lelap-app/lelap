// Plain http only to the home servers the listener typed (brief, 2026-12-21).
package app.lelap.netfs

import java.net.HttpURLConnection
import android.content.Context
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.TransferListener
import android.net.Uri
import java.io.IOException
import java.net.URI
import okhttp3.Interceptor

/** An http address Lelap won't reach: not one of the listener's servers at home. */
class PlainHttpRefused(host: String) :
  IOException("$host needs https. Lelap uses plain http only for servers you add on your home network.")

/**
 * Android allows plain http to every host or to none, so the app turns it on and refuses here
 * what isn't a server the listener typed at a home network address. The app sends the list
 * ([setHosts]); it is kept for the playback service and downloads that run with the app closed.
 * Every client checks each request, a redirect's too, through [check] or [interceptor].
 */
object PlainHttp {
  private const val PREFS = "lelap_plain_http"
  private const val KEY = "hosts"

  @Volatile private var hosts: Set<String>? = null
  @Volatile private var context: Context? = null

  fun init(context: Context) {
    this.context = context.applicationContext
  }

  fun setHosts(context: Context, list: List<String>) {
    init(context)
    val clean = list.map(::normal).filter { it.isNotEmpty() }.toSet()
    hosts = clean
    context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .edit().putStringSet(KEY, clean).apply()
  }

  /** Sets the hosts without storing them: for tests, here and in the modules that use this. */
  fun use(list: Set<String>) {
    hosts = list.map(::normal).toSet()
  }

  private fun current(): Set<String> = hosts ?: (
    context?.getSharedPreferences(PREFS, Context.MODE_PRIVATE)?.getStringSet(KEY, null)?.toSet()
      ?: emptySet()
    ).also { if (context != null) hosts = it }

  fun normal(host: String): String =
    host.trim().lowercase().removePrefix("[").removeSuffix("]").removeSuffix(".")

  /** Whether a request may go out: anything but http, or http to a listed host at home. */
  fun allowed(url: String): Boolean = allowed(url, current())

  fun allowed(url: String, list: Set<String>): Boolean {
    val uri = runCatching { URI(url.trim()) }.getOrNull() ?: return !url.trim().startsWith("http:", ignoreCase = true)
    if (!uri.scheme.equals("http", ignoreCase = true)) return true
    val host = normal(uri.host ?: return false)
    if (host !in list) return false
    // A listed name is trusted as the app judged it; an address written out must not be public.
    return AddonFetch.literal(host)?.let { !AddonFetch.isPublic(it) } ?: true
  }

  fun check(url: String) {
    if (!allowed(url)) throw PlainHttpRefused(runCatching { URI(url.trim()).host }.getOrNull() ?: url)
  }

  /**
   * For a connection that followed redirects by itself: refuses the answer when it came from a
   * host plain http may not reach. The request was sent by then, so clients that carry a login
   * follow redirects by hand and call [check] before each one.
   */
  fun checkLanded(connection: HttpURLConnection) {
    if (!allowed(connection.url.toString())) {
      connection.disconnect()
      throw PlainHttpRefused(connection.url.host)
    }
  }

  /** For OkHttp as a network interceptor, so each redirect is checked before it is sent. */
  val interceptor = Interceptor { chain ->
    check(chain.request().url.toString())
    chain.proceed(chain.request())
  }

  /** Media3: checks the address before it opens, and where a redirect led after. */
  class DataSourceFactory(private val upstream: DataSource.Factory) : DataSource.Factory {
    override fun createDataSource(): DataSource = Checked(upstream.createDataSource())
  }

  private class Checked(private val upstream: DataSource) : DataSource {
    override fun addTransferListener(transferListener: TransferListener) = upstream.addTransferListener(transferListener)

    override fun open(dataSpec: DataSpec): Long {
      check(dataSpec.uri.toString())
      val length = upstream.open(dataSpec)
      val landed = upstream.uri
      if (landed != null && !allowed(landed.toString())) {
        upstream.close()
        throw PlainHttpRefused(landed.host ?: landed.toString())
      }
      return length
    }

    override fun read(buffer: ByteArray, offset: Int, length: Int): Int = upstream.read(buffer, offset, length)

    override fun getUri(): Uri? = upstream.uri

    override fun getResponseHeaders(): Map<String, List<String>> = upstream.responseHeaders

    override fun close() = upstream.close()
  }

}
