package app.lelap.download

import app.lelap.netfs.PlainHttp
import java.net.InetAddress
import java.net.ServerSocket
import java.net.URL
import java.nio.file.Files
import kotlin.concurrent.thread
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Redirects follow the same rule as playback's: `LoginRedirectsTest` in modules/audio. */
class HttpRedirectTest {
  // The test servers are plain http on this machine, as a server the listener added at home.
  init {
    PlainHttp.use(setOf("127.0.0.1", "localhost"))
  }

  /** A one-request-at-a-time HTTP server that records each request's `X-Api-Key`. */
  private class Server(private val answer: (path: String) -> String) : AutoCloseable {
    private val socket = ServerSocket(0, 10, InetAddress.getByName("127.0.0.1"))
    val port get() = socket.localPort
    val keys = mutableListOf<String?>()

    init {
      thread(isDaemon = true) {
        while (!socket.isClosed) {
          val client = runCatching { socket.accept() }.getOrNull() ?: break
          client.use { c ->
            val lines = c.getInputStream().bufferedReader().lineSequence().takeWhile { it.isNotEmpty() }.toList()
            val path = lines.firstOrNull()?.split(" ")?.getOrNull(1) ?: return@use
            val key = lines.firstOrNull { it.startsWith("X-Api-Key:", ignoreCase = true) }
            synchronized(keys) { keys.add(key?.substringAfter(':')?.trim()) }
            c.getOutputStream().write(answer(path).toByteArray())
            c.getOutputStream().flush()
          }
        }
      }
    }

    override fun close() = socket.close()
  }

  @Test fun aServerIsSchemeHostAndPort() {
    val origin = URL("http://nas.local/books/a.mp3")
    assertTrue(Http.sameServer(origin, URL("http://NAS.local:80/other.mp3")))
    assertFalse(Http.sameServer(origin, URL("https://nas.local/books/a.mp3")))
    assertFalse(Http.sameServer(origin, URL("http://nas.local:8080/books/a.mp3")))
    assertFalse(Http.sameServer(origin, URL("http://cdn.example/books/a.mp3")))
  }

  @Test fun headersStayWithTheFirstServer() {
    Server { "HTTP/1.1 200 OK\r\nContent-Type: audio/mpeg\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok" }.use { next ->
      Server { path ->
        val target = if (path == "/a") "/b" else "http://127.0.0.1:${next.port}/c"
        "HTTP/1.1 302 Found\r\nLocation: $target\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
      }.use { first ->
        val folder = FileFolder(Files.createTempDirectory("lelap-http").toFile())
        runBlocking {
          Http.fetch("http://127.0.0.1:${first.port}/a", folder, "01.mp3", 2, mapOf("X-Api-Key" to "key")) {}
        }
        assertEquals("ok", folder.input("01.mp3").use { String(it.readBytes()) })
        assertEquals(listOf("key", "key"), synchronized(first.keys) { first.keys.toList() })
        assertEquals(listOf(null), synchronized(next.keys) { next.keys.toList() })
      }
    }
  }
}
