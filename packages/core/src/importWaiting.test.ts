// What syncs before its book is here waits for it, whichever kind of server the book is on.
import { randomBytes } from 'node:crypto';

import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';

import { createTestDb } from '../test/db';
import { fakeSyncServer } from '../test/syncServer';
import { exportLibrary, importLibrary } from './backup';
import { addBookmark, deleteBookmark, listBookmarks } from './bookmarks';
import type { Db } from './db';
import { applyWaiting, keepWaitingSync, waitingCount } from './importWaiting';
import { getBook } from './library/queries';
import { addRemoteRoot, applyScan, listRoots } from './library/scan';
import { getTags, setTags } from './organise';
import { createProfile, DEFAULT_PROFILE_ID as ME, deleteProfile, listProfiles } from './profiles';
import { saveProgress } from './progress';
import { books } from './schema';
import { joinWithCode, offerPairing, startSync, syncNow } from './sync/engine';
import type { Op } from './sync/ops';
import { addToUpNext, listUpNext, removeFromUpNext } from './upNext';

const random = (n: number) => new Uint8Array(randomBytes(n));
let n = 0;
const newId = () => `id-${++n}`;

/** Adds a WebDAV server and scans it, as the app does: the waiting changes follow the scan. */
function withServer(db: Db, now: number, names = ['Dune', 'Emma']): void {
  let root = listRoots(db)[0];
  if (!root) {
    const url = 'https://dav.example/books';
    addRemoteRoot(db, { type: 'webdav', url, username: 'me', password: 'pw' }, now, newId);
    root = listRoots(db)[0];
  }
  if (!root) throw new Error('no root');
  const { id: rootId, location } = root;
  const listed = names.map((name) => ({
    uri: `https://dav.example/books/${name}/01.mp3`,
    location: `${location}/${name}/01.mp3`,
    relPath: `${name}/01.mp3`,
    name: '01.mp3',
    size: 1,
    modifiedAt: 1,
  }));
  const tag = { title: null, album: null, artist: null, albumArtist: null, coverPath: null };
  applyScan(db, {
    rootId,
    rootLocation: location,
    listed,
    tags: new Map(listed.map((f) => [f.location, { ...tag, durationMs: 60_000, chapters: [] }])),
    folderCovers: new Map(),
    now,
    newId,
  });
  applyWaiting(db, now, newId);
}

const bookOf = (db: Db, title: string): string => {
  const found = db.select().from(books).where(eq(books.title, title)).get();
  if (!found) throw new Error(`no ${title}`);
  return found.id;
};

const listenTo = (db: Db, title: string, positionMs: number, savedAt: number, profile = ME) => {
  const bookId = bookOf(db, title);
  const fileLocation = getBook(db, profile, bookId)?.files[0]?.location ?? '';
  saveProgress(db, profile, { bookId, fileLocation, filePositionMs: positionMs, savedAt });
};

const bookmark = (db: Db, title: string, note: string, now: number) => {
  const bookId = bookOf(db, title);
  const fileLocation = getBook(db, ME, bookId)?.files[0]?.location ?? '';
  return addBookmark(db, ME, newId, { bookId, fileLocation, filePositionMs: 5_000, note, now });
};

const seen = (db: Db, title: string) => {
  const bookId = bookOf(db, title);
  return {
    positionMs: getBook(db, ME, bookId)?.book.bookPositionMs,
    bookmarks: listBookmarks(db, ME, bookId).map((b) => b.note),
    tags: getTags(db, ME, bookId),
    upNext: listUpNext(db, ME).some((i) => i.bookId === bookId),
  };
};

describe('what syncs before its book is here', () => {
  let phone: Db;
  let laptop: Db;
  let sync: (db: Db, at: number) => ReturnType<typeof syncNow>;

  beforeEach(async () => {
    [phone, laptop] = [createTestDb(), createTestDb()];
    withServer(phone, 1);
    const group = fakeSyncServer();
    await startSync(phone, group, 'Phone', random, 1);
    const code = await offerPairing(phone, group, random);
    await joinWithCode(laptop, group, code, 'Laptop', random, 2);
    sync = (db, at) => syncNow(db, group, random, at, newId);
  });

  const listen = (at: number) => {
    listenTo(phone, 'Dune', 7_000, at);
    const mark = bookmark(phone, 'Dune', 'Spice', at);
    setTags(phone, ME, bookOf(phone, 'Dune'), ['sand'], at);
    addToUpNext(phone, ME, bookOf(phone, 'Dune'), 'last', at);
    return mark;
  };

  it('is there once the server is added', async () => {
    listen(100);
    await sync(phone, 101);
    await sync(laptop, 102);
    listenTo(phone, 'Dune', 9_000, 200);
    await sync(phone, 201);
    await sync(laptop, 202);
    withServer(laptop, 300);
    expect(seen(laptop, 'Dune')).toEqual({
      positionMs: 9_000,
      bookmarks: ['Spice'],
      tags: ['sand'],
      upNext: true,
    });
    expect(waitingCount(laptop)).toBe(0);
  });

  it('is there once a scan finds the new book', async () => {
    withServer(laptop, 10, ['Emma']);
    listen(100);
    await sync(phone, 101);
    await sync(laptop, 102);
    withServer(laptop, 300);
    expect(seen(laptop, 'Dune')).toMatchObject({ positionMs: 7_000, bookmarks: ['Spice'] });
  });

  it('does not bring back what was removed meanwhile', async () => {
    const mark = listen(100);
    const kid = createProfile(phone, { name: 'Kid', avatar: null, kids: true }, 100, newId);
    listenTo(phone, 'Emma', 3_000, 100, kid);
    await sync(phone, 101);
    await sync(laptop, 102);
    removeFromUpNext(phone, ME, bookOf(phone, 'Dune'), 200);
    deleteBookmark(phone, ME, mark, 200);
    await sync(phone, 201);
    await sync(laptop, 202);
    // The profile goes on the laptop itself.
    deleteProfile(laptop, kid, 210);
    withServer(laptop, 300);
    expect(seen(laptop, 'Dune')).toMatchObject({ bookmarks: [], upNext: false, tags: ['sand'] });
    expect(listProfiles(laptop).map((p) => p.id)).toEqual([ME]);
  });

  it('goes with a streamed book that was removed', () => {
    const [profile, key] = [ME, 'lelap:https://books.example|audiobook|dune'];
    const place = { fileLocation: '1', filePositionMs: 9, bookPositionMs: 9 };
    const progress = (at: number): Op =>
      ({ type: 'progress', profile, key, at, data: place }) as unknown as Op;
    const removed: Op = { type: 'delete', kind: 'book', profile: '', key, at: 200 };
    keepWaitingSync(laptop, [progress(100)], 201);
    expect(waitingCount(laptop)).toBe(1);
    keepWaitingSync(laptop, [removed], 202);
    expect(waitingCount(laptop)).toBe(0);
    keepWaitingSync(laptop, [progress(100), removed], 203);
    expect(waitingCount(laptop)).toBe(0);
    // Added again after that, its new place waits.
    keepWaitingSync(laptop, [removed, progress(300)], 301);
    expect(waitingCount(laptop)).toBe(1);
  });

  it('is not counted among an import’s own', async () => {
    listen(100);
    await sync(phone, 101);
    await sync(laptop, 102);
    const file = exportLibrary(createTestDb(), 103);
    expect(importLibrary(laptop, file, 104, newId).waiting).toBe(0);
  });
});
