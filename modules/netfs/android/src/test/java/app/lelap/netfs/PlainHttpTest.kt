package app.lelap.netfs

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PlainHttpTest {
  private val hosts = setOf("192.168.1.20", "nas.local", "fd00::5", "example.org")

  @Test fun httpsAndOtherSchemesPass() {
    assertTrue(PlainHttp.allowed("https://feeds.example.net/rss", hosts))
    assertTrue(PlainHttp.allowed("file:///data/x.jpg", hosts))
    assertTrue(PlainHttp.allowed("smb://10.0.0.9/books", hosts))
  }

  @Test fun httpOnlyToListedHomeHosts() {
    assertTrue(PlainHttp.allowed("http://192.168.1.20:8096/Items", hosts))
    assertTrue(PlainHttp.allowed("http://NAS.local/dav/a.mp3", hosts))
    assertTrue(PlainHttp.allowed("http://[fd00::5]:4533/rest/ping", hosts))
    assertFalse(PlainHttp.allowed("http://192.168.1.21/", hosts))
    assertFalse(PlainHttp.allowed("http://feeds.example.net/rss", hosts))
  }

  @Test fun aPublicAddressWrittenOutIsNeverTrusted() {
    assertFalse(PlainHttp.allowed("http://8.8.8.8/", setOf("8.8.8.8")))
  }

  @Test fun nothingListedRefusesEveryHttp() {
    assertFalse(PlainHttp.allowed("http://192.168.1.20/", emptySet()))
    assertFalse(PlainHttp.allowed("http://not a url", emptySet()))
  }
}
