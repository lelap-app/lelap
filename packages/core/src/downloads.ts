// Planning downloads for the native worker and folding its statuses into the database.
import type { Meta } from '@lelap/sdk';
import { and, asc, eq, inArray, isNotNull, isNull, ne, sql } from 'drizzle-orm';

import type { Db } from './db';
import { episodeFileIntegrity } from './podcasts/alternates';
import { deviceValue, setDeviceValue } from './profiles';
import { bookFiles, books, downloads, libraryRoots, syncState } from './schema';

/** What the native worker downloads for one book. Files land in `<directory>/<bookId>/`. */
export type DownloadPlan = {
  bookId: string;
  title: string;
  /** `rootId` is set for files on a server, so the app can sign them or add the login. */
  files: {
    url: string;
    name: string;
    size: number;
    rootId: string | null;
    /** The feed's SRI hash of an episode's file (M103), which the worker checks when it is in. */
    integrity?: string;
  }[];
  cover: { url: string; name: string } | null;
  /** 0 when the add-on gave no sizes. */
  bytesTotal: number;
  /** The part of `bytesTotal` that is not on the phone yet. */
  bytesMissing: number;
};

/** A download as the native worker sees it. Same shape as `DownloadStatus` in `@lelap/download`. */
export type NativeDownloadStatus = {
  bookId: string;
  state: 'waiting' | 'running' | 'done' | 'failed' | 'stopped';
  bytesDone: number;
  bytesTotal: number;
  /** Names of the files that are complete on disk. */
  files: string[];
  cover: string | null;
  /** Where each finished file is read from, when not `<directory>/<bookId>/<name>`. */
  paths?: Record<string, string>;
  /** The folder holding the book can't be reached, such as an SD card that was taken out. */
  unavailable?: boolean;
  /** A move left copies in the old folder, deleted once the player no longer reads them. */
  oldCopies?: boolean;
  error: string | null;
};

const POLL_MOVING_MS = 1_500;
const POLL_STAYING_MS = 10_000;

/**
 * How often to ask where downloads are while some are not in the chosen folder. A download that was
 * running when the folder changed moves a few seconds after it finishes, with nothing on the app's
 * side to say so: until the app looks, the book plays from the old copy and takes up twice the
 * space.
 */
export function moveCheckInterval(location: {
  moving: boolean;
  waiting: number;
  available: boolean;
  error: string | null;
}): number | false {
  if (location.moving) return POLL_MOVING_MS;
  // A folder out of reach or a move that stopped waits for the listener, not for time.
  if (location.waiting === 0 || !location.available || location.error) return false;
  return POLL_STAYING_MS;
}

/** A URI the player and image views read: content URIs as they are, paths as `file://`. */
export const localFileUri = (path: string): string =>
  path.startsWith('content://') ? path : `file://${path}`;

export class DownloadError extends Error {}

const EXTENSION = /\.([a-z0-9]{1,5})$/i;

function extensionOf(url: string, fallback: string): string {
  let path = url;
  try {
    path = new URL(url).pathname;
  } catch {
    // Not a URL we can parse; look at the string as it is.
  }
  const match = EXTENSION.exec(path);
  return match?.[1] ? `.${match[1].toLowerCase()}` : fallback;
}

/**
 * `001.mp3`: numbered, so the folder lists in play order and names never collide. The extension
 * comes from the address, else from the file's own name (a Subsonic stream address has none).
 * Only a new download is named here; what is on disk is found by its number (`partsOnDisk`).
 */
export const partFileName = (idx: number, url: string, name?: string) =>
  `${String(idx + 1).padStart(3, '0')}${extensionOf(url, name ? extensionOf(name, '.audio') : '.audio')}`;

/**
 * A part a downloaded book gained later (M10): named by its row, as the numbers on disk are those
 * of the parts there were before.
 */
const newPartFileName = (id: string, url: string, name?: string) =>
  `${id}${extensionOf(url, name ? extensionOf(name, '.audio') : '.audio')}`;

const NUMBERED = /^\d+\.[a-z0-9]+$/i;

/** Finished files by part index, whatever extension the version that saved them chose. */
const partsOnDisk = (files: string[]) =>
  new Map(
    files.filter((f) => NUMBERED.test(f)).map((name) => [Number.parseInt(name, 10) - 1, name]),
  );

