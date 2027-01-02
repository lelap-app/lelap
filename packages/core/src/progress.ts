// Saving places and where to resume, from the app or the playback service's journal.
import { and, eq } from 'drizzle-orm';

import type { Db } from './db';
import { presentFiles } from './library/bookFiles';
import { noteFileChange, showsAsPodcast } from './library/folderPodcast';
import { FINISH_SETTLE_MS, heardAgain } from './library/heardAgain';
import { isLiveBook } from './live';
import {
  type FilePosition,
  type TimelineFile,
  toBookPosition,
  toFilePosition,
} from './library/timeline';
import { getProfile } from './profiles';
import { bookFiles, books, libraryEntries, progress } from './schema';

/** A saved place, from the app or from the playback service's journal. */
export type JournalEntry = {
  bookId: string;
  fileLocation: string;
  filePositionMs: number;
  savedAt: number;
  /** Who listened, on the player's own places; null from a player that did not say. */
  profileId?: string | null;
};

/**
 * Where a saved place came from. The app saves what the player reports right now, so its saves
 * always win; the service's journal can lag the app by a tick, so it only wins when newer.
 */
export type ProgressOrigin = 'app' | 'journal';

/**
 * Stores a place. The place belongs to whichever book now holds its file, so a save for a book
 * that a rescan regrouped still lands. Returns whether it was written.
 */
export function saveProgress(
  db: Db,
  profileId: string,
  entry: JournalEntry,
  origin: ProgressOrigin = 'journal',
): boolean {
  return db.transaction((tx) => {
    const file = tx
      .select({ bookId: bookFiles.bookId, missingSince: bookFiles.missingSince })
      .from(bookFiles)
      .where(eq(bookFiles.location, entry.fileLocation))
      .get();
    const bookId =
      file?.bookId && file.missingSince === null
        ? file.bookId
        : tx.select({ id: books.id }).from(books).where(eq(books.id, entry.bookId)).get()?.id;
    if (!bookId) return false;
    // A live stream keeps no place, so it never shows up in Continue listening (M154).
    if (isLiveBook(tx, bookId)) return false;

    const key = and(eq(progress.profileId, profileId), eq(progress.bookId, bookId));
    const stored = tx
      .select({
        updatedAt: progress.updatedAt,
        bookPositionMs: progress.bookPositionMs,
        fileLocation: progress.fileLocation,
        filePositionMs: progress.filePositionMs,
      })
      .from(progress)
      .where(key)
      .get();
    if (origin === 'journal' && stored && stored.updatedAt >= entry.savedAt) return false;
    // An unchanged place keeps its time: a newer place synced from another device must win.
    if (
      stored &&
      stored.fileLocation === entry.fileLocation &&
      stored.filePositionMs === Math.max(0, entry.filePositionMs)
    ) {
      return false;
    }

    const files = presentFiles(tx, bookId);
    // A place in a missing file cannot be put on the book timeline; keep the last known offset.
    const bookPositionMs = files.some((f) => f.location === entry.fileLocation)
      ? toBookPosition(files, entry.fileLocation, entry.filePositionMs)
      : (stored?.bookPositionMs ?? 0);
    const values = {
      fileLocation: entry.fileLocation,
      filePositionMs: Math.max(0, entry.filePositionMs),
      bookPositionMs,
      updatedAt: entry.savedAt,
    };
    // A book shown as a podcast marks the file it left (M157).
    if (stored && stored.fileLocation !== entry.fileLocation) {
      noteFileChange(tx, profileId, bookId, stored, entry.fileLocation, origin, entry.savedAt);
    }
    tx.insert(progress)
      .values({ profileId, bookId, ...values })
      .onConflictDoUpdate({ target: [progress.profileId, progress.bookId], set: values })
      .run();
    tx.insert(libraryEntries)
      .values({ profileId, bookId, lastPlayedAt: entry.savedAt, updatedAt: entry.savedAt })
      .onConflictDoUpdate({
        target: [libraryEntries.profileId, libraryEntries.bookId],
        set: { lastPlayedAt: entry.savedAt, updatedAt: entry.savedAt },
      })
      .run();
    return true;
  });
}

/**
 * Folds the places the player kept by itself into the database, each for the profile it was
 * played under, which may not be the one the player has a book for now ([playerProfile]): that one
 * gets only places that name nobody. Returns what was written, with whose it is.
 */
