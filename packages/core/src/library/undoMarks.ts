// Taking back a mark on a book: finished, not started or did not finish.
import { and, eq } from 'drizzle-orm';

import type { Db } from '../db';
import { libraryEntries, progress } from '../schema';
import { presentFiles } from './bookFiles';
import { episodesBefore, type EpisodesBefore, tracksEpisodes, undoEpisodes } from './folderPodcast';

export type MarksBefore = {
  bookId: string;
  lastPlayedAt: number | null;
  finishedAt: number | null;
  abandonedAt: number | null;
  place: { fileLocation: string; filePositionMs: number; bookPositionMs: number } | null;
  /** For a book with a mark per file (M157): those marks. */
  episodes: EpisodesBefore | null;
};

const marksOf = (db: Db, profileId: string, bookId: string) =>
  db
    .select({
      lastPlayedAt: libraryEntries.lastPlayedAt,
      finishedAt: libraryEntries.finishedAt,
      abandonedAt: libraryEntries.abandonedAt,
    })
    .from(libraryEntries)
    .where(and(eq(libraryEntries.profileId, profileId), eq(libraryEntries.bookId, bookId)))
    .get() ?? { lastPlayedAt: null, finishedAt: null, abandonedAt: null };

const placeOf = (db: Db, profileId: string, bookId: string) =>
  db
    .select({
      fileLocation: progress.fileLocation,
      filePositionMs: progress.filePositionMs,
      bookPositionMs: progress.bookPositionMs,
    })
    .from(progress)
    .where(and(eq(progress.profileId, profileId), eq(progress.bookId, bookId)))
    .get() ?? null;

/** A book's marks and place now, to keep before changing them and put back with `undoMarks`. */
export function marksBefore(db: Db, profileId: string, bookId: string): MarksBefore {
  return {
    bookId,
    ...marksOf(db, profileId, bookId),
    place: placeOf(db, profileId, bookId),
    episodes: tracksEpisodes(db, profileId, bookId)
      ? episodesBefore(
          db,
          profileId,
          bookId,
          presentFiles(db, bookId).map((f) => f.location),
        )
      : null,
  };
}

/**
 * Puts a book's marks back as `before` kept them, and the place that “not started” moved to the
 * beginning. Listening since then stays. Dated now, so the undo wins on every synced device too.
 */
export function undoMarks(db: Db, profileId: string, before: MarksBefore, now: number): void {
  db.transaction((tx) => {
    const { bookId, place, finishedAt, abandonedAt } = before;
    const current = placeOf(tx, profileId, bookId);
    const heardAt = marksOf(tx, profileId, bookId).lastPlayedAt ?? 0;
    if (before.episodes) {
      const heardSince = heardAt > (before.lastPlayedAt ?? 0);
      let parts = { ...before.episodes.parts };
      if (heardSince && current) {
        // The episode heard then was left at the book's place, which now is another's.
        if (place) {
          parts[place.fileLocation] = {
            played: parts[place.fileLocation]?.played ?? null,
            positionMs: place.filePositionMs,
            at: now,
          };
        }
        parts = Object.fromEntries(
          Object.entries(parts).filter(([location]) => location !== current.fileLocation),
        );
      }
      undoEpisodes(
        tx,
        profileId,
        {
          bookId,
          parts,
          place: heardSince ? null : before.episodes.place,
        },
        now,
      );
    }
    if (place && current && place.bookPositionMs > 0 && current.bookPositionMs === 0) {
      tx.update(progress)
        .set({ ...place, updatedAt: now })
        .where(and(eq(progress.profileId, profileId), eq(progress.bookId, bookId)))
        .run();
    }
    const played = Math.max(before.lastPlayedAt ?? 0, heardAt);
    const entry = {
      lastPlayedAt: played > 0 ? played : null,
      finishedAt,
      abandonedAt,
      updatedAt: now,
    };
    tx.insert(libraryEntries)
      .values({ profileId, bookId, ...entry })
      .onConflictDoUpdate({
        target: [libraryEntries.profileId, libraryEntries.bookId],
        set: entry,
      })
      .run();
  });
}