/** The file name a stored download path ends in, also inside a picked folder's content URI. */
const savedName = (path: string) => /[\w-]+\.[a-z0-9]+$/i.exec(path.replace(/%2F/gi, '/'))?.[0];

/** The device value with a downloaded book's file names by part, while its folder is away. */
const awayKey = (bookId: string) => `downloadAway:${bookId}`;

/** The file each part of a book has on the phone, also while the SD card with them is out. */
function savedNames(db: Db, bookId: string): Map<string, string> {
  const away = deviceValue(db, awayKey(bookId));
  const names = new Map(Object.entries(JSON.parse(away ?? '{}') as Record<string, string>));
  const parts = db
    .select({ id: bookFiles.id, path: bookFiles.downloadPath })
    .from(bookFiles)
    .where(and(eq(bookFiles.bookId, bookId), isNotNull(bookFiles.downloadPath)))
    .all();
  for (const { id, path } of parts) {
    const name = path === null ? undefined : savedName(path);
    if (name) names.set(id, name);
  }
  return names;
}

const forgetAway = (db: Db, bookId: string) =>
  db
    .delete(syncState)
    .where(eq(syncState.key, awayKey(bookId)))
    .run();

export const coverFileName = (url: string) => `cover${extensionOf(url, '.jpg')}`;

/** Kept free beside a download, for the database and covers: 2 % of it, and at least 20 MB. */
const ROOM_MARGIN_BYTES = 20_000_000;

/**
 * Whether a download of this size fits in the space left. A book whose add-on gave no sizes (0)
 * is let through: the worker finds out as it goes.
 */
export function hasRoomFor(bytesNeeded: number, freeBytes: number): boolean {
  if (bytesNeeded <= 0) return true;
  return bytesNeeded + Math.max(ROOM_MARGIN_BYTES, bytesNeeded * 0.02) <= freeBytes;
}

/** Whether a book's files are on a server of the listener's; such a book is `local` too. */
function isOnServer(db: Db, rootId: string | null): boolean {
  if (rootId === null) return false;
  const root = db
    .select({ remote: libraryRoots.remote })
    .from(libraryRoots)
    .where(eq(libraryRoots.id, rootId))
    .get();
  return root?.remote != null;
}

/**
 * Whether a book can be downloaded: not one whose files are on the phone already, one gone from
 * its server, or a streamed one whose add-on says its source does not allow it.
 */
export function downloadAllowed(db: Db, bookId: string): boolean {
  const book = db
    .select({
      source: books.source,
      rootId: books.rootId,
      missingSince: books.missingSince,
      addonItem: books.addonItem,
    })
    .from(books)
    .where(eq(books.id, bookId))
    .get();
  if (book?.source === 'local') {
    return book.missingSince === null && isOnServer(db, book.rootId);
  }
  return book?.addonItem?.downloadable !== false && book?.addonItem?.live !== true;
}

/** The parts and cover to download for a streamed book or one on a server. */
export function planDownload(db: Db, bookId: string): DownloadPlan {
  const book = db.select().from(books).where(eq(books.id, bookId)).get();
  if (!book) throw new DownloadError('This book is not in the library.');
  if (book.source === 'local' && !isOnServer(db, book.rootId)) {
    throw new DownloadError('This book is already on the phone.');
  }
  if (book.addonItem?.downloadable === false || book.addonItem?.live === true)
    throw new DownloadError('This source does not allow downloads.');
  const parts = db
    .select({
      id: bookFiles.id,
      idx: bookFiles.idx,
      downloadPath: bookFiles.downloadPath,
      uri: bookFiles.uri,
      downloadUri: bookFiles.downloadUri,
      name: bookFiles.name,
      size: bookFiles.size,
      rootId: bookFiles.rootId,
    })
    .from(bookFiles)
    // A file gone from its server would fail the whole download.
    .where(and(eq(bookFiles.bookId, bookId), isNull(bookFiles.missingSince)))
    .orderBy(asc(bookFiles.idx))
    .all();
  if (parts.length === 0) throw new DownloadError('This book has no files to download.');
  // Parts of a book downloaded before keep their files, and new ones get names of their own.
  const again = wasDownloaded(db, bookId) || parts.some((p) => p.downloadPath !== null);
  const saved = savedNames(db, bookId);
  const nameOf = (p: (typeof parts)[number]) => {
    // A server file's name comes from its path, not from a signed link.
    const url = p.uri.split('?')[0] ?? p.uri;
    return (
      saved.get(p.id) ??
      (again ? newPartFileName(p.id, url, p.name) : partFileName(p.idx, url, p.name))
    );
  };
  const files = parts.map((p) => {
    const integrity = book.source === 'feed' ? episodeFileIntegrity(db, bookId, p.uri) : null;
    return {
      url: p.downloadUri ?? p.uri,
      name: nameOf(p),
      size: p.size,
      rootId: p.rootId,
      ...(integrity ? { integrity } : {}),
    };
  });
  return {
    bookId,
    title: book.title,
    files,
    cover: book.coverUrl ? { url: book.coverUrl, name: coverFileName(book.coverUrl) } : null,
    bytesTotal: files.reduce((sum, f) => sum + f.size, 0),
    bytesMissing: parts.reduce((sum, p) => sum + (p.downloadPath === null ? p.size : 0), 0),
  };
}