export function foldPlaces(
  db: Db,
  playerProfile: string,
  places: JournalEntry[],
): { place: JournalEntry; profile: string }[] {
  return places.flatMap((place) => {
    // The listener may have been deleted since.
    if (place.profileId && !getProfile(db, place.profileId)) return [];
    const profile = place.profileId ?? playerProfile;
    return saveProgress(db, profile, place, 'journal') ? [{ place, profile }] : [];
  });
}

/** The saved place itself, also when it is the book's end. */
function savedPoint(db: Db, profileId: string, bookId: string): FilePosition | null {
  const stored = db
    .select()
    .from(progress)
    .where(and(eq(progress.profileId, profileId), eq(progress.bookId, bookId)))
    .get();
  return savedPointIn(presentFiles(db, bookId), stored);
}

type StoredPlace = { fileLocation: string; filePositionMs: number; bookPositionMs: number };

function savedPointIn(files: TimelineFile[], stored: StoredPlace | undefined): FilePosition | null {
  if (files.length === 0) return null;
  if (!stored) return toFilePosition(files, 0);

  const index = files.findIndex((f) => f.location === stored.fileLocation);
  if (index >= 0)
    return { index, location: stored.fileLocation, positionMs: stored.filePositionMs };
  return toFilePosition(files, stored.bookPositionMs);
}

// Rounding and a player that stops a moment short; a listener who paused before that goes on.
const AT_END_MS = 2_000;

type FinishRow = {
  finishedAt: number | null;
  lastPlayedAt: number | null;
  /** Null without a place. */
  bookPositionMs: number | null;
  durationMs: number;
};

/** What tells a finished book from one heard again; undefined for a book that is gone. */
const finishRow = (db: Db, profileId: string, bookId: string) =>
  db
    .select({
      finishedAt: libraryEntries.finishedAt,
      lastPlayedAt: libraryEntries.lastPlayedAt,
      bookPositionMs: progress.bookPositionMs,
      durationMs: books.durationMs,
    })
    .from(books)
    .leftJoin(
      libraryEntries,
      and(eq(libraryEntries.bookId, books.id), eq(libraryEntries.profileId, profileId)),
    )
    .leftJoin(progress, and(eq(progress.bookId, books.id), eq(progress.profileId, profileId)))
    .where(eq(books.id, bookId))
    .get();

/**
 * Whether Play starts a book or episode over: it is finished and not being heard again, or its
 * place is its end, where it would only finish once more. Changes nothing: the finished mark and
 * the place stay until the player reports a new one. [movedAt] is when the listener last moved the
 * place in a player holding the book: after the finish, they chose it, also in the last seconds.
 */
export function startsOver(db: Db, profileId: string, bookId: string, movedAt = 0): boolean {
  const row = finishRow(db, profileId, bookId);
  if (!row) return false;
  return startsOverAt(row, movedAt, () => {
    const files = presentFiles(db, bookId);
    return {
      files,
      at: savedPoint(db, profileId, bookId),
      asPodcast: showsAsPodcast(db, profileId, bookId),
    };
  });
}

/** `startsOver` from a book's rows; `read` gives those most books don't need. */
function startsOverAt(
  row: FinishRow,
  movedAt: number,
  read: () => { files: TimelineFile[]; at: FilePosition | null; asPodcast: boolean },
): boolean {
  const again =
    row.finishedAt === null ||
    movedAt > row.finishedAt + FINISH_SETTLE_MS ||
    heardAgain({ ...row, bookPositionMs: row.bookPositionMs ?? 0 });
  if (!again) return true;
  if (row.bookPositionMs === null) return false;
  const { files, at, asPodcast } = read();
  // One shown as a podcast goes on to its next episode not played at the end (M157).
  if (asPodcast) return false;
  const last = files.at(-1);
  return (
    !!last &&
    !!at &&
    last.durationMs > AT_END_MS &&
    at.index === files.length - 1 &&
    at.positionMs >= last.durationMs - AT_END_MS
  );
}

/**
 * Where Play starts a book: the saved file if it is still part of it, else the saved book offset;
 * the beginning when it [startsOver]. Null when none of the book's files is on disk.
 */
