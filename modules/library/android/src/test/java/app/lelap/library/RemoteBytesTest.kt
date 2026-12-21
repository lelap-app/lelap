// RemoteBytes against a small server that wants an HTTP Digest login.
package app.lelap.library

import app.lelap.netfs.PlainHttp
import java.net.InetAddress
import java.net.ServerSocket
import java.util.Base64
import kotlin.concurrent.thread
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class RemoteBytesTest {
  // The test servers are plain http on this machine, as a server the listener added at home.
  init {
    PlainHttp.use(setOf("127.0.0.1", "localhost"))
  }

  @Test
  fun readsBehindADigestLoginAndNeverSendsIt() {
    val file = ByteArray(1000) { it.toByte() }
    val seen = mutableListOf<Map<String, String>>()
    val socket = ServerSocket(0, 10, InetAddress.getByName("127.0.0.1"))
    thread(isDaemon = true) {
      while (!socket.isClosed) {
        val client = runCatching { socket.accept() }.getOrNull() ?: break
        client.use { c ->
          val reader = c.getInputStream().bufferedReader()
          reader.readLine() ?: return@use
          val headers = generateSequence { reader.readLine()?.takeIf { it.isNotEmpty() } }
            .associate { it.substringBefore(':').trim().lowercase() to it.substringAfter(':').trim() }
          synchronized(seen) { seen.add(headers) }
          val out = c.getOutputStream()
          if (headers["authorization"]?.startsWith("Digest ") != true) {
            out.write(
              "HTTP/1.1 401 Unauthorized\r\nWWW-Authenticate: Digest realm=\"calibre\", nonce=\"abc\", qop=\"auth\"\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                .toByteArray(),
            )
          } else {
            val (from, to) = headers.getValue("range").removePrefix("bytes=").split("-").map { it.toInt() }
            val end = minOf(to, file.size - 1)
            out.write(
              "HTTP/1.1 206 Partial Content\r\nContent-Range: bytes $from-$end/${file.size}\r\nContent-Length: ${end - from + 1}\r\nConnection: close\r\n\r\n"
                .toByteArray(),
            )
            out.write(file, from, end - from + 1)
          }
          out.flush()
        }
      }
    }
    socket.use {
      val base64 = { text: String -> Base64.getEncoder().encodeToString(text.toByteArray()) }
      val login = mapOf(HttpDigest.LOGIN_HEADER to "${base64("kim")}:${base64("secret")}")
      val bytes = RemoteBytes("http://127.0.0.1:${socket.localPort}/get/m4b/1", login)
      assertEquals(1000L, bytes.size)
      assertArrayEquals(file.copyOfRange(990, 1000), bytes.read(990, 50))
      val requests = synchronized(seen) { seen.toList() }
      assertTrue(requests.none { it.containsKey(HttpDigest.LOGIN_HEADER.lowercase()) })
    }
  }
}
