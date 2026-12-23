package app.lelap.library

import app.lelap.netfs.PlainHttp
import app.lelap.netfs.PlainHttpRefused
import java.io.File
import java.net.InetAddress
import java.net.ServerSocket
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Test

class RemoteFileTest {
  // Only this name is a server the listener added; "localhost" stands for any other host.
  init {
    PlainHttp.use(setOf("127.0.0.1"))
  }

  /** An HTTP server that gives every request the same answer and counts them. */
  private class Server(private val answer: String) : AutoCloseable {
    private val socket = ServerSocket(0, 10, InetAddress.getByName("127.0.0.1"))
    val port get() = socket.localPort
    val requests = AtomicInteger()

    init {
      thread(isDaemon = true) {
        while (!socket.isClosed) {
          val client = runCatching { socket.accept() }.getOrNull() ?: break
          client.use { c ->
            val reader = c.getInputStream().bufferedReader()
            while (!reader.readLine().isNullOrEmpty()) Unit
            requests.incrementAndGet()
            c.getOutputStream().write(answer.toByteArray())
            c.getOutputStream().flush()
          }
        }
      }
    }

    override fun close() = socket.close()
  }

  private val image = "HTTP/1.1 200 OK\r\nContent-Length: 5\r\nConnection: close\r\n\r\nimage"

  private fun redirect(to: String) =
    "HTTP/1.1 302 Found\r\nLocation: $to\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"

  @Test
  fun savesACoverBehindARedirect() {
    val target = File.createTempFile("cover", ".part")
    Server(image).use { server ->
      Server(redirect("http://127.0.0.1:${server.port}/c.jpg")).use { first ->
        RemoteFile.save("http://127.0.0.1:${first.port}/c.jpg", emptyMap(), target)
        assertEquals("image", target.readText())
      }
    }
    target.delete()
  }

  @Test
  fun refusesARedirectToPlainHttpElsewhereBeforeAsking() {
    val target = File.createTempFile("cover", ".part").apply { delete() }
    Server(image).use { elsewhere ->
      Server(redirect("http://localhost:${elsewhere.port}/c.jpg")).use { first ->
        assertThrows(PlainHttpRefused::class.java) {
          RemoteFile.save("http://127.0.0.1:${first.port}/c.jpg", emptyMap(), target)
        }
        assertEquals(0, elsewhere.requests.get())
        assertFalse(target.exists())
      }
    }
  }
}
