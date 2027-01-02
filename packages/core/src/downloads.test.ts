import { readFileSync } from 'node:fs';

import type { Meta, Stream } from '@lelap/sdk';
import { asc, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';

import { createTestDb } from '../test/db';
import { seedBook } from '../test/seed';
import { addStreamedBook, removeStreamedBook } from './addons/streamed';
import type { Db } from './db';
import {
  applyDownloadStatuses,
  coverFileName,
  downloadSnapshot,
  getDownload,
  hasRoomFor,
  keepSavedParts,
  listDownloads,
  localFileUri,
  moveCheckInterval,
  type NativeDownloadStatus,
  partFileName,
  downloadAllowed,
  planDownload,
  removeDownload,
  requestDownload,
  FOLDER_ERRORS,
  isFolderError,
} from './downloads';
import { getBook, listBooks } from './library/queries';
import { DEFAULT_PROFILE_ID as ME } from './profiles';
import { bookFiles, books, libraryRoots } from './schema';

let n = 0;
const newId = () => `id-${String(++n).padStart(6, '0')}`;

const DIR = '/data/no_backup/downloads';

const meta: Meta = {
  id: 'librivox:garden',
  type: 'audiobook',
  name: 'The Secret Garden',
  cover: 'https://img.example/garden.jpg',
  description: 'A girl finds a locked garden.',
};

const stream = (extra: Partial<Stream> = {}): Stream => ({
  sourceKey: 'librivox:garden:64kb',
  name: 'LibriVox',
  parts: [
    { url: 'https://audio.example/garden_01.mp3', durationMs: 60_000, size: 1000 },
    { url: 'https://audio.example/garden_02.mp3?x=1', durationMs: 60_000, size: 2000 },
  ],
  ...extra,
});

const add = (db: Db, s: Stream = stream()) =>
  addStreamedBook(db, {
    addonUrl: 'https://addon.example/manifest.json',
    meta,
    stream: s,
    now: 1,
    newId,
  });

const status = (bookId: string, extra: Partial<NativeDownloadStatus>): NativeDownloadStatus => ({
  bookId,
  state: 'running',
  bytesDone: 0,
  bytesTotal: 3000,
  files: [],
  cover: null,
  error: null,
  ...extra,
});

describe('hasRoomFor', () => {
  it('keeps a margin of 20 MB, or 2 % of a big download', () => {
    expect(hasRoomFor(100_000_000, 121_000_000)).toBe(true);
    expect(hasRoomFor(100_000_000, 119_000_000)).toBe(false);
    expect(hasRoomFor(2_000_000_000, 2_030_000_000)).toBe(false);
    expect(hasRoomFor(2_000_000_000, 2_041_000_000)).toBe(true);
  });

  it('lets a download without sizes through', () => {
    expect(hasRoomFor(0, 0)).toBe(true);
  });
});

describe('file names', () => {
  it('numbers parts and keeps the extension of the URL path', () => {
    expect(partFileName(0, 'https://a.example/x/Part One.MP3?token=1')).toBe('001.mp3');
    expect(partFileName(41, 'https://a.example/stream')).toBe('042.audio');
    // A Subsonic stream address has no extension; the file's own name has.
    expect(partFileName(2, 'https://music.example/rest/stream', 'Book/03 Part.FLAC')).toBe(
      '003.flac',
    );
    expect(partFileName(2, 'https://music.example/rest/stream', 'notes')).toBe('003.audio');
    expect(partFileName(2, 'not a url.m4b')).toBe('003.m4b');
    expect(coverFileName('https://img.example/c.png')).toBe('cover.png');
    expect(coverFileName('https://archive.org/services/img/garden')).toBe('cover.jpg');
  });
});

describe('downloads', () => {
  let db: Db;
  beforeEach(() => {
    db = createTestDb();
  });

  it('plans the parts and the cover of a streamed book', () => {
    const bookId = add(db);
    expect(planDownload(db, bookId)).toEqual({
      bookId,
      title: 'The Secret Garden',
      files: [
        { url: 'https://audio.example/garden_01.mp3', name: '001.mp3', size: 1000, rootId: null },
        {
          url: 'https://audio.example/garden_02.mp3?x=1',
          name: '002.mp3',
          size: 2000,
          rootId: null,
        },
      ],
      cover: { url: 'https://img.example/garden.jpg', name: 'cover.jpg' },
      bytesTotal: 3000,
      bytesMissing: 3000,
    });
  });

  it('records the size on disk when the add-on gave none', () => {
    const bookId = add(db);
    requestDownload(db, { ...planDownload(db, bookId), bytesTotal: 0 }, null, 10);
    const files = ['001.mp3', '002.mp3'];
    const done = status(bookId, { state: 'done', bytesTotal: 0, bytesDone: 4200, files });
    applyDownloadStatuses(db, DIR, [done], 20);
    expect(listDownloads(db)[0]?.bytesTotal).toBe(4200);
  });

  it('refuses local books and streams that may not be downloaded', () => {
    const local = seedBook(db, 'primary:Audiobooks/Dune', [{ location: 'a', durationMs: 1 }]);
    expect(() => planDownload(db, local)).toThrow('already on the phone');
    const locked = add(db, stream({ downloadable: false }));
    expect(() => planDownload(db, locked)).toThrow('does not allow downloads');
    // So the book's menu offers no Download for it (M140).
    expect(downloadAllowed(db, locked)).toBe(false);
    expect(downloadAllowed(db, add(db, stream({ sourceKey: 'open' })))).toBe(true);
    expect(downloadAllowed(db, local)).toBe(false);
  });

  it('plays finished parts from the phone and keeps the cover and snapshot', () => {
    const bookId = add(db);
    requestDownload(db, planDownload(db, bookId), meta, 10);
    expect(getDownload(db, bookId)?.state).toBe('queued');

    // Half done: nothing changes until the worker reports the whole book.
    applyDownloadStatuses(db, DIR, [status(bookId, { files: ['001.mp3'] })], 20);
    expect(getBook(db, ME, bookId)?.files.map((f) => f.downloadPath)).toEqual([null, null]);

    const fold = applyDownloadStatuses(
      db,
      DIR,
      [status(bookId, { state: 'done', files: ['001.mp3', '002.mp3'], cover: 'cover.jpg' })],
      30,
    );
    expect(fold).toEqual({ changed: [bookId], orphans: [] });
    const detail = getBook(db, ME, bookId);
    expect(detail?.files.map((f) => f.downloadPath)).toEqual([
      `${DIR}/${bookId}/001.mp3`,
      `${DIR}/${bookId}/002.mp3`,
    ]);
    expect(detail?.book.coverPath).toBe(`${DIR}/${bookId}/cover.jpg`);
    expect(detail?.book.downloaded).toBe(true);
    expect(getDownload(db, bookId)).toMatchObject({ state: 'done', completedAt: 30 });
    expect(downloadSnapshot(db, bookId)?.description).toBe('A girl finds a locked garden.');

    // Playing it again from the item page refreshes the book but keeps the downloaded cover.
    add(db);
    expect(getBook(db, ME, bookId)?.book.coverPath).toBe(`${DIR}/${bookId}/cover.jpg`);
    // A second report changes nothing.
    expect(applyDownloadStatuses(db, DIR, [status(bookId, { state: 'done' })], 40).changed).toEqual(
      [],
    );
  });

  it('follows files to a chosen folder, streams while it is gone and picks them up again', () => {
    const bookId = add(db);
    requestDownload(db, planDownload(db, bookId), meta, 10);
    const done = { state: 'done' as const, files: ['001.mp3', '002.mp3'], cover: 'cover.jpg' };
    applyDownloadStatuses(db, DIR, [status(bookId, done)], 20);

    const card = 'content://com.android.externalstorage.documents/tree/1A2B-3C4D%3A/document';
    const paths = {
      '001.mp3': `${card}/1A2B-3C4D%3ALelap%2F${bookId}%2F001.mp3`,
      '002.mp3': `${card}/1A2B-3C4D%3ALelap%2F${bookId}%2F002.mp3`,
      'cover.jpg': `${card}/1A2B-3C4D%3ALelap%2F${bookId}%2Fcover.jpg`,
    };
    // Moved to the SD card.
    expect(applyDownloadStatuses(db, DIR, [status(bookId, { ...done, paths })], 30)).toEqual({
      changed: [bookId],
      orphans: [],
    });
    let detail = getBook(db, ME, bookId);
    expect(detail?.files.map((f) => f.downloadPath)).toEqual([paths['001.mp3'], paths['002.mp3']]);
    expect(detail?.book.coverPath).toBe(paths['cover.jpg']);
    expect(
      applyDownloadStatuses(db, DIR, [status(bookId, { ...done, paths })], 35).changed,
    ).toEqual([]);

    // The card is taken out: the book streams, and stays downloaded.
    const out = status(bookId, { state: 'stopped', unavailable: true });
    expect(applyDownloadStatuses(db, DIR, [out], 40).changed).toEqual([bookId]);
    detail = getBook(db, ME, bookId);
    expect(detail?.files.map((f) => f.downloadPath)).toEqual([null, null]);
    expect(detail?.book.coverPath).toBeNull();
    expect(getDownload(db, bookId)?.state).toBe('done');
    expect(applyDownloadStatuses(db, DIR, [out], 45).changed).toEqual([]);

    // Back in: the files are found again.
    expect(
      applyDownloadStatuses(db, DIR, [status(bookId, { ...done, paths })], 50).changed,
    ).toEqual([bookId]);
    expect(getBook(db, ME, bookId)?.files.map((f) => f.downloadPath)).toEqual([
      paths['001.mp3'],
      paths['002.mp3'],
    ]);
  });

  it('shows why a download into a missing folder failed', () => {
    const bookId = add(db);
    requestDownload(db, planDownload(db, bookId), meta, 10);
    const error = 'The download folder can’t be reached.';
    applyDownloadStatuses(
      db,
      DIR,
      [status(bookId, { state: 'failed', unavailable: true, error })],
      20,
    );
    expect(getDownload(db, bookId)).toMatchObject({ state: 'failed', error });
  });

  it('never deletes a download it cannot see', () => {
    const fold = applyDownloadStatuses(
      db,
      DIR,
      [status('gone', { unavailable: true }), status('stale', {})],
      10,
    );
    expect(fold.orphans).toEqual(['stale']);
  });

  it('turns paths into URIs the player reads', () => {
    expect(localFileUri('/data/no_backup/downloads/b/001.mp3')).toBe(
      'file:///data/no_backup/downloads/b/001.mp3',
    );
    expect(localFileUri('content://tree/doc')).toBe('content://tree/doc');
  });

  it('records failures and clears them when the worker runs again', () => {
    const bookId = add(db);
    requestDownload(db, planDownload(db, bookId), meta, 10);
    applyDownloadStatuses(db, DIR, [status(bookId, { state: 'failed', error: 'HTTP 404' })], 20);
    expect(getDownload(db, bookId)).toMatchObject({ state: 'failed', error: 'HTTP 404' });
    applyDownloadStatuses(db, DIR, [status(bookId, { state: 'stopped' })], 25);
    expect(getDownload(db, bookId)?.error).toBe('The download stopped.');
    applyDownloadStatuses(db, DIR, [status(bookId, { state: 'waiting' })], 30);
    expect(getDownload(db, bookId)).toMatchObject({ state: 'queued', error: null });
  });

  it('fails a queued download whose job is gone, after a minute’s grace', () => {
    const bookId = add(db);
    requestDownload(db, planDownload(db, bookId), meta, 10);
    expect(applyDownloadStatuses(db, DIR, [], 30_000).changed).toEqual([]);
    expect(getDownload(db, bookId)?.state).toBe('queued');
    expect(applyDownloadStatuses(db, DIR, [], 70_000).changed).toEqual([bookId]);
    expect(getDownload(db, bookId)).toMatchObject({
      state: 'failed',
      error: 'The download stopped.',
    });
  });

  it('keeps the snapshot when a retry has no meta', () => {
    const bookId = add(db);
    requestDownload(db, planDownload(db, bookId), meta, 10);
    requestDownload(db, planDownload(db, bookId), null, 20);
    expect(downloadSnapshot(db, bookId)?.name).toBe('The Secret Garden');
  });

  it('reports folders on disk that the database does not know', () => {
    expect(applyDownloadStatuses(db, DIR, [status('gone', {})], 1).orphans).toEqual(['gone']);
  });

  it('streams again after the download is removed', () => {
    const bookId = add(db);
    requestDownload(db, planDownload(db, bookId), meta, 10);
    applyDownloadStatuses(
      db,
      DIR,
      [status(bookId, { state: 'done', files: ['001.mp3', '002.mp3'], cover: 'cover.jpg' })],
      20,
    );
    removeDownload(db, bookId, 30);
    const detail = getBook(db, ME, bookId);
    expect(detail?.files.map((f) => f.downloadPath)).toEqual([null, null]);
    expect(detail?.book).toMatchObject({ coverPath: null, downloaded: false });
    expect(listDownloads(db)).toEqual([]);
  });

  it('goes with its book when the book is removed from the library', () => {
    const bookId = add(db);
    requestDownload(db, planDownload(db, bookId), meta, 10);
    removeStreamedBook(db, bookId);
    expect(listDownloads(db)).toEqual([]);
    expect(listBooks(db, ME, 'recent')).toEqual([]);
  });

  it('asks for a finished download again when its files are gone, as after a restored backup', () => {
    const bookId = add(db);
    requestDownload(db, planDownload(db, bookId), meta, 10);
    const done = status(bookId, {
      state: 'done',
      files: ['001.mp3', '002.mp3'],
      cover: 'cover.jpg',
    });
    applyDownloadStatuses(db, DIR, [done], 20);

    expect(applyDownloadStatuses(db, DIR, [], 70_000).changed).toEqual([bookId]);
    const detail = getBook(db, ME, bookId);
    expect(detail?.files.map((f) => f.downloadPath)).toEqual([null, null]);
    expect(detail?.book).toMatchObject({ downloaded: false, coverPath: null });
    expect(getDownload(db, bookId)).toMatchObject({
      state: 'failed',
      error: 'The downloaded files are no longer here. Download the book again.',
    });
    expect(applyDownloadStatuses(db, DIR, [], 140_000).changed).toEqual([]);
    // Seen again after all, such as a listing that failed once: it is whole again.
    applyDownloadStatuses(db, DIR, [done], 150_000);
    expect(getBook(db, ME, bookId)?.book.downloaded).toBe(true);
    expect(getBook(db, ME, bookId)?.files[0]?.downloadPath).toBe(`${DIR}/${bookId}/001.mp3`);
  });
});

describe('downloads from a server of the listener’s own', () => {
  let db: Db;
  let bookId: string;
  const paths = () => getBook(db, ME, bookId)?.files.map((f) => f.downloadPath);
  const at = (...names: (string | null)[]) => names.map((n) => n && `${DIR}/${bookId}/${n}`);
  /** Gives the book's files a server's addresses and names. */
  const onServer = (files: { uri: string; name: string }[]) => {
    db.update(libraryRoots)
      .set({ remote: { type: 'webdav', url: 'https://dav.example', username: '', password: '' } })
      .run();
    for (const [idx, file] of files.entries()) {
      db.update(bookFiles).set(file).where(eq(bookFiles.idx, idx)).run();
    }
  };
  beforeEach(() => {
    db = createTestDb();
    bookId = seedBook(db, 'webdav:Road', [
      { location: 'a', durationMs: 1 },
      { location: 'b', durationMs: 1 },
    ]);
    // Jellyfin, Audiobookshelf, Emby and Subsonic: no extension in the address.
    onServer([
      { uri: 'https://media.example/Items/7/Download', name: 'Road/01.mp3' },
      { uri: 'https://media.example/rest/stream?id=8', name: 'Road/02.MP3' },
    ]);
  });

  it('can be downloaded until the book is gone from the server', () => {
    expect(downloadAllowed(db, bookId)).toBe(true);
    db.update(books).set({ missingSince: 5 }).run();
    expect(downloadAllowed(db, bookId)).toBe(false);
  });

  it('plays finished files whose address has no extension', () => {
    const plan = planDownload(db, bookId);
    const files = plan.files.map((f) => f.name);
    expect(files).toEqual(['001.mp3', '002.mp3']);
    requestDownload(db, plan, null, 10);
    applyDownloadStatuses(db, DIR, [status(bookId, { state: 'done', files })], 20);
    expect(paths()).toEqual(at('001.mp3', '002.mp3'));
    removeDownload(db, bookId, 30);
    expect(paths()).toEqual([null, null]);
    expect(getDownload(db, bookId)).toBeNull();
  });

  it('finds files an older version finished but never used, whatever it called them', () => {
    requestDownload(db, planDownload(db, bookId), null, 10);
    applyDownloadStatuses(db, DIR, [status(bookId, { state: 'done', files: [] })], 20);
    expect(paths()).toEqual([null, null]);
    const files = ['001.mp3', '002.audio'];
    const fold = applyDownloadStatuses(db, DIR, [status(bookId, { state: 'done', files })], 30);
    expect(fold.changed).toEqual([bookId]);
    expect(paths()).toEqual(at('001.mp3', '002.audio'));
  });

  it('never gives a part another part’s file after the server’s book changed', () => {
    requestDownload(db, planDownload(db, bookId), null, 10);
    const done = status(bookId, { state: 'done', files: ['001.mp3', '002.mp3'] });
    applyDownloadStatuses(db, DIR, [done], 20);
    // A rescan found a new first file.
    const old = db.select().from(bookFiles).all();
    for (const file of old) {
      db.update(bookFiles)
        .set({ idx: file.idx + 1 })
        .where(eq(bookFiles.id, file.id))
        .run();
    }
    const [first] = old;
    if (!first) throw new Error('no file');
    db.insert(bookFiles)
      .values({ ...first, id: 'new', location: 'new', idx: 0, downloadPath: null })
      .run();
    expect(applyDownloadStatuses(db, DIR, [done], 30).changed).toEqual([]);
    expect(paths()).toEqual(at(null, '001.mp3', '002.mp3'));
    // The parts that have a file still follow it to another folder.
    const moved = { '001.mp3': 'content://sd/x%2F001.mp3', '002.mp3': 'content://sd/x%2F002.mp3' };
    applyDownloadStatuses(db, DIR, [{ ...done, paths: moved }], 40);
    expect(paths()).toEqual([null, moved['001.mp3'], moved['002.mp3']]);
  });

  /** A rescan puts a new file at `at` in the book. */
  const gainFile = (at: number, id = 'new') => {
    const files = db.select().from(bookFiles).orderBy(asc(bookFiles.idx)).all();
    for (const file of files.filter((f) => f.idx >= at)) {
      db.update(bookFiles)
        .set({ idx: file.idx + 1 })
        .where(eq(bookFiles.id, file.id))
        .run();
    }
    const [first] = files;
    if (!first) throw new Error('no file');
    db.insert(bookFiles)
      .values({ ...first, id, location: id, idx: at, downloadPath: null, missingSince: null })
      .run();
  };
  const downloadAll = (now: number) => {
    const plan = planDownload(db, bookId);
    requestDownload(db, plan, null, now);
    const files = plan.files.map((f) => f.name);
    applyDownloadStatuses(db, DIR, [status(bookId, { state: 'done', files })], now + 1);
    return files;
  };

  it('says how many new parts stream, and downloads only those (M10)', () => {
    downloadAll(10);
    expect(getDownload(db, bookId)).toMatchObject({ savedParts: 2, newParts: 0 });
    gainFile(0);
    expect(getDownload(db, bookId)).toMatchObject({ state: 'done', savedParts: 2, newParts: 1 });

    // The parts on the phone keep their files; the new one gets a name of its own, so it never
    // takes the number another part's file has.
    const plan = planDownload(db, bookId);
    expect(plan.files.map((f) => f.name)).toEqual(['new.mp3', '001.mp3', '002.mp3']);
    expect(plan).toMatchObject({ bytesTotal: 3, bytesMissing: 1 });
    requestDownload(db, plan, null, 30);
    // Meanwhile the book is still on the phone, and its parts still play from there.
    expect(getBook(db, ME, bookId)?.book.downloaded).toBe(true);
    expect(paths()).toEqual(at(null, '001.mp3', '002.mp3'));

    const files = ['new.mp3', '001.mp3', '002.mp3'];
    applyDownloadStatuses(db, DIR, [status(bookId, { state: 'done', files })], 40);
    expect(paths()).toEqual(at('new.mp3', '001.mp3', '002.mp3'));
    expect(getDownload(db, bookId)).toMatchObject({ state: 'done', savedParts: 3, newParts: 0 });
    // Later polls, and a move to another folder, find each file again.
    const moved = Object.fromEntries(files.map((f) => [f, `content://sd/x%2F${f}`]));
    const done = status(bookId, { state: 'done', files });
    expect(applyDownloadStatuses(db, DIR, [done], 50).changed).toEqual([]);
    applyDownloadStatuses(db, DIR, [{ ...done, paths: moved }], 60);
    expect(paths()).toEqual(files.map((f) => moved[f]));
    expect(applyDownloadStatuses(db, DIR, [{ ...done, paths: moved }], 70).changed).toEqual([]);
  });

  it('keeps the parts on the phone when downloading the new ones is cancelled (M10)', () => {
    downloadAll(10);
    gainFile(2);
    requestDownload(db, planDownload(db, bookId), null, 30);
    expect(getDownload(db, bookId)).toMatchObject({ state: 'queued', savedParts: 2, newParts: 1 });
    const kept = keepSavedParts(db, bookId, 40);
    expect(kept?.files.map((f) => f.name)).toEqual(['001.mp3', '002.mp3']);
    expect(getDownload(db, bookId)).toMatchObject({ state: 'done', savedParts: 2, newParts: 1 });
    const files = ['001.mp3', '002.mp3'];
    applyDownloadStatuses(db, DIR, [status(bookId, { state: 'done', files })], 50);
    expect(paths()).toEqual(at('001.mp3', '002.mp3', null));
    // Nothing to keep in a first download: that one is removed instead.
    removeDownload(db, bookId, 60);
    requestDownload(db, planDownload(db, bookId), null, 70);
    expect(keepSavedParts(db, bookId, 80)).toBeNull();
  });

  it('finds each part’s file again when the SD card comes back (M10)', () => {
    const out = status(bookId, { state: 'stopped', unavailable: true });
    const back = (files: string[], now: number) =>
      applyDownloadStatuses(db, DIR, [status(bookId, { state: 'done', files })], now);
    downloadAll(10);
    // Before its new part is downloaded, and after.
    gainFile(0);
    applyDownloadStatuses(db, DIR, [out], 20);
    expect(paths()).toEqual([null, null, null]);
    back(['001.mp3', '002.mp3'], 30);
    expect(paths()).toEqual(at(null, '001.mp3', '002.mp3'));
    const files = downloadAll(40);
    expect(files).toEqual(['new.mp3', '001.mp3', '002.mp3']);
    applyDownloadStatuses(db, DIR, [out], 50);
    // Asked again meanwhile, the parts keep their names.
    expect(planDownload(db, bookId).files.map((f) => f.name)).toEqual(files);
    expect(keepSavedParts(db, bookId, 52)?.files.map((f) => f.name)).toEqual(files);
    applyDownloadStatuses(db, DIR, [out], 55);
    back(files, 60);
    expect(paths()).toEqual(at(...files));
    // Removed while the card is out, the book starts over with the next download.
    applyDownloadStatuses(db, DIR, [out], 70);
    removeDownload(db, bookId, 80);
    expect(planDownload(db, bookId).files.map((f) => f.name)).toEqual([
      '001.mp3',
      '002.mp3',
      '003.mp3',
    ]);
  });

  it('streams a book whose new parts failed while the SD card is out (M10)', () => {
    downloadAll(10);
    gainFile(2);
    requestDownload(db, planDownload(db, bookId), null, 20);
    const failed = { state: 'failed' as const, error: 'No space left.' };
    const files = ['001.mp3', '002.mp3'];
    applyDownloadStatuses(db, DIR, [status(bookId, { ...failed, files })], 30);
    expect(paths()).toEqual(at('001.mp3', '002.mp3', null));

    const out = status(bookId, { ...failed, unavailable: true });
    expect(applyDownloadStatuses(db, DIR, [out], 40).changed).toEqual([bookId]);
    expect(paths()).toEqual([null, null, null]);
    expect(getDownload(db, bookId)).toMatchObject({ state: 'failed', error: 'No space left.' });
    expect(applyDownloadStatuses(db, DIR, [out], 50).changed).toEqual([]);

    const back = status(bookId, { ...failed, files });
    expect(applyDownloadStatuses(db, DIR, [back], 60).changed).toEqual([bookId]);
    expect(paths()).toEqual(at('001.mp3', '002.mp3', null));
    expect(applyDownloadStatuses(db, DIR, [back], 70).changed).toEqual([]);
  });

  it('gives a new part no other part’s file when one also left the server (M10)', () => {
    downloadAll(10);
    const done = status(bookId, { state: 'done', files: ['001.mp3', '002.mp3'] });
    // One file gone, one gained: as many parts as files on the phone, but not the same ones.
    db.update(bookFiles).set({ missingSince: 5 }).where(eq(bookFiles.idx, 1)).run();
    gainFile(1);
    applyDownloadStatuses(db, DIR, [done], 30);
    expect(paths()).toEqual(at('001.mp3', null));
    expect(getDownload(db, bookId)).toMatchObject({ savedParts: 1, newParts: 1 });
  });

  it('is not on the phone while its first download runs', () => {
    requestDownload(db, planDownload(db, bookId), null, 10);
    expect(getBook(db, ME, bookId)?.book.downloaded).toBe(false);
    expect(getDownload(db, bookId)).toMatchObject({ savedParts: 0, newParts: 2 });
  });

  it('leaves out a file that is gone from the server', () => {
    db.update(bookFiles).set({ missingSince: 5 }).where(eq(bookFiles.idx, 1)).run();
    expect(planDownload(db, bookId).files.map((f) => f.name)).toEqual(['001.mp3']);
  });
});

describe('moveCheckInterval', () => {
  const settled = { moving: false, waiting: 0, available: true, error: null };

  it('follows a move closely and stops once every book is in place', () => {
    expect(moveCheckInterval({ ...settled, moving: true, waiting: 2 })).toBe(1_500);
    expect(moveCheckInterval(settled)).toBe(false);
  });

  it('keeps looking while a download has yet to finish in the old folder (M53)', () => {
    expect(moveCheckInterval({ ...settled, waiting: 1 })).toBe(10_000);
  });

  it('does not wait for a folder out of reach or a move that stopped', () => {
    expect(moveCheckInterval({ ...settled, waiting: 1, available: false })).toBe(false);
    expect(moveCheckInterval({ ...settled, waiting: 1, error: 'No space' })).toBe(false);
  });
});

describe('a download folder that can’t be used', () => {
  const ms: Record<string, string> = {
    [FOLDER_ERRORS[0]]: 'Folder muat turun tidak dapat dicapai.',
  };
  const isLineOf = (line: string, text: string) => line === text || ms[text] === line;

  it('is told from other errors, in whichever language the error was kept', () => {
    for (const error of FOLDER_ERRORS) expect(isFolderError(error, isLineOf)).toBe(true);
    expect(isFolderError('Folder muat turun tidak dapat dicapai.', isLineOf)).toBe(true);
    expect(isFolderError('The server did not answer in time.', isLineOf)).toBe(false);
  });

  it('is named in the very words of the Android code', () => {
    const kotlin = [
      'download/android/src/main/java/app/lelap/download/DownloadWorker.kt',
      'text/android/src/main/java/app/lelap/text/Reasons.kt',
    ]
      .map((file) => readFileSync(new URL(`../../../modules/${file}`, import.meta.url), 'utf8'))
      .join('\n');
    for (const error of FOLDER_ERRORS) expect(kotlin).toContain(`"${error}"`);
  });
});