export function resumePoint(db: Db, profileId: string, bookId: string): FilePosition | null {
  const saved = savedPoint(db, profileId, bookId);
  if (!saved || !startsOver(db, profileId, bookId)) return saved;
  return toFilePosition(presentFiles(db, bookId), 0);
}

/** `resumePoint` from a book's rows, for a reader of many books (`readPlayFacts`). */
export function resumePointIn(
  files: TimelineFile[],
  stored: StoredPlace | undefined,
  entry: { finishedAt: number | null; lastPlayedAt: number | null; asPodcast: boolean } | undefined,
  durationMs: number,
): FilePosition | null {
  const at = savedPointIn(files, stored);
  if (!at) return null;
  const row: FinishRow = {
    finishedAt: entry?.finishedAt ?? null,
    lastPlayedAt: entry?.lastPlayedAt ?? null,
    bookPositionMs: stored?.bookPositionMs ?? null,
    durationMs,
  };
  const over = startsOverAt(row, 0, () => ({ files, at, asPodcast: entry?.asPodcast ?? false }));
  return over ? toFilePosition(files, 0) : at;
}

// The app's save of a pause is dated a moment after the player's own, and up to 1.7 s of listening
// short of it (at up to 3×): that is the same place, not a move.
const SAME_PLACE_MS = 5_000;

/**
 * Where a paused player holding a book must go after the book's server brought a newer place; null
 * when it stands there already, or when its own place ([movedAt], the time it last moved) is the
 * newer one. Null too when that place is the end: Play starts such a book over, and moving the
 * paused player would save a place the listener never went to.
 */
export function serverMove(
  db: Db,
  profileId: string,
  player: { bookId: string; fileLocation: string; positionMs: number; movedAt: number },
): FilePosition | null {
  const stored = db
    .select({ updatedAt: progress.updatedAt })
    .from(progress)
    .where(and(eq(progress.profileId, profileId), eq(progress.bookId, player.bookId)))
    .get();
  if (!stored || stored.updatedAt <= player.movedAt) return null;
  if (startsOver(db, profileId, player.bookId)) return null;
  const to = resumePoint(db, profileId, player.bookId);
  if (!to) return null;
  const same =
    to.location === player.fileLocation &&
    Math.abs(to.positionMs - player.positionMs) < SAME_PLACE_MS;
  return same ? null : to;
}

/**
 * Whether the book a paused player holds was finished elsewhere (another device, its server) since
 * the place it stands at, part way in: the widget, headphones and the notification would go on
 * there. Not one that waits at its start, past [introMs], nor one moved or heard again since.
 */
export function finishedSince(
  db: Db,
  profileId: string,
  player: JournalEntry,
  introMs = 0,
): boolean {
  const row = finishRow(db, profileId, player.bookId);
  if (!row || row.finishedAt === null) return false;
  if (row.finishedAt <= player.savedAt + FINISH_SETTLE_MS) return false;
  if (heardAgain({ ...row, bookPositionMs: row.bookPositionMs ?? 0 })) return false;
  const atStart =
    presentFiles(db, player.bookId)[0]?.location === player.fileLocation &&
    player.filePositionMs <= introMs + SAME_PLACE_MS;
  return !atStart;
}

/**
 * Mark as not started: the place goes back to the start and the book was never played, so it
 * moves to Not started. The place is rewritten rather than deleted, so sync carries it.
 */
export function markNotStarted(db: Db, profileId: string, bookId: string, now: number): void {
  db.transaction((tx) => {
    const first = presentFiles(tx, bookId)[0];
    const key = and(eq(progress.profileId, profileId), eq(progress.bookId, bookId));
    const stored = tx
      .select({ fileLocation: progress.fileLocation })
      .from(progress)
      .where(key)
      .get();
    const fileLocation = first?.location ?? stored?.fileLocation;
    if (fileLocation) {
      const values = { fileLocation, filePositionMs: 0, bookPositionMs: 0, updatedAt: now };
      tx.insert(progress)
        .values({ profileId, bookId, ...values })
        .onConflictDoUpdate({ target: [progress.profileId, progress.bookId], set: values })
        .run();
    }
    const entry = { lastPlayedAt: null, finishedAt: null, abandonedAt: null, updatedAt: now };
    tx.insert(libraryEntries)
      .values({ profileId, bookId, ...entry })
      .onConflictDoUpdate({ target: [libraryEntries.profileId, libraryEntries.bookId], set: entry })
      .run();
  });
}
