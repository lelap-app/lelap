import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';

import { createTestDb } from '../test/db';
import { seedBook } from '../test/seed';
import type { Db } from './db';
import { createProfile, deleteProfile, DEFAULT_PROFILE_ID as ME } from './profiles';
import { foldPlaces, markNotStarted, resumePoint, saveProgress } from './progress';
import { listeningStatus } from './library/byProgress';
import { continueListening, getBook, setAbandoned, setFinished } from './library/queries';
import { bookFiles, libraryEntries, progress } from './schema';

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
