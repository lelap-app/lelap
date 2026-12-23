// Books on an add-on's server keep their places, tags and lists between devices and in exports.
import { randomBytes } from 'node:crypto';

import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';

import { createTestDb } from '../../test/db';
import { fakeSyncServer } from '../../test/syncServer';
import { exportLibrary, importLibrary, parseBackup } from '../backup';
import { addBookmark, listBookmarks } from '../bookmarks';
import type { Db } from '../db';
import { applyWaiting, waitingCount } from '../importWaiting';
import { hideBooks, isHidden } from '../library/hidden';
import { getOwnChapters, setOwnChapters } from '../library/ownChapters';
import { getBook } from '../library/queries';
import {
  addRemoteRoot,
  applyScan,
  listRoots,
  removeRemoteRoot,
  updateRemoteRoot,
} from '../library/scan';
import { getSeriesOrder, setSeriesOrder } from '../library/series';
import {
  addToPlaylist,
  createPlaylist,
  deletePlaylist,
  getTags,
  listPlaylists,
  playlistBooks,
  renamePlaylist,
  setTags,
} from '../organise';
import { createProfile, DEFAULT_PROFILE_ID as ME, deleteProfile, listProfiles } from '../profiles';
import { saveProgress } from '../progress';
import { getRating, setRating } from '../ratings';
import { books, libraryRoots, playlists, type RemoteSource, syncState } from '../schema';
import {
  getMembership,
  joinWithCode,
  nameAddonServers,
  offerPairing,
  startSync,
  syncNow,
} from '../sync/engine';
import { createSecretBox, plainBox, setSecretBox } from '../secrets';
import { bookKey } from '../sync/keys';
import { addToUpNext, listUpNext } from '../upNext';
import { sharedServerName } from './sharedNames';

const random = (n: number) => new Uint8Array(randomBytes(n));
let n = 0;
const newId = () => `id-${++n}`;

type AddonSource = Extract<RemoteSource, { type: 'addon' }>;

const SUBSONIC = 'lelap-local://app.lelap.subsonic/manifest.json';
const HOME = { url: 'http://nas.local:4533', user: 'me' };

/** A server as the form saves it: every device makes a key of its own. */
const server = (settings: Record<string, string> = HOME, addonUrl = SUBSONIC): AddonSource => ({
  type: 'addon',
  addonUrl,
  key: `random-${++n}`,
  name: 'Subsonic · nas.local:4533',
  settings,
  secret: '{}',
});

const file = (root: string, path: string) => ({
  uri: `http://nas.local:4533/${path}`,
  location: `${root}/${path}`,
  relPath: path,
  name: path.split('/').at(-1) ?? path,
  size: 1,
  modifiedAt: 1,
});

/** The scan that finds two books of two files on the server. */
function scan(db: Db, rootId: string, now: number): void {
  const root = listRoots(db).find((r) => r.id === rootId);
  if (!root) throw new Error('no root');
  const listed = ['Dune', 'Emma'].flatMap((b) =>
    ['01', '02'].map((f) => file(root.location, `${b}/${f}.mp3`)),
  );
  applyScan(db, {
    rootId,
    rootLocation: root.location,
    listed,
    tags: new Map(
      listed.map((f) => [
        f.location,
        {
          durationMs: 60_000,
          title: null,
          album: null,
          artist: null,
          albumArtist: null,
          coverPath: null,
          chapters: [],
        },
      ]),
    ),
    folderCovers: new Map(),
    now,
    newId,
  });
}

/** Adds the server and scans it. */
function withServer(db: Db, remote = server()): string {
  const rootId = addRemoteRoot(db, remote, 1, newId);
  scan(db, rootId, 2);
  return rootId;
}

const bookOf = (db: Db, title: string): string => {
  // From the table: the listener's own list leaves out hidden books.
  const found = db.select().from(books).where(eq(books.title, title)).get();
  if (!found) throw new Error(`no ${title}`);
  return found.id;
};

/** Everything a listener can do to a book that syncs. */
function listen(db: Db, at: number): void {
  const dune = bookOf(db, 'Dune');
  const emma = bookOf(db, 'Emma');
  const second = getBook(db, ME, dune)?.files[1]?.location ?? '';
  saveProgress(db, ME, { bookId: dune, fileLocation: second, filePositionMs: 7_000, savedAt: at });
  addBookmark(db, ME, newId, {
    bookId: dune,
    fileLocation: second,
    filePositionMs: 5_000,
    note: 'Spice',
    now: at,
  });
  setTags(db, ME, dune, ['sand'], at);
  const list = createPlaylist(db, ME, newId, { name: 'Winter', rule: null }, at);
  addToPlaylist(db, ME, list, dune, at);
  addToUpNext(db, ME, dune, 'last', at);
  setRating(db, ME, dune, 4, at);
  setOwnChapters(db, ME, dune, [{ title: 'Arrakis', startMs: 0 }], 120_000, at);
  setSeriesOrder(db, ME, 'dune', [bookKey(db, emma) ?? '', bookKey(db, dune) ?? ''], at);
  hideBooks(db, ME, [emma], at);
}

