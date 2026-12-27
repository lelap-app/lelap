// When Play starts a book or episode over instead of finishing it once more.
package app.lelap.audio

/**
 * The app gives a finished book its start (`startsOver` in `@lelap/core`). These are the ways that
 * pass the app by: Play on a book that ended in the player, the journal after the service was gone
 * (widget, headphones, car), a book that ended since the app last listed it for the car, and one
 * that ended on a receiver.
 */
object StartOver {
  /** As in `@lelap/core`: rounding, and a player that stops a moment short of the end. */
  private const val AT_END_MS = 2_000L

  /**
   * Where a book that ended begins: its first file, past the intro; its own file for one episode
   * played alone; the first episode not played in a book shown as a podcast, whose last one ended.
   */
  fun beginning(playlist: BookPlaylist): Pair<Int, Long> {
    if (playlist.alone) return playlist.files.lastIndex to 0L
    if (playlist.skipsPlayed) {
      val next = playlist.files.dropLast(1).indexOfFirst { !it.played }
      if (next >= 0) return next to playlist.files[next].leftAtMs.coerceAtLeast(0L)
    }
    return 0 to playlist.introMs.coerceAtLeast(0L)
  }

  /** Where the journal's book resumes: its place, or the beginning when that is the book's end. */
  fun resume(entry: JournalEntry, playlist: BookPlaylist): Pair<Int, Long>? {
    val index = playlist.files.indexOfFirst { it.location == entry.fileLocation }
    if (index < 0) return null
    return if (atEnd(entry, playlist, index)) beginning(playlist) else index to entry.filePositionMs
  }

  /**
   * Where a skip in the journal's book starts, with nothing loaded: its place, also at the end for
   * Back. Null for Forward there, where nothing lies ahead and loading it would finish it again.
   */
  fun skipFrom(entry: JournalEntry, playlist: BookPlaylist, forward: Boolean): Pair<Int, Long>? {
    val index = playlist.files.indexOfFirst { it.location == entry.fileLocation }
    if (index < 0 || (forward && atEnd(entry, playlist, index))) return null
    return index to entry.filePositionMs
  }

  private fun atEnd(entry: JournalEntry, playlist: BookPlaylist, index: Int): Boolean {
    val length = playlist.files[index].durationMs
    return entry.ended ||
      (index == playlist.files.lastIndex && length > AT_END_MS && entry.filePositionMs >= length - AT_END_MS)
  }

  /**
   * Where the phone's player takes a book back from a receiver: the receiver's place, or the
   * beginning when the book [ended] there. A live stream that stopped has no end.
   */
  fun handedBack(playlist: BookPlaylist, index: Int, positionMs: Long, ended: Boolean): Pair<Int, Long> =
    if (ended && !playlist.live) beginning(playlist) else index to positionMs

  /** [load] from the beginning when the book ended ([finished], not folded in yet) after its place. */
  fun unlessFinished(load: BookLoad, finished: List<Finished>): BookLoad {
    val since = load.pausedAt ?: 0L
    if (finished.none { it.bookId == load.playlist.bookId && it.at >= since }) return load
    val (index, position) = beginning(load.playlist)
    return load.copy(startIndex = index, startPositionMs = position)
  }

  /**
   * What the journal keeps for a book that ended and had its files switched: it waits at its start
   * then, but its place stays the [end] until [live], the player's own, has moved.
   */
  fun placeKept(end: JournalEntry?, live: JournalEntry): JournalEntry =
    if (end != null && end.bookId == live.bookId && end.savedAt == live.savedAt) end else live
}