/** Whether a download of the book has finished before, also while its new parts download. */
function wasDownloaded(db: Db, bookId: string): boolean {
  const row = db
    .select({ completedAt: downloads.completedAt })
    .from(downloads)
    .where(eq(downloads.bookId, bookId))
    .get();
  return row != null && row.completedAt !== null;
}

/**
 * Gives up on the new parts of a book that was downloaded before: it is downloaded as it was, and
 * the new parts stream. The plan holds the files to keep; null when there are none, so the
 * download is removed instead.
 */
export function keepSavedParts(db: Db, bookId: string, now: number): DownloadPlan | null {
  if (!wasDownloaded(db, bookId)) return null;
  const plan = planDownload(db, bookId);
  const saved = new Set(savedNames(db, bookId).values());
  const files = plan.files.filter((f) => saved.has(f.name));
  if (files.length === 0) return null;
  const bytesTotal = files.reduce((sum, f) => sum + f.size, 0);
  db.update(downloads)
    .set({ state: 'done', bytesTotal, error: null, updatedAt: now })
    .where(eq(downloads.bookId, bookId))
    .run();
  return { ...plan, files, bytesTotal, bytesMissing: 0 };
}

/**
 * Records that a download was asked for (or retried). Keeps an earlier snapshot without `meta`,
 * and when the book was downloaded before, so its parts on the phone still count.
 */
export function requestDownload(db: Db, plan: DownloadPlan, meta: Meta | null, now: number): void {
  const set = {
    state: 'queued' as const,
    bytesTotal: plan.bytesTotal,
    error: null,
    updatedAt: now,
    ...(meta ? { meta } : {}),
  };
  db.insert(downloads)
    .values({ bookId: plan.bookId, requestedAt: now, meta, ...set })
    .onConflictDoUpdate({ target: downloads.bookId, set })
    .run();
}

export type DownloadFold = {
  /** Books whose stored download changed. */
  changed: string[];
  /** Folders on disk with no download in the database, to delete. */
  orphans: string[];
};

/**
 * Folds the native worker's statuses into the database: finished parts get their paths, the cover
 * its path, failures their message. Like the position journal, the worker never writes SQLite.
 */