/** What `listen` left, as the listener sees it on this device. */
function seen(db: Db, dune: string, emma: string) {
  const book = getBook(db, ME, dune);
  return {
    positionMs: book?.book.bookPositionMs,
    bookmarks: listBookmarks(db, ME, dune).map((b) => b.note),
    tags: getTags(db, ME, dune),
    lists: listPlaylists(db, ME).map((l) => playlistBooks(db, ME, l).map((b) => b.id)),
    upNext: listUpNext(db, ME).map((i) => i.bookId),
    rating: getRating(db, ME, dune),
    chapters: getOwnChapters(db, ME, dune)?.map((c) => c.title),
    order: getSeriesOrder(db, ME, 'dune'),
    emmaHidden: isHidden(db, ME, emma),
  };
}

const expected = (db: Db, dune: string, emma: string) => ({
  positionMs: 67_000,
  bookmarks: ['Spice'],
  tags: ['sand'],
  lists: [[dune]],
  upNext: [dune],
  rating: 4,
  chapters: ['Arrakis'],
  order: [bookKey(db, emma), bookKey(db, dune)],
  emmaHidden: true,
});

async function pair(phone: Db, laptop: Db) {
  const group = fakeSyncServer();
  await startSync(phone, group, 'Phone', random, 1);
  await joinWithCode(laptop, group, await offerPairing(phone, group, random), 'Laptop', random, 2);
  return group;
}

afterEach(() => setSecretBox(plainBox));

