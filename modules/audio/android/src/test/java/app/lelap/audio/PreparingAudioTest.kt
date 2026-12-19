package app.lelap.audio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PreparingAudioTest {
  private val now = 1_700_000_000_000L

  @Test fun `waits as long as Retry-After says on a 503`() {
    assertEquals(30_000L, PreparingAudio.delayMs(503, "30", now, now))
    assertEquals(5_000L, PreparingAudio.delayMs(503, "0", now, now))
  }

  @Test fun `is not preparing without a 503 and a readable Retry-After`() {
    assertNull(PreparingAudio.delayMs(503, null, now, now))
    assertNull(PreparingAudio.delayMs(503, "soon", now, now))
    assertNull(PreparingAudio.delayMs(500, "30", now, now))
    assertNull(PreparingAudio.delayMs(null, "30", now, now))
  }

  @Test fun `stops asking 10 minutes after the first answer`() {
    val late = now + PreparingAudio.WAIT_MS - 30_000L
    assertEquals(30_000L, PreparingAudio.delayMs(503, "30", now, late))
    assertNull(PreparingAudio.delayMs(503, "31", now, late))
    // An hour's wait never fits.
    assertNull(PreparingAudio.delayMs(503, "3600", now, now))
  }

  @Test fun `reads an HTTP date`() {
    // 2023-11-14T22:13:20Z is `now`.
    assertEquals(60L, PreparingAudio.retryAfterSeconds("Tue, 14 Nov 2023 22:14:20 GMT", now))
  }

  @Test fun `other rules count only failures that weren't preparing answers`() {
    assertEquals(1, PreparingAudio.errorsBesides(25, 24))
    assertEquals(2, PreparingAudio.errorsBesides(26, 24))
    // After Media3 reset its count on progress, the old answers no longer count.
    assertEquals(1, PreparingAudio.errorsBesides(2, 24))
  }

  @Test fun `only the error the wait ended with says the source was still preparing`() {
    val ended = java.io.IOException("503")
    assertEquals(true, PreparingAudio.endedBy(RuntimeException("player", RuntimeException(ended)), ended))
    // The part that played failed for its own reason before the waited-for one was reached.
    assertEquals(false, PreparingAudio.endedBy(RuntimeException("player", java.io.IOException("503")), ended))
    assertEquals(false, PreparingAudio.endedBy(RuntimeException("player"), null))
  }
}
