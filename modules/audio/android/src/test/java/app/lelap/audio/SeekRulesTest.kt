package app.lelap.audio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SeekRulesTest {
  @Test
  fun doesNotRewindAfterAShortPause() {
    assertEquals(0L, SeekRules.rewindOnResume(59_999))
  }

  @Test
  fun rewindsFiveSecondsAfterAMinuteUpToAnHour() {
    assertEquals(5_000L, SeekRules.rewindOnResume(60_000))
    assertEquals(5_000L, SeekRules.rewindOnResume(3_600_000))
  }

  @Test
  fun rewindsFifteenSecondsAfterMoreThanAnHour() {
    assertEquals(15_000L, SeekRules.rewindOnResume(3_600_001))
  }

  @Test
  fun neverRewindsForANegativePause() {
    assertEquals(0L, SeekRules.rewindOnResume(-5))
  }

  private val durations = listOf(60_000L, 60_000L, 60_000L)

  @Test
  fun skipsWithinAFile() {
    assertEquals(1 to 40_000L, SeekRules.skip(1, 10_000, 30_000, durations))
    assertEquals(1 to 0L, SeekRules.skip(1, 30_000, -30_000, durations))
  }

  @Test
  fun skipsBackIntoThePreviousFile() {
    assertEquals(0 to 40_000L, SeekRules.skip(1, 10_000, -30_000, durations))
  }

  @Test
  fun skipsForwardIntoTheNextFile() {
    assertEquals(2 to 10_000L, SeekRules.skip(1, 40_000, 30_000, durations))
  }

  @Test
  fun stopsAtTheStartAndEndOfTheBook() {
    assertEquals(0 to 0L, SeekRules.skip(0, 10_000, -30_000, durations))
    assertEquals(2 to 60_000L, SeekRules.skip(2, 50_000, 30_000, durations))
  }

  @Test
  fun staysInTheFileWhenADurationIsUnknown() {
    assertEquals(1 to 0L, SeekRules.skip(1, 10_000, -30_000, listOf(0L, 60_000L)))
    assertEquals(0 to 70_000L, SeekRules.skip(0, 40_000, 30_000, listOf(0L, 60_000L)))
  }

  @Test
  fun rewindsTheStartOfABookPlayedAfterAPause() {
    assertEquals(95_000L, SeekRules.resumePosition(100_000, pausedAt = 0, now = 120_000, smartRewind = true))
    assertEquals(100_000L, SeekRules.resumePosition(100_000, pausedAt = 0, now = 120_000, smartRewind = false))
    assertEquals(100_000L, SeekRules.resumePosition(100_000, pausedAt = null, now = 120_000, smartRewind = true))
    assertEquals(0L, SeekRules.resumePosition(2_000, pausedAt = 0, now = 10_000_000, smartRewind = true))
  }

  @Test
  fun startsAnEpisodeAfterItsIntroAndNeverRewindsBackIntoIt() {
    assertEquals(30_000L, SeekRules.startPosition(0, 0, null, 0, smartRewind = true, introMs = 30_000))
    assertEquals(30_000L, SeekRules.startPosition(0, 35_000, pausedAt = 0, now = 10_000_000, smartRewind = true, introMs = 30_000))
    assertEquals(585_000L, SeekRules.startPosition(0, 600_000, pausedAt = 0, now = 10_000_000, smartRewind = true, introMs = 30_000))
    assertEquals(0L, SeekRules.startPosition(1, 0, null, 0, smartRewind = true, introMs = 30_000))
  }

  @Test
  fun keepsAPlaceSavedInsideTheIntro() {
    assertEquals(10_000L, SeekRules.startPosition(0, 10_000, null, 0, smartRewind = true, introMs = 30_000))
    assertEquals(5_000L, SeekRules.startPosition(0, 10_000, pausedAt = 0, now = 120_000, smartRewind = true, introMs = 30_000))
    assertEquals(0L, SeekRules.trimmedStart(0, 3_000, 5_000, 30_000))
  }

  @Test
  fun endsAnEpisodeWhereItsOutroStarts() {
    assertEquals(1_740_000L, SeekRules.outroStart(1_800_000, 60_000, 30_000, singleFile = true))
    assertNull(SeekRules.outroStart(1_800_000, 0, 0, singleFile = true))
    assertNull(SeekRules.outroStart(150_000, 60_000, 60_000, singleFile = true))
    assertEquals(90_000L, SeekRules.outroStart(150_000, 60_000, 60_000, singleFile = false))
  }

  @Test
  fun aSeekPastAnUnmeasuredPartGoesOnIntoTheNextParts() {
    // Part 2 of four had no length; the seek was meant 100 s into it.
    val lengths = listOf(60_000L, 0L, 30_000L, 0L)
    assertNull(SeekRules.pastPart(lengths, 1, 20_000L, 40_000L))
    assertNull(SeekRules.pastPart(lengths, 1, 20_000L, 0L))
    assertEquals(2 to 10_000L, SeekRules.pastPart(lengths, 1, 50_000L, 40_000L))
    assertEquals(3 to 30_000L, SeekRules.pastPart(lengths, 1, 100_000L, 40_000L))
  }

  @Test
  fun aSeekPastTheLastPartStopsAtTheBooksEnd() {
    assertEquals(1 to 40_000L, SeekRules.pastPart(listOf(60_000L, 0L), 1, 90_000L, 40_000L))
    assertEquals(1 to 30_000L, SeekRules.pastPart(listOf(0L, 30_000L), 0, 90_000L, 40_000L))
  }

  @Test
  fun aSeekPastAPartOpenedAheadGoesOnIntoTheNext() {
    val lengths = listOf(60_000L, 60_000L, 0L, 0L)
    assertEquals(2 to 30_000L, SeekRules.reach(lengths, 1, 90_000L))
    // Inside the part, or in one nobody knows yet, the seek stays as it is.
    assertEquals(1 to 20_000L, SeekRules.reach(lengths, 1, 20_000L))
    assertEquals(2 to 90_000L, SeekRules.reach(lengths, 2, 90_000L))
    // The end of the book stays the end.
    assertEquals(1 to 60_000L, SeekRules.reach(listOf(60_000L, 60_000L), 1, 60_000L))
  }
}