describe('a server from an add-on, on two devices', () => {
  it('syncs what the listener did, though each device has its own key for the server', async () => {
    const [phone, laptop] = [createTestDb(), createTestDb()];
    withServer(phone);
    withServer(laptop);
    const [dune, emma] = [bookOf(laptop, 'Dune'), bookOf(laptop, 'Emma')];
    expect(bookKey(phone, bookOf(phone, 'Dune'))).not.toBe(bookKey(laptop, dune));
    const group = await pair(phone, laptop);
    listen(phone, 100);
    await syncNow(phone, group, random, 101, newId);
    const { handoffs } = await syncNow(laptop, group, random, 102, newId);
    expect(seen(laptop, dune, emma)).toEqual(expected(laptop, dune, emma));
    expect(handoffs).toEqual([expect.objectContaining({ bookId: dune, deviceName: 'Phone' })]);

    // And back: the laptop's newer place reaches the phone's own file.
    const first = getBook(laptop, ME, dune)?.files[0]?.location ?? '';
    saveProgress(laptop, ME, {
      bookId: dune,
      fileLocation: first,
      filePositionMs: 9_000,
      savedAt: 200,
    });
    await syncNow(laptop, group, random, 201, newId);
    await syncNow(phone, group, random, 202, newId);
    expect(getBook(phone, ME, bookOf(phone, 'Dune'))?.book.bookPositionMs).toBe(9_000);
  });

  it('brings an export back after the server is added again', () => {
    const old = createTestDb();
    withServer(old);
    listen(old, 100);
    const text = JSON.stringify(exportLibrary(old, 101));

    const fresh = createTestDb();
    importLibrary(fresh, parseBackup(text), 200, newId);
    expect(waitingCount(fresh)).toBeGreaterThan(0);
    withServer(fresh);
    applyWaiting(fresh, 300, newId);
    expect(waitingCount(fresh)).toBe(0);
    const [dune, emma] = [bookOf(fresh, 'Dune'), bookOf(fresh, 'Emma')];
    expect(seen(fresh, dune, emma)).toEqual(expected(fresh, dune, emma));
  });

  it('names servers added by an earlier version, and sends and reads everything once more', async () => {
    const [phone, laptop] = [createTestDb(), createTestDb()];
    for (const db of [phone, laptop]) {
      withServer(db);
      // As an earlier version stored it.
      const row = db
        .select()
        .from(libraryRoots)
        .all()
        .find((r) => r.remote);
      const { shared, ...remote } = row?.remote as AddonSource;
      expect(shared).toBeTruthy();
      db.update(libraryRoots)
        .set({ remote })
        .where(eq(libraryRoots.id, row?.id ?? ''))
        .run();
    }
    const [dune, emma] = [bookOf(laptop, 'Dune'), bookOf(laptop, 'Emma')];
    const group = await pair(phone, laptop);
    listen(phone, 100);
    await syncNow(phone, group, random, 101, newId);
    await syncNow(laptop, group, random, 102, newId);
    expect(getBook(laptop, ME, dune)?.book.bookPositionMs).toBe(0);

    // The phone updates first and syncs; the laptop reads past it before it is updated too.
    nameAddonServers(phone, 110);
    await syncNow(phone, group, random, 111, newId);
    await syncNow(laptop, group, random, 112, newId);
    expect(getBook(laptop, ME, dune)?.book.bookPositionMs).toBe(0);
    nameAddonServers(laptop, 120);
    await syncNow(laptop, group, random, 121, newId);
    expect(seen(laptop, dune, emma)).toEqual(expected(laptop, dune, emma));

    // Once: the next start changes nothing.
    const before = getMembership(laptop);
    nameAddonServers(laptop, 130);
    expect(getMembership(laptop)).toEqual(before);
    expect(before?.pushedAt).toBe(121);
  });

  /** As an earlier version stored the servers: without a name to share. */
  const unnamed = (db: Db) => {
    for (const { id, remote } of db.select().from(libraryRoots).all()) {
      if (remote?.type !== 'addon') continue;
      const old = { ...remote };
      delete old.shared;
      db.update(libraryRoots).set({ remote: old }).where(eq(libraryRoots.id, id)).run();
    }
  };
  const bothOld = async () => {
    const [phone, laptop] = [createTestDb(), createTestDb()];
    for (const db of [phone, laptop]) {
      withServer(db);
      unnamed(db);
    }
    const group = await pair(phone, laptop);
    const sync = (db: Db, at: number) => syncNow(db, group, random, at, newId);
    return { phone, laptop, sync };
  };
  const titles = (db: Db) =>
    listPlaylists(db, ME).map((l) => playlistBooks(db, ME, l).map((b) => b.title));

  it('does not bring back what was removed when it reads everything once more', async () => {
    const { phone, laptop, sync } = await bothOld();
    const list = createPlaylist(laptop, ME, newId, { name: 'Winter', rule: null }, 50);
    const kept = createPlaylist(laptop, ME, newId, { name: 'Spring', rule: null }, 50);
    createProfile(laptop, { name: 'Kid', avatar: null, kids: true }, 50, newId);
    await sync(laptop, 60);
    await sync(phone, 61);
    expect(listProfiles(phone)).toHaveLength(2);
    // One removal was sent, one not yet.
    deletePlaylist(phone, ME, list, 70);
    await sync(phone, 71);
    const kid = listProfiles(phone).find((p) => p.id !== ME)?.id ?? '';
    deleteProfile(phone, kid, 80);
    nameAddonServers(phone, 90);
    await sync(phone, 91);
    expect(listPlaylists(phone, ME).map((l) => l.id)).toEqual([kept]);
    expect(listProfiles(phone).map((p) => p.id)).toEqual([ME]);
    await sync(laptop, 92);
    expect(listPlaylists(laptop, ME).map((l) => l.id)).toEqual([kept]);
    expect(listProfiles(laptop).map((p) => p.id)).toEqual([ME]);
  });

  it('does not show removed things again when reading everything stops half-way', async () => {
    const [phone, laptop] = [createTestDb(), createTestDb()];
    withServer(phone);
    unnamed(phone);
    const group = await pair(phone, laptop);
    const list = createPlaylist(laptop, ME, newId, { name: 'Winter', rule: null }, 50);
    await syncNow(laptop, group, random, 60, newId);
    for (let i = 0; i < 210; i++) {
      renamePlaylist(laptop, ME, list, `Winter ${i}`, 61 + i);
      await syncNow(laptop, group, random, 61 + i, newId);
    }
    await syncNow(phone, group, random, 300, newId);
    deletePlaylist(phone, ME, list, 310);
    await syncNow(phone, group, random, 311, newId);
    nameAddonServers(phone, 320);
    let pulls = 0;
    const pull: typeof group.pull = (...args) =>
      ++pulls > 1 ? Promise.reject(new Error('offline')) : group.pull(...args);
    await expect(syncNow(phone, { ...group, pull }, random, 321, newId)).rejects.toThrow('offline');
    expect(pulls).toBe(2);
    expect(listPlaylists(phone, ME)).toEqual([]);
  });

  it('leaves the look for lost intros until everything was sent once more', async () => {
    const { phone } = await bothOld();
    const group = fakeSyncServer();
    await startSync(phone, group, 'Phone', random, 1);
    listen(phone, 50);
    await syncNow(phone, group, random, 60, newId);
    const looked = () =>
      phone.select().from(syncState).where(eq(syncState.key, 'skipsFilled')).get() !== undefined;
    phone.delete(syncState).where(eq(syncState.key, 'skipsFilled')).run();
    nameAddonServers(phone, 70);
    const push = () => Promise.reject(new Error('offline'));
    await expect(syncNow(phone, { ...group, push }, random, 71, newId)).rejects.toThrow('offline');
    const listAt = () => phone.select().from(playlists).get()?.updatedAt;
    const bumped = listAt();
    await syncNow(phone, group, random, 72, newId);
    expect(looked()).toBe(false);
    expect(listAt()).toBe(bumped);
    await syncNow(phone, group, random, 73, newId);
    expect(looked()).toBe(true);
  });

  it('joins a list both devices added books to, with each book once', async () => {
    const { phone, laptop, sync } = await bothOld();
    const list = createPlaylist(phone, ME, newId, { name: 'Winter', rule: null }, 50);
    addToPlaylist(phone, ME, list, bookOf(phone, 'Dune'), 51);
    await sync(phone, 60);
    await sync(laptop, 61);
    // The laptop doesn't see the phone's Dune, so it goes on twice.
    addToPlaylist(laptop, ME, list, bookOf(laptop, 'Dune'), 70);
    addToPlaylist(laptop, ME, list, bookOf(laptop, 'Emma'), 71);
    await sync(laptop, 72);
    await sync(phone, 73);
    nameAddonServers(phone, 80);
    nameAddonServers(laptop, 80);
    await sync(phone, 81);
    await sync(laptop, 82);
    await sync(phone, 83);
    expect(titles(laptop)).toEqual([['Dune', 'Emma']]);
    expect(titles(phone)).toEqual([['Dune', 'Emma']]);
    const items = (db: Db) => listPlaylists(db, ME)[0]?.items;
    expect(items(phone)).toHaveLength(2);
    expect(items(laptop)).toHaveLength(2);
  });

  it('brings an export back at the address the server has now', () => {
    const old = createTestDb();
    const rootId = withServer(old);
    const moved = { url: 'https://books.example', user: 'me' };
    const key = (listRoots(old)[0]?.remote as AddonSource).key;
    updateRemoteRoot(old, rootId, { ...server(moved), key }, 50);
    listen(old, 100);
    const text = JSON.stringify(exportLibrary(old, 101));
    const fresh = createTestDb();
    importLibrary(fresh, parseBackup(text), 200, newId);
    withServer(fresh, server(moved));
    applyWaiting(fresh, 300, newId);
    const [dune, emma] = [bookOf(fresh, 'Dune'), bookOf(fresh, 'Emma')];
    expect(seen(fresh, dune, emma)).toEqual(expected(fresh, dune, emma));
    // And on the same device, where the server keeps the name it has in sync.
    const [d, e] = [bookOf(old, 'Dune'), bookOf(old, 'Emma')];
    setRating(old, ME, d, 1, 102);
    const later = parseBackup(text);
    for (const op of later.changes) op.at = 400;
    importLibrary(old, later, 401, newId);
    expect(seen(old, d, e)).toEqual(expected(old, d, e));
  });

  it('takes over lists and marks that synced before the server was added, and lets go of them', async () => {
    const [phone, laptop] = [createTestDb(), createTestDb()];
    withServer(phone);
    const group = await pair(phone, laptop);
    listen(phone, 100);
    await syncNow(phone, group, random, 101, newId);
    await syncNow(laptop, group, random, 102, newId);
    const rootId = withServer(laptop);
    const check = () => {
      const [dune, emma] = [bookOf(laptop, 'Dune'), bookOf(laptop, 'Emma')];
      const { lists, rating, chapters, order, emmaHidden } = expected(laptop, dune, emma);
      expect(seen(laptop, dune, emma)).toMatchObject({
        lists,
        rating,
        chapters,
        order,
        emmaHidden,
      });
    };
    check();

    // Removed: a list changed then still names the phone's book.
    removeRemoteRoot(laptop, rootId);
    const list = listPlaylists(laptop, ME)[0]?.id ?? '';
    renamePlaylist(laptop, ME, list, 'Spring', 300);
    await syncNow(laptop, group, random, 301, newId);
    await syncNow(phone, group, random, 302, newId);
    const onPhone = listPlaylists(phone, ME)[0];
    expect(onPhone?.name).toBe('Spring');
    expect(onPhone && playlistBooks(phone, ME, onPhone).map((b) => b.title)).toEqual(['Dune']);

    withServer(laptop);
    check();
  });

  it('leaves sealed secrets as they are when it names an older server', async () => {
    const db = createTestDb();
    setSecretBox(createSecretBox(random(32), random));
    addRemoteRoot(db, { ...server(), secret: '{"passwords":{"password":"pw"}}' }, 1, newId);
    const row = db.select().from(libraryRoots).get();
    const remote = { ...(row?.remote as AddonSource) };
    delete remote.shared;
    db.update(libraryRoots).set({ remote }).run();
    await startSync(db, fakeSyncServer(), 'Phone', random, 1);
    const key = getMembership(db)?.key;
    nameAddonServers(db, 5);
    expect(getMembership(db)?.key).toBe(key);
    expect(db.select().from(libraryRoots).get()?.remote).toEqual(row?.remote);
  });

  it('keeps the name when the server’s settings change', () => {
    const db = createTestDb();
    const rootId = withServer(db);
    const sharedOf = () => (listRoots(db)[0]?.remote as AddonSource).shared;
    const before = sharedOf();
    updateRemoteRoot(db, rootId, server({ url: 'https://books.example', user: 'me' }), 5);
    expect(sharedOf()).toBe(before);
  });

  it('gives two servers at one address a name each, in whatever order they were added', () => {
    const names = (all: Record<string, string>[]) => {
      const db = createTestDb();
      return all.map((settings) => {
        const id = addRemoteRoot(db, server(settings), 1, newId);
        return (listRoots(db).find((r) => r.id === id)?.remote as AddonSource).shared;
      });
    };
    const [english, danish] = [
      { ...HOME, folder: 'English' },
      { ...HOME, folder: 'Danish' },
    ];
    const here = names([english, danish]);
    expect(new Set(here).size).toBe(2);
    expect(names([danish, english])).toEqual([...here].reverse());
    // The same books twice, by another user: a number tells them apart.
    const [mine, yours] = names([HOME, { ...HOME, user: 'you' }]);
    expect(mine).toBe(sharedServerName(server()));
    expect(yours).toBe(`${mine}-2`);
  });
});