export function applyDownloadStatuses(
  db: Db,
  directory: string,
  statuses: NativeDownloadStatus[],
  now: number,
): DownloadFold {
  const changed: string[] = [];
  const orphans: string[] = [];
  db.transaction((tx) => {
    for (const status of statuses) {
      const row = tx.select().from(downloads).where(eq(downloads.bookId, status.bookId)).get();
      if (!row) {
        // Files on a missing SD card are left alone; they are deleted once it is back.
        if (!status.unavailable) orphans.push(status.bookId);
        continue;
      }
      const folder = `${directory}/${status.bookId}`;
      const pathOf = (name: string) => status.paths?.[name] ?? `${folder}/${name}`;
      if (status.unavailable) {
        // Until the folder is back the book streams, where it can, and keeps its download.
        const onDisk = and(eq(bookFiles.bookId, status.bookId), isNotNull(bookFiles.downloadPath));
        if (tx.select({ id: bookFiles.id }).from(bookFiles).where(onDisk).get()) {
          // Which file is whose is remembered: the numbers don't say it once the book gained a part.
          const names = Object.fromEntries(savedNames(tx, status.bookId));
          forgetFiles(tx, status.bookId, now);
          setDeviceValue(tx, awayKey(status.bookId), JSON.stringify(names), now);
          changed.push(status.bookId);
        }
        if (row.state === 'done') continue;
      } else if (status.state !== 'done' && deviceValue(tx, awayKey(status.bookId)) !== null) {
        // Back, but its new parts are not in: those it had play from the phone again.
        for (const [id, name] of savedNames(tx, status.bookId)) {
          if (!status.files.includes(name)) continue;
          tx.update(bookFiles)
            .set({ downloadPath: pathOf(name), updatedAt: now })
            .where(eq(bookFiles.id, id))
            .run();
        }
        forgetAway(tx, status.bookId);
        changed.push(status.bookId);
      }
      if (status.state === 'done') {
        const done = new Set(status.files);
        let moved = false;
        const parts = tx
          .select({
            id: bookFiles.id,
            idx: bookFiles.idx,
            downloadPath: bookFiles.downloadPath,
            missingSince: bookFiles.missingSince,
          })
          .from(bookFiles)
          .where(eq(bookFiles.bookId, status.bookId))
          .all();
        const onDisk = partsOnDisk(status.files);
        const present = parts.filter((p) => p.missingSince === null);
        // Once a server's book gained or lost files, the numbers on disk no longer say which part
        // is which; parts matched before keep their file.
        const sameParts =
          (row.state !== 'done' && row.completedAt === null) || present.length === onDisk.size;
        const own = new Map(status.files.map((f) => [f.replace(/\.[^.]+$/, ''), f]));
        // A file one part has is never another's, also when that part is gone from the server.
        const names = savedNames(tx, status.bookId);
        const taken = new Set(names.values());
        // A finished book is folded again when its files moved to another folder or came back.
        for (const part of parts) {
          const saved = names.get(part.id);
          const byNumber =
            sameParts && part.missingSince === null ? onDisk.get(part.idx) : undefined;
          const numbered = byNumber !== undefined && taken.has(byNumber) ? undefined : byNumber;
          const name = saved && done.has(saved) ? saved : (own.get(part.id) ?? numbered);
          if (!name || part.downloadPath === pathOf(name)) continue;
          tx.update(bookFiles)
            .set({ downloadPath: pathOf(name), updatedAt: now })
            .where(eq(bookFiles.id, part.id))
            .run();
          moved = true;
        }
        forgetAway(tx, status.bookId);
        if (status.cover) {
          const cover = pathOf(status.cover);
          const book = tx
            .select({ coverPath: books.coverPath })
            .from(books)
            .where(eq(books.id, status.bookId))
            .get();
          if (book && book.coverPath !== cover) {
            tx.update(books)
              .set({ coverPath: cover, updatedAt: now })
              .where(eq(books.id, status.bookId))
              .run();
            moved = true;
          }
        }
        if (row.state === 'done') {
          if (moved) changed.push(status.bookId);
          continue;
        }
        tx.update(downloads)
          .set({
            state: 'done',
            // An add-on may give no sizes; what is on disk then says how big the book is.
            bytesTotal: status.bytesTotal || status.bytesDone || row.bytesTotal,
            error: null,
            completedAt: now,
            updatedAt: now,
          })
          .where(eq(downloads.bookId, status.bookId))
          .run();
        changed.push(status.bookId);
      } else if (status.state === 'failed' || status.state === 'stopped') {
        const error = status.error ?? 'The download stopped.';
        if (row.state === 'failed' && row.error === error) continue;
        tx.update(downloads)
          .set({ state: 'failed', error, updatedAt: now })
          .where(eq(downloads.bookId, status.bookId))
          .run();
        changed.push(status.bookId);
      } else if (row.state === 'failed') {
        // Running again, after the rules changed or WorkManager retried.
        tx.update(downloads)
          .set({ state: 'queued', error: null, updatedAt: now })
          .where(eq(downloads.bookId, status.bookId))
          .run();
        changed.push(status.bookId);
      }
    }
    // A queued download whose job folder is gone would wait for ever, and a finished one would
    // play files that are not there: a backup restored on a new phone or a browser that cleared
    // its storage brings the database without them. A minute's grace covers a download asked for
    // while the worker was still writing its job.
    const seen = new Set(statuses.map((s) => s.bookId));
    for (const row of tx.select().from(downloads).where(ne(downloads.state, 'failed')).all()) {
      if (seen.has(row.bookId) || now - row.updatedAt < LOST_JOB_GRACE_MS) continue;
      const lost = row.state === 'done';
      if (lost) forgetFiles(tx, row.bookId, now);
      const error = lost
        ? 'The downloaded files are no longer here. Download the book again.'
        : 'The download stopped.';
      tx.update(downloads)
        .set({ state: 'failed', error, updatedAt: now, ...(lost ? { completedAt: null } : {}) })
        .where(eq(downloads.bookId, row.bookId))
        .run();
      changed.push(row.bookId);
    }
  });
  return { changed: [...new Set(changed)], orphans };
}

