package app.lelap.netfs

import java.io.IOException
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread
import okhttp3.Dns
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class AddonFetchTest {
  private lateinit var server: MockWebServer

  @Before
  fun start() {
    server = MockWebServer()
    server.start(InetAddress.getByName("127.0.0.1"), 0)
    // The test server is plain http at home, as a server the listener added.
    PlainHttp.use(setOf("127.0.0.1"))
  }

  @After
  fun stop() {
    server.shutdown()
    PlainHttp.use(emptySet())
  }

  @Test
  fun refusesPlainHttpToAHostNotListed() {
    PlainHttp.use(emptySet())
    server.enqueue(MockResponse().setBody("{}"))
    assertThrows(PlainHttpRefused::class.java) { fetch(at("/a"), localNetwork = true) }
    assertEquals(0, server.requestCount)
  }

  private fun at(path: String) = "http://127.0.0.1:${server.port}$path"

  private fun fetch(
    url: String,
    localNetwork: Boolean,
    maxBytes: Long = 1_000,
    dns: Dns = Dns.SYSTEM,
  ) = AddonFetch(dns).fetch(url, "GET", mapOf("X-Token" to "t"), null, 5_000, maxBytes, localNetwork)

  @Test
  fun tellsPublicAddressesFromTheHomeNetwork() {
    val public = listOf("93.184.216.34", "2606:2800:220:1::1", "64:ff9b::5db8:d822", "8.8.8.8")
    val private = listOf(
      "127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1",
      "0.0.0.0", "224.0.0.251", "::1", "::", "fd00::1", "fe80::1", "ff02::fb",
      "::ffff:192.168.1.1", "64:ff9b::c0a8:0101", "2002:c0a8:0101::1",
    )
    for (a in public) assertTrue(a, AddonFetch.isPublic(InetAddress.getByName(a)))
    for (a in private) assertFalse(a, AddonFetch.isPublic(InetAddress.getByName(a)))
  }

  @Test
  fun readsIpLiteralsOnly() {
    assertEquals(InetAddress.getByName("::1"), AddonFetch.literal("[::1]"))
    assertEquals(InetAddress.getByName("10.0.0.1"), AddonFetch.literal("10.0.0.1"))
    assertNull(AddonFetch.literal("nas.local"))
  }

  @Test
  fun refusesADeclaredHostOnTheHomeNetwork() {
    server.enqueue(MockResponse().setBody("router"))
    // Written as an address, and a name that resolves to one.
    assertThrows(PrivateAddressException::class.java) { fetch(at("/"), localNetwork = false) }
    val rebinding = object : Dns {
      override fun lookup(hostname: String) = listOf(InetAddress.getByName("127.0.0.1"))
    }
    assertThrows(PrivateAddressException::class.java) {
      fetch("http://api.example:${server.port}/", localNetwork = false, dns = rebinding)
    }
    assertEquals(0, server.requestCount)
  }

  @Test
  fun reachesAnAddressTheListenerTyped() {
    server.enqueue(
      MockResponse()
        .setBody("ok")
        .addHeader("Content-Type", "text/plain; charset=utf-8")
        .addHeader("Set-Cookie", "a=1")
        .addHeader("Set-Cookie", "b=2")
        .addHeader("X-Secret", "hidden"),
    )
    val answer = fetch(at("/"), localNetwork = true)
    assertEquals(200, answer.status)
    assertEquals("ok", answer.text)
    assertEquals("a=1, b=2", answer.headers["set-cookie"])
    assertEquals("text/plain; charset=utf-8", answer.headers["content-type"])
    assertNull(answer.headers["x-secret"])
    assertEquals("t", server.takeRequest().getHeader("X-Token"))
  }

  @Test
  fun neitherFollowsRedirectsNorSendsCookies() {
    server.enqueue(MockResponse().setResponseCode(302).addHeader("Location", "/other").addHeader("Set-Cookie", "s=1"))
    server.enqueue(MockResponse().setBody("second"))
    val fetcher = AddonFetch()
    val first = fetcher.fetch(at("/"), "GET", emptyMap(), null, 5_000, 1_000, true)
    assertEquals(302, first.status)
    fetcher.fetch(at("/again"), "GET", emptyMap(), null, 5_000, 1_000, true)
    server.takeRequest()
    val again = server.takeRequest()
    assertEquals("/again", again.path)
    assertNull(again.getHeader("Cookie"))
  }

  @Test
  fun refusesAnAnswerOverTheCap() {
    server.enqueue(MockResponse().setBody("x".repeat(2_000)))
    assertThrows(TooLargeException::class.java) { fetch(at("/"), localNetwork = true) }
    // Without a length, too: the body is read only one byte past the cap.
    server.enqueue(MockResponse().setChunkedBody("y".repeat(2_000), 100))
    assertThrows(TooLargeException::class.java) { fetch(at("/"), localNetwork = true) }
  }

  /**
   * A server of plain sockets: [answer] gets a connection, its request's line, the number of
   * requests it has read there and says whether the connection stays open. MockWebServer speaks
   * only HTTP/1.1.
   */
  private class RawServer(private val answer: (Socket, String, Int) -> Boolean) : AutoCloseable {
    private val listener = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
    val connections = AtomicInteger()
    val requests = AtomicInteger()
    val url = "http://127.0.0.1:${listener.localPort}"

    init {
      thread(isDaemon = true) {
        while (true) {
          val socket = runCatching { listener.accept() }.getOrNull() ?: break
          connections.incrementAndGet()
          thread(isDaemon = true) { runCatching { socket.use(::serve) } }
        }
      }
    }

    private fun serve(socket: Socket) {
      val reader = socket.getInputStream().bufferedReader()
      var here = 0
      while (true) {
        val line = reader.readLine() ?: return
        var length = 0
        while (true) {
          val header = reader.readLine() ?: return
          if (header.isEmpty()) break
          if (header.startsWith("Content-Length:", ignoreCase = true)) length = header.substringAfter(':').trim().toInt()
        }
        repeat(length) { reader.read() }
        requests.incrementAndGet()
        if (!answer(socket, line, ++here)) return
      }
    }

    override fun close() = listener.close()
  }

  private fun reply(socket: Socket, protocol: String, body: String, vararg headers: String) {
    val head = listOf("$protocol 200 OK", "Content-Length: ${body.length}", *headers)
    socket.getOutputStream().write((head.joinToString("\r\n") + "\r\n\r\n" + body).toByteArray())
  }

  private fun AddonFetch.ask(url: String, method: String = "GET", body: String? = null) =
    fetch(url, method, emptyMap(), body, 5_000, 1_000, true)

  @Test
  fun readsFolderAfterFolderFromAServerThatClosesWithoutSayingSo() {
    // As `python3 -m http.server` does: HTTP/1.0, no Connection header, one answer a connection.
    RawServer { socket, line, _ ->
      reply(socket, "HTTP/1.0", line.split(' ')[1])
      false
    }.use { python ->
      val fetcher = AddonFetch()
      for (i in 1..20) assertEquals("/$i/", fetcher.ask("${python.url}/$i/").text)
      assertEquals(20, python.requests.get())
    }
  }

  @Test
  fun readsAgainAfterAServerClosedAConnectionItKept() {
    // HTTP/1.1 servers close an idle connection too, after a few seconds of their choosing.
    RawServer { socket, line, _ ->
      reply(socket, "HTTP/1.1", line.split(' ')[1])
      false
    }.use { idle ->
      val fetcher = AddonFetch()
      for (i in 1..5) assertEquals("/$i/", fetcher.ask("${idle.url}/$i/").text)
      assertEquals(5, idle.requests.get())
    }
  }

  @Test
  fun keepsOneConnectionToAServerThatKeepsIt() {
    for ((protocol, headers) in listOf("HTTP/1.1" to emptyArray(), "HTTP/1.0" to arrayOf("Connection: keep-alive"))) {
      RawServer { socket, line, _ ->
        reply(socket, protocol, line.split(' ')[1], *headers)
        true
      }.use { kept ->
        val fetcher = AddonFetch()
        for (i in 1..5) assertEquals("/$i/", fetcher.ask("${kept.url}/$i/").text)
        assertEquals(protocol, 1, kept.connections.get())
      }
    }
  }

  @Test
  fun neverSendsAChangeTwice() {
    // The server reads the second request on the connection, then closes it without an answer: it
    // may have done what was asked, so only a request that changes nothing goes out again.
    RawServer { socket, _, here ->
      if (here == 1) reply(socket, "HTTP/1.1", "ok")
      here == 1
    }.use { dropping ->
      val fetcher = AddonFetch()
      assertEquals("ok", fetcher.ask("${dropping.url}/").text)
      assertThrows(IOException::class.java) { fetcher.ask("${dropping.url}/", "POST", "x") }
      assertEquals(2, dropping.requests.get())
    }
  }
}
