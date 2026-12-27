// Play on something that ended starts it over, however it is started without the app.
package app.lelap.audio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class StartOverTest {
  private val hour = 3_600_000L
  private val book = BookPlaylist(
    bookId = "book",
    title = "Book",
    author = null,
    coverUri = null,
    files = List(3) { BookFile("https://x/$it.mp3", "loc-$it", "Part $it", hour) },
    chapters = emptyList(),
    speed = 1f,
  )

  private fun at(location: String, positionMs: Long, ended: Boolean = false) =
    JournalEntry("book", location, positionMs, savedAt = 1_000, ended = ended)

  @Test fun `a book begins at its first file, past the intro`() {
    assertEquals(0 to 0L, StartOver.beginning(book))
    assertEquals(0 to 15_000L, StartOver.beginning(book.copy(introMs = 15_000)))
  }

  @Test fun `one episode played alone begins at its own file`() {
    assertEquals(2 to 0L, StartOver.beginning(book.copy(alone = true)))
  }

  @Test fun `a book shown as a podcast goes on to an episode not played`() {
    val files = listOf(book.files[0].copy(played = true), book.files[1].copy(leftAtMs = 9_000), book.files[2])
    assertEquals(1 to 9_000L, StartOver.beginning(book.copy(skipsPlayed = true, files = files)))
    assertEquals(0 to 0L, StartOver.beginning(book.copy(skipsPlayed = true, files = book.files.map { it.copy(played = true) })))
  }

  @Test fun `a journal at the book's end resumes at the beginning`() {
    assertEquals(0 to 0L, StartOver.resume(at("loc-2", hour), book))
    // A feed's length can be minutes past the real end: the service saw it end.
    assertEquals(0 to 0L, StartOver.resume(at("loc-2", hour - 180_000, ended = true), book))
  }

  @Test fun `any other place resumes where it is`() {
    assertEquals(2 to hour - 10_000, StartOver.resume(at("loc-2", hour - 10_000), book))
    assertEquals(1 to hour, StartOver.resume(at("loc-1", hour), book))
    assertNull(StartOver.resume(at("gone", 5), book))
  }

  @Test fun `a book that ended since the app listed it starts over from the car`() {
    val listed = BookLoad(book, 1, 600_000, pausedAt = 500)
    val start = StartOver.unlessFinished(listed, listOf(Finished("book", at = 900)))
    assertEquals(0 to 0L, start.startIndex to start.startPositionMs)
    // Heard again after that finish, another book's finish, or none: its place.
    assertEquals(listed, StartOver.unlessFinished(listed, listOf(Finished("book", at = 400), Finished("other", at = 900))))
  }

  @Test fun `the end survives the journal, and older journals have none`() {
    val entry = at("loc-2", 5, ended = true)
    assertEquals(entry, PositionJournal.decodeEntry(PositionJournal.encodeEntry(entry)))
    val old = """{"bookId":"book","fileLocation":"loc-2","filePositionMs":5,"savedAt":9}"""
    assertTrue(PositionJournal.decodeEntry(old)?.ended == false)
  }

  @Test fun `the end stays the journal's place until the book moves again`() {
    val end = at("loc-2", hour, ended = true)
    // Its files were switched, so it waits at its start: nobody listened to that.
    assertEquals(end, StartOver.placeKept(end, at("loc-0", 0)))
    val played = at("loc-0", 10_000).copy(savedAt = 2_000)
    assertEquals(played, StartOver.placeKept(end, played))
    val other = at("loc-0", 0).copy(bookId = "other")
    assertEquals(other, StartOver.placeKept(end, other))
    assertEquals(other, StartOver.placeKept(null, other))
  }

  @Test fun `a book that ended on a receiver comes back to the phone at its beginning`() {
    assertEquals(0 to 0L, StartOver.handedBack(book, 2, hour, ended = true))
    // Its outro ended it: the phone would play that on.
    assertEquals(0 to 15_000L, StartOver.handedBack(book.copy(introMs = 15_000), 2, hour - 90_000, ended = true))
    assertEquals(2 to 0L, StartOver.handedBack(book.copy(alone = true), 2, hour, ended = true))
  }

  @Test fun `any other book comes back at the receiver's place`() {
    assertEquals(2 to hour - 90_000, StartOver.handedBack(book, 2, hour - 90_000, ended = false))
    // A station that went off air has no end.
    assertEquals(0 to 90_000L, StartOver.handedBack(book.copy(live = true), 0, 90_000, ended = true))
  }

  @Test fun `Forward has nowhere to go in a journal's book that had ended`() {
    assertNull(StartOver.skipFrom(at("loc-2", hour), book, forward = true))
    assertNull(StartOver.skipFrom(at("loc-2", hour - 180_000, ended = true), book, forward = true))
    // Back hears the last seconds again.
    assertEquals(2 to hour, StartOver.skipFrom(at("loc-2", hour), book, forward = false))
  }

  @Test fun `a skip in any other journal's book goes from its place`() {
    assertEquals(1 to 600_000L, StartOver.skipFrom(at("loc-1", 600_000), book, forward = true))
    assertNull(StartOver.skipFrom(at("gone", 5), book, forward = false))
  }
}
