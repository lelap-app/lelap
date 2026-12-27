import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';

import { createTestDb } from '../test/db';
import { seedBook } from '../test/seed';
import type { Db } from './db';
import { createProfile, deleteProfile, DEFAULT_PROFILE_ID as ME } from './profiles';
import {
  finishedSince,
  foldPlaces,
  markNotStarted,
  resumePoint,
  saveProgress,
  startsOver,
} from './progress';
import { listeningStatus } from './library/byProgress';
import { showAsPodcast } from './library/folderPodcast';
import { continueListening, getBook, setAbandoned, setFinished } from './library/queries';
import { bookFiles, books, libraryEntries, progress } from './schema';

const FILES = [
  { location: 'a', durationMs: 1000 },
  { location: 'b', durationMs: 2000 },
  { location: 'c', durationMs: 3000 },
];

describe('progress', () => {
  let db: Db;
  let bookId: string;

  beforeEach(() => {
    db = createTestDb();
    bookId = seedBook(db, 'Book', FILES);
  });

  it('resumes where it was saved', () => {
    saveProgress(db, ME, { bookId, fileLocation: 'b', filePositionMs: 500, savedAt: 10 });
    expect(resumePoint(db, ME, bookId)).toEqual({ index: 1, location: 'b', positionMs: 500 });
    expect(db.select().from(progress).get()?.bookPositionMs).toBe(1500);
  });

  it('records when the book was last played', () => {
    saveProgress(db, ME, { bookId, fileLocation: 'a', filePositionMs: 1, savedAt: 42 });
    expect(db.select().from(libraryEntries).get()?.lastPlayedAt).toBe(42);
  });

  it('keeps the time of an unchanged place, so a newer synced place still wins', () => {
    saveProgress(db, ME, { bookId, fileLocation: 'b', filePositionMs: 500, savedAt: 10 });
    expect(
      saveProgress(db, ME, { bookId, fileLocation: 'b', filePositionMs: 500, savedAt: 99 }),
    ).toBe(false);
    expect(db.select().from(progress).get()?.updatedAt).toBe(10);
  });

  it('ignores an entry older than the stored progress', () => {
    saveProgress(db, ME, { bookId, fileLocation: 'c', filePositionMs: 100, savedAt: 20 });
    saveProgress(db, ME, { bookId, fileLocation: 'a', filePositionMs: 0, savedAt: 10 });
    expect(resumePoint(db, ME, bookId)).toEqual({ index: 2, location: 'c', positionMs: 100 });
  });

  it('follows the saved file when the book’s files are reordered', () => {
    saveProgress(db, ME, { bookId, fileLocation: 'b', filePositionMs: 700, savedAt: 10 });
    db.update(bookFiles).set({ idx: 3 }).where(eq(bookFiles.location, 'b')).run();
    expect(resumePoint(db, ME, bookId)).toEqual({ index: 2, location: 'b', positionMs: 700 });
  });

  it('falls back to the book offset when the saved file is gone', () => {
    saveProgress(db, ME, { bookId, fileLocation: 'b', filePositionMs: 700, savedAt: 10 });
    db.update(bookFiles).set({ missingSince: 11 }).where(eq(bookFiles.location, 'b')).run();
    expect(resumePoint(db, ME, bookId)).toEqual({ index: 1, location: 'c', positionMs: 700 });
  });

  it('folds the player’s places into the profile each was played under', () => {
    const siti = createProfile(db, { name: 'Siti', avatar: null, kids: false }, 1, () => 'siti');
    const mine = { bookId, fileLocation: 'b', filePositionMs: 500, savedAt: 10, profileId: ME };
    // The listener switched to Siti, whose book the player holds by the time this is folded.
    expect(foldPlaces(db, siti, [mine])).toEqual([{ place: mine, profile: ME }]);
    expect(resumePoint(db, ME, bookId)?.positionMs).toBe(500);
    expect(resumePoint(db, siti, bookId)).toEqual({ index: 0, location: 'a', positionMs: 0 });

    // A place from before places named a listener goes to the one the player plays for.
    const unnamed = { bookId, fileLocation: 'c', filePositionMs: 7, savedAt: 20 };
    expect(foldPlaces(db, siti, [unnamed])).toEqual([{ place: unnamed, profile: siti }]);

    // Nobody's once the listener is deleted.
    deleteProfile(db, siti, 30);
    expect(foldPlaces(db, ME, [{ ...mine, savedAt: 40, profileId: siti }])).toEqual([]);
    expect(resumePoint(db, ME, bookId)?.positionMs).toBe(500);
  });

  it('lets a save from the app win over a later clock reading', () => {
    saveProgress(
      db,
      ME,
      { bookId, fileLocation: 'c', filePositionMs: 100, savedAt: 2_000_000 },
      'journal',
    );
    saveProgress(
      db,
      ME,
      { bookId, fileLocation: 'b', filePositionMs: 5, savedAt: 1_000_000 },
      'app',
    );
    expect(resumePoint(db, ME, bookId)).toEqual({ index: 1, location: 'b', positionMs: 5 });
  });

  it('keeps the book offset when saving in a file that is missing', () => {
    saveProgress(db, ME, { bookId, fileLocation: 'b', filePositionMs: 500, savedAt: 10 });
    db.update(bookFiles).set({ missingSince: 11 }).where(eq(bookFiles.location, 'b')).run();
    saveProgress(db, ME, { bookId, fileLocation: 'b', filePositionMs: 600, savedAt: 12 });
    expect(db.select().from(progress).get()?.bookPositionMs).toBe(1500);
  });

  it('starts a book without progress at the beginning', () => {
    expect(resumePoint(db, ME, bookId)).toEqual({ index: 0, location: 'a', positionMs: 0 });
  });

  it('has no place to start a book with no files on disk', () => {
    saveProgress(db, ME, { bookId, fileLocation: 'b', filePositionMs: 500, savedAt: 10 });
    db.update(bookFiles).set({ missingSince: 11 }).run();
    expect(resumePoint(db, ME, bookId)).toBeNull();
  });

  it('ignores a journal entry for an unknown book', () => {
    expect(() =>
      saveProgress(db, ME, {
        bookId: 'gone',
        fileLocation: 'nowhere',
        filePositionMs: 1,
        savedAt: 1,
      }),
    ).not.toThrow();
    expect(db.select().from(progress).all()).toEqual([]);
  });

  describe('Play on something finished', () => {
    const T = 1_000_000;
    const HOUR = 3_600_000;
    const START = { index: 0, location: 'a', positionMs: 0 };
    let long: string;
    const LONG_START = { index: 0, location: 'x', positionMs: 0 };
    const place = (filePositionMs: number, savedAt: number, fileLocation = 'y') =>
      saveProgress(db, ME, { bookId: long, fileLocation, filePositionMs, savedAt }, 'app');

    beforeEach(() => {
      long = seedBook(db, 'Long', [
        { location: 'x', durationMs: HOUR },
        { location: 'y', durationMs: HOUR },
      ]);
    });

    it('starts over once it played to its end', () => {
      place(HOUR, T);
      setFinished(db, ME, long, true, T);
      expect(resumePoint(db, ME, long)).toEqual(LONG_START);
      expect(startsOver(db, ME, long)).toBe(true);
    });

    it('starts over at the end also without the mark', () => {
      place(HOUR - 500, T);
      expect(resumePoint(db, ME, long)).toEqual(LONG_START);
    });

    it('starts over when it was marked finished part way', () => {
      place(600_000, T);
      setFinished(db, ME, long, true, T + 60_000);
      expect(resumePoint(db, ME, long)).toEqual(LONG_START);
    });

    it('starts over when its real end comes before the length its feed gave', () => {
      // The player saves the place it ended at a moment after the finish.
      setFinished(db, ME, long, true, T);
      place(HOUR - 180_000, T + 1_500);
      expect(resumePoint(db, ME, long)).toEqual(LONG_START);
    });

    it('resumes once it is really heard again part way', () => {
      setFinished(db, ME, long, true, T);
      place(600_000, T + HOUR, 'x');
      expect(resumePoint(db, ME, long)).toEqual({ index: 0, location: 'x', positionMs: 600_000 });
      expect(startsOver(db, ME, long)).toBe(false);
    });

    it('resumes one heard again whose whole length is not known yet', () => {
      // An add-on's parts are measured as they play; until all are, the book's length is 0.
      const parts = seedBook(db, 'Streamed', [
        { location: 'p1', durationMs: HOUR },
        { location: 'p2', durationMs: 0 },
      ]);
      db.update(books).set({ durationMs: 0 }).where(eq(books.id, parts)).run();
      setFinished(db, ME, parts, true, T);
      expect(startsOver(db, ME, parts)).toBe(true);
      const at = { bookId: parts, fileLocation: 'p1', filePositionMs: 600_000 };
      saveProgress(db, ME, { ...at, savedAt: T + HOUR }, 'app');
      expect(resumePoint(db, ME, parts)?.positionMs).toBe(600_000);
    });

    it('goes on from a place the listener moved to after the finish, also near the end', () => {
      setFinished(db, ME, long, true, T);
      place(HOUR - 20_000, T + HOUR);
      expect(startsOver(db, ME, long, T + HOUR)).toBe(false);
      // The player stands where it was before the finish, or at the end itself.
      expect(startsOver(db, ME, long, T - 1)).toBe(true);
      place(HOUR - 500, T + 2 * HOUR);
      expect(startsOver(db, ME, long, T + 2 * HOUR)).toBe(true);
    });

    it('keeps the last seconds of a book that is not finished', () => {
      place(HOUR - 10_000, T);
      expect(resumePoint(db, ME, long)?.positionMs).toBe(HOUR - 10_000);
    });

    it('goes on at the end of a file that is not the last', () => {
      place(HOUR, T, 'x');
      expect(resumePoint(db, ME, long)).toEqual({ index: 0, location: 'x', positionMs: HOUR });
    });

    it('leaves the mark, the place and the times alone until it plays', () => {
      place(HOUR, T);
      setFinished(db, ME, long, true, T);
      const before = [db.select().from(progress).all(), db.select().from(libraryEntries).all()];
      resumePoint(db, ME, long);
      expect([db.select().from(progress).all(), db.select().from(libraryEntries).all()]).toEqual(
        before,
      );
    });

    it('starts a podcast book over once every episode is played', () => {
      saveProgress(db, ME, { bookId, fileLocation: 'c', filePositionMs: 3000, savedAt: T }, 'app');
      setFinished(db, ME, bookId, true, T);
      showAsPodcast(db, ME, bookId, T + 1);
      expect(resumePoint(db, ME, bookId)).toEqual(START);
    });
  });

  describe('finishedSince', () => {
    const T = 1_000_000;
    const HOUR = 3_600_000;
    let long: string;
    /** Where the player stands, and since when. */
    const stands = (filePositionMs: number, savedAt: number, fileLocation = 'x') => ({
      bookId: long,
      fileLocation,
      filePositionMs,
      savedAt,
    });

    beforeEach(() => {
      long = seedBook(db, 'Long', [
        { location: 'x', durationMs: HOUR },
        { location: 'y', durationMs: HOUR },
      ]);
      saveProgress(db, ME, stands(600_000, T), 'app');
    });

    it('knows a book the player stands part way in that was finished elsewhere since', () => {
      expect(finishedSince(db, ME, stands(600_000, T))).toBe(false);
      saveProgress(db, ME, stands(HOUR, T + HOUR, 'y'));
      setFinished(db, ME, long, true, T + HOUR);
      expect(finishedSince(db, ME, stands(600_000, T))).toBe(true);
    });

    it('leaves a book that was moved, or played to its end, in the player after the finish', () => {
      setFinished(db, ME, long, true, T + HOUR);
      expect(finishedSince(db, ME, stands(600_000, T + 2 * HOUR))).toBe(false);
      // Its own end: the finish is logged a moment after the place stood still.
      expect(finishedSince(db, ME, stands(HOUR - 180_000, T + HOUR - 1_500, 'y'))).toBe(false);
    });

    it('leaves a book that waits at its start, past a podcast’s intro too', () => {
      setFinished(db, ME, long, true, T + HOUR);
      expect(finishedSince(db, ME, stands(0, T))).toBe(false);
      expect(finishedSince(db, ME, stands(90_000, T), 90_000)).toBe(false);
      expect(finishedSince(db, ME, stands(90_000, T))).toBe(true);
      expect(finishedSince(db, ME, stands(0, T, 'y'))).toBe(true);
    });

    it('leaves a book heard again elsewhere after its finish', () => {
      setFinished(db, ME, long, true, T + HOUR);
      saveProgress(db, ME, stands(900_000, T + 2 * HOUR));
      expect(finishedSince(db, ME, stands(600_000, T))).toBe(false);
    });
  });

  describe('markNotStarted', () => {
    it('moves a played book back to Not started, from the start', () => {
      saveProgress(db, ME, { bookId, fileLocation: 'b', filePositionMs: 500, savedAt: 10 });
      setFinished(db, ME, bookId, true, 11);
      markNotStarted(db, ME, bookId, 20);
      const book = getBook(db, ME, bookId)?.book;
      expect(book && listeningStatus(book)).toBe('notStarted');
      expect(resumePoint(db, ME, bookId)).toEqual({ index: 0, location: 'a', positionMs: 0 });
      // Rewritten with a new time rather than deleted, so sync hands it on.
      expect(db.select().from(progress).get()?.updatedAt).toBe(20);
      expect(db.select().from(libraryEntries).get()?.updatedAt).toBe(20);
    });

    it('takes away a did not finish mark too', () => {
      saveProgress(db, ME, { bookId, fileLocation: 'b', filePositionMs: 500, savedAt: 10 });
      setAbandoned(db, ME, bookId, true, 15);
      markNotStarted(db, ME, bookId, 20);
      expect(db.select().from(libraryEntries).get()?.abandonedAt).toBeNull();
    });

    it('keeps the new place against an older save from the playback service', () => {
      saveProgress(db, ME, { bookId, fileLocation: 'b', filePositionMs: 500, savedAt: 10 });
      markNotStarted(db, ME, bookId, 20);
      saveProgress(db, ME, { bookId, fileLocation: 'b', filePositionMs: 600, savedAt: 15 });
      expect(db.select().from(libraryEntries).get()?.lastPlayedAt).toBeNull();
    });
  });

  describe('setAbandoned', () => {
    const status = () => {
      const book = getBook(db, ME, bookId)?.book;
      return book && listeningStatus(book);
    };

    it('leaves Continue listening until the book is played again', () => {
      saveProgress(db, ME, { bookId, fileLocation: 'b', filePositionMs: 500, savedAt: 10 });
      setAbandoned(db, ME, bookId, true, 20);
      expect(status()).toBe('abandoned');
      expect(continueListening(db, ME)).toBeNull();
      saveProgress(db, ME, { bookId, fileLocation: 'b', filePositionMs: 900, savedAt: 30 });
      expect(status()).toBe('inProgress');
      expect(continueListening(db, ME)?.id).toBe(bookId);
    });
  });
});