const LOST_JOB_GRACE_MS = 60_000;

/** Parts stream again and the add-on's cover comes back; a server book's cover stays. */
function forgetFiles(db: Db, bookId: string, now: number): void {
  forgetAway(db, bookId);
  db.update(bookFiles)
    .set({ downloadPath: null, updatedAt: now })
    .where(eq(bookFiles.bookId, bookId))
    .run();
  db.update(books)
    .set({ coverPath: null, updatedAt: now })
    .where(and(eq(books.id, bookId), ne(books.source, 'local')))
    .run();
}

/** Forgets a download: the book streams again. */
export function removeDownload(db: Db, bookId: string, now: number): void {
  db.transaction((tx) => {
    forgetFiles(tx, bookId, now);
    tx.delete(downloads).where(eq(downloads.bookId, bookId)).run();
  });
}

export type DownloadEntry = {
  bookId: string;
  title: string;
  author: string | null;
  coverPath: string | null;
  coverUrl: string | null;
  state: 'queued' | 'done' | 'failed';
  bytesTotal: number;
  error: string | null;
  requestedAt: number;
  completedAt: number | null;
  /** Parts that play from the phone, and parts that don't: the server's book gained them. */
  savedParts: number;
  newParts: number;
};

/** How many of a download's present parts have a file, or have none. */
const partCount = (saved: boolean) =>
  sql<number>`(SELECT COUNT(*) FROM ${bookFiles} f WHERE f.book_id = ${downloads.bookId} AND f.missing_since IS NULL AND f.download_path IS ${sql.raw(saved ? 'NOT NULL' : 'NULL')})`;

/** Every download, newest first. */
export function listDownloads(db: Db, bookIds?: string[]): DownloadEntry[] {
  return db
    .select({
      bookId: downloads.bookId,
      title: books.title,
      author: books.author,
      coverPath: books.coverPath,
      coverUrl: books.coverUrl,
      state: downloads.state,
      bytesTotal: downloads.bytesTotal,
      error: downloads.error,
      requestedAt: downloads.requestedAt,
      completedAt: downloads.completedAt,
      savedParts: partCount(true),
      newParts: partCount(false),
    })
    .from(downloads)
    .innerJoin(books, eq(books.id, downloads.bookId))
    .where(bookIds ? inArray(downloads.bookId, bookIds) : undefined)
    .all()
    .sort((a, b) => b.requestedAt - a.requestedAt);
}

export function getDownload(db: Db, bookId: string): DownloadEntry | null {
  return listDownloads(db, [bookId])[0] ?? null;
}

/** The add-on's metadata saved with a download, for showing the book offline. */
export function downloadSnapshot(db: Db, bookId: string): Meta | null {
  return (
    db.select({ meta: downloads.meta }).from(downloads).where(eq(downloads.bookId, bookId)).get()
      ?.meta ?? null
  );
}

/** What the Android app's worker says when the folder chosen for downloads can't be used. */
export const FOLDER_ERRORS = [
  'The download folder can’t be reached. Put the SD card back, or choose another folder in Settings.',
  'Lelap may no longer use the folder. Choose it again in Settings.',
] as const;

/**
 * Whether a download failed for its folder, which only a grown-up can put right (M37). `isLineOf`
 * tells whether a kept error is this English text in the language it was written in.
 */
export const isFolderError = (
  error: string,
  isLineOf: (line: string, text: string) => boolean,
): boolean => FOLDER_ERRORS.some((text) => isLineOf(error, text));