describe('the name of a server from an add-on', () => {
  const name = (url: string, addonUrl = SUBSONIC) => sharedServerName(server({ url }, addonUrl));

  it('is the same however the address is written, and never holds the address', () => {
    const same = [
      'http://nas.local:4533',
      'http://NAS.local:4533/',
      ' http://nas.local:4533 ',
      'https://nas.local:4533',
    ].map((u) => name(u));
    expect(new Set(same).size).toBe(1);
    expect(same[0]).toMatch(/^[0-9a-f]{32}$/);
    expect(name('http://nas.local')).toBe(name('https://nas.local/'));
  });

  it('differs by server, folder and add-on, not by user or password', () => {
    expect(name('http://nas.local:4533/a')).not.toBe(name('http://nas.local:4533/b'));
    expect(name('http://nas.local:4533')).not.toBe(name('http://nas.local:4534'));
    expect(name('http://nas.local')).not.toBe(name('http://nas.local', 'lelap-local://x/m'));
    expect(sharedServerName(server())).toBe(sharedServerName(server({ ...HOME, user: 'you' })));
  });

  it('differs by what picks the books, however it is typed', () => {
    const of = (more: Record<string, string>) => sharedServerName(server({ ...HOME, ...more }));
    expect(of({ genre: 'Audiobook' })).not.toBe(of({}));
    expect(of({ genre: '' })).toBe(of({}));
    expect(of({ libraries: 'Books, Børn' })).toBe(of({ libraries: ' books,børn ' }));
    expect(of({ libraries: 'Books' })).not.toBe(of({ libraries: 'Børn' }));
  });

  it('is one for a Plex server, at home and away', () => {
    const plex = (ip: string, port: number) =>
      name(`https://${ip}.0123456789abcdef0123456789abcdef.plex.direct:${port}`);
    expect(plex('192-168-1-20', 32400)).toBe(plex('203-0-113-9', 31000));
    expect(plex('192-168-1-20', 32400)).not.toBe(
      name('https://192-168-1-20.ffffffffffffffffffffffffffffffff.plex.direct:32400'),
    );
  });

  it('uses the other settings for an add-on without an address', () => {
    const of = (user: string) => sharedServerName(server({ user }));
    expect(of('me')).toBe(of('me'));
    expect(of('me')).not.toBe(of('you'));
  });
});
