import type { Manifest, Meta, Stream } from '@lelap/sdk';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';

import { createTestDb } from '../test/db';
import { putOnServer, seedBook } from '../test/seed';
import type { Fetcher } from './addons/client';
import { installAddon, removeAddon } from './addons/repository';
import { addStreamedBook } from './addons/streamed';
import type { Db } from './db';
import {
  applyDownloadStatuses,
  getDownload,
  planDownload,
  removeDownload,
  requestDownload,
} from './downloads';
import {
  clearsWhenFinished,
  type FinishedDownloadFacts,
  finishedDownloads,
  stillOffered,
  streamedFinished,
} from './finishedDownloads';
import { setAbandoned, setFinished } from './library/queries';
import { createProfile, DEFAULT_PROFILE_ID as ME } from './profiles';
import { saveProgress } from './progress';
import { bookFiles, books, libraryRoots } from './schema';
import { addToUpNext } from './upNext';

let n = 0;
const newId = () => `id-${String(++n).padStart(6, '0')}`;

type Now = Parameters<typeof finishedDownloads>[2];

const ADDON = 'https://addon.example/manifest.json';
const MINUTE = 60_000;
const DOWNLOADED = 1_000_000;
const FINISHED = DOWNLOADED + 60 * MINUTE;
const LATER = FINISHED + 60 * MINUTE;

const manifest: Manifest = {
  id: 'example.addon',
  version: '1.0.0',
  name: 'Example',
  description: 'Example add-on',
  protocol: 1,
  types: ['audiobook'],
  resources: ['stream'],
  idPrefixes: ['garden:', 'ol:'],
  catalogs: [],
};

const meta: Meta = {
  id: 'garden:1',
  type: 'audiobook',
  name: 'The Secret Garden',
};

const stream = (extra: Partial<Stream> = {}): Stream => ({
  sourceKey: 'garden:64kb',
  name: 'Example',
  parts: [
    { url: 'https://audio.example/1.mp3', durationMs: 10 * MINUTE, size: 1000 },
    { url: 'https://audio.example/2.mp3', durationMs: 10 * MINUTE, size: 2000 },
  ],
  ...extra,
});

const facts: FinishedDownloadFacts = {
  source: 'local',
  state: 'done',
  savedParts: 2,
  newParts: 0,
  missingParts: 0,
  downloadable: true,
  sourceHere: true,
  offered: false,
  requestedAt: DOWNLOADED,
  completedAt: DOWNLOADED,
  finishedAt: FINISHED,
  lastPlayedAt: FINISHED,
  partwayElsewhere: false,
  queued: false,
  playing: false,
};

describe('clearsWhenFinished', () => {
  it('takes a finished book that can be fetched again', () => {
    expect(clearsWhenFinished(facts)).toBe(true);
    expect(clearsWhenFinished({ ...facts, source: 'addon', offered: true })).toBe(true);
  });

  it.each<[string, Partial<FinishedDownloadFacts>]>([
    ['is not finished', { finishedAt: null }],
    ['is a podcast episode', { source: 'feed' }],
    ['is still downloading', { state: 'queued' }],
    ['has a failed download', { state: 'failed' }],
    ['has no file on the phone now, such as with its SD card out', { savedParts: 0 }],
    ['got new parts, which nobody has heard', { newParts: 1 }],
    ['has a part that is gone from its server', { missingParts: 1 }],
    ['is gone from its server or no longer allows downloads', { downloadable: false }],
    ['has lost its add-on or its server’s login', { sourceHere: false }],
    ['comes from an add-on that did not say it still has it', { source: 'addon', offered: false }],
    ['was asked for again after it was finished', { requestedAt: LATER, completedAt: LATER }],
    ['came in after it was finished', { completedAt: LATER }],
    ['has no time it came in', { completedAt: null }],
    ['was played after it was finished', { lastPlayedAt: LATER }],
    ['is partway for another profile', { partwayElsewhere: true }],
    ['is in Up Next', { queued: true }],
    ['is playing', { playing: true }],
  ])('leaves out a book that %s', (_, change) => {
    const base = { ...facts, ...(change.source === 'addon' ? {} : { offered: true }) };
    expect(clearsWhenFinished({ ...base, ...change })).toBe(false);
  });

  it('counts the place the player saves just after the end as the end', () => {
    expect(clearsWhenFinished({ ...facts, lastPlayedAt: FINISHED + 2_000 })).toBe(true);
  });
});

describe('finishedDownloads', () => {
  let db: Db;
  let bookId: string;
  const NOBODY: Now = { playing: null, offered: new Set<string>() };

  const download = (id: string, at: number) => {
    const plan = planDownload(db, id);
    requestDownload(db, plan, null, at);
    applyDownloadStatuses(
      db,
      '/downloads',
      [
        {
          bookId: id,
          state: 'done',
          bytesDone: 3000,
          bytesTotal: 3000,
          files: plan.files.map((f) => f.name),
          cover: null,
          error: null,
        },
      ],
      at,
    );
  };
  const play = (profile: string, at: number, part = 'dune/1.mp3', positionMs = MINUTE) =>
    saveProgress(db, profile, {
      bookId,
      fileLocation: part,
      filePositionMs: positionMs,
      savedAt: at,
    });
  const someone = () =>
    createProfile(db, { name: 'Mina', avatar: null, kids: false }, DOWNLOADED, newId);
  const ids = (now = NOBODY) => finishedDownloads(db, ME, now).map((d) => d.bookId);

  beforeEach(() => {
    db = createTestDb();
    bookId = seedBook(db, 'dune', [
      { location: 'dune/1.mp3', durationMs: 10 * MINUTE },
      { location: 'dune/2.mp3', durationMs: 10 * MINUTE },
    ]);
    putOnServer(db);
    download(bookId, DOWNLOADED);
    setFinished(db, ME, bookId, true, FINISHED);
  });

  it('lists a finished book from a server, and nothing once its download is gone', () => {
    expect(finishedDownloads(db, ME, NOBODY)).toEqual([getDownload(db, bookId)]);
    removeDownload(db, bookId, LATER);
    expect(ids()).toEqual([]);
  });

  it('never lists the listener’s own files, also with a download row by mistake', () => {
    db.update(libraryRoots).set({ remote: null }).run();
    expect(ids()).toEqual([]);
  });

  it('leaves out a book another profile finished but this one did not', () => {
    setFinished(db, ME, bookId, false, LATER);
    setFinished(db, someone(), bookId, true, LATER);
    expect(ids()).toEqual([]);
  });

  it('leaves out a book gone from its server', () => {
    db.update(books).set({ missingSince: LATER }).run();
    expect(ids()).toEqual([]);
  });

  it('leaves out a book with one part gone from its server', () => {
    db.update(bookFiles)
      .set({ missingSince: LATER })
      .where(eq(bookFiles.location, 'dune/2.mp3'))
      .run();
    expect(ids()).toEqual([]);
  });

  it('leaves out a book whose server refuses the login', () => {
    db.update(libraryRoots)
      .set({
        remote: {
          type: 'webdav',
          url: 'https://dav.example',
          username: '',
          password: '',
          refused: 'login',
        },
      })
      .run();
    expect(ids()).toEqual([]);
  });

  it('leaves out a book of a library add-on that is no longer in the app', () => {
    const from = (addonUrl: string) =>
      db
        .update(libraryRoots)
        .set({
          remote: { type: 'addon', addonUrl, key: 'k', name: 'Shelf', settings: {}, secret: '' },
        })
        .run();
    from('lelap-local://app.lelap.plex/manifest.json');
    expect(ids()).toEqual([bookId]);
    from('lelap-local://example.gone/manifest.json');
    expect(ids()).toEqual([]);
  });

  it('leaves out a book heard or downloaded again after it was finished', () => {
    play(ME, LATER);
    expect(ids()).toEqual([]);
    setFinished(db, ME, bookId, true, LATER);
    expect(ids()).toEqual([bookId]);
    removeDownload(db, bookId, LATER);
    download(bookId, LATER + MINUTE);
    expect(ids()).toEqual([]);
  });

  it('leaves out a book an import marked finished long before it was downloaded', () => {
    setFinished(db, ME, bookId, true, LATER, DOWNLOADED - MINUTE);
    expect(ids()).toEqual([]);
  });

  it('leaves out a book another profile is partway through', () => {
    const mina = someone();
    play(mina, DOWNLOADED + MINUTE);
    expect(ids()).toEqual([]);
    setAbandoned(db, mina, bookId, true, LATER);
    expect(ids()).toEqual([bookId]);
  });

  it('leaves out a book another profile finished and is hearing again', () => {
    const mina = someone();
    setFinished(db, mina, bookId, true, FINISHED);
    expect(ids()).toEqual([bookId]);
    play(mina, LATER);
    expect(ids()).toEqual([]);
  });

  it('leaves out a book in anyone’s Up Next, and the one playing', () => {
    expect(ids({ ...NOBODY, playing: bookId })).toEqual([]);
    expect(ids({ ...NOBODY, playing: 'another' })).toEqual([bookId]);
    addToUpNext(db, someone(), bookId, 'last', LATER);
    expect(ids()).toEqual([]);
  });

  describe('from an add-on', () => {
    let streamed: string;
    const add = (s: Stream = stream()) =>
      addStreamedBook(db, { addonUrl: ADDON, meta, stream: s, now: 1, newId });
    const answers = (body: unknown): Fetcher & { asked: string[] } => {
      const asked: string[] = [];
      const fetcher = async (url: string) => {
        asked.push(decodeURIComponent(url));
        if (body === 'offline') throw new TypeError('Network request failed');
        return { ok: true, status: 200, json: async () => body };
      };
      return Object.assign(fetcher, { asked });
    };
    const ask = (fetcher: Fetcher) =>
      stillOffered(fetcher, db, streamedFinished(db, ME, null)).then((s) => [...s]);

    beforeEach(() => {
      installAddon(db, { url: ADDON, manifest, now: 1, newId });
      streamed = add();
      download(streamed, DOWNLOADED);
      setFinished(db, ME, streamed, true, FINISHED);
    });

    it('lists it only once the add-on said it still has it', async () => {
      expect(streamedFinished(db, ME, null)).toEqual([streamed]);
      expect(ids()).toEqual([bookId]);
      const offered = await stillOffered(answers({ streams: [stream()] }), db, [streamed]);
      expect(ids({ playing: null, offered }).sort()).toEqual([bookId, streamed].sort());
    });

    it('does not ask about a book that stays anyway', () => {
      expect(streamedFinished(db, ME, streamed)).toEqual([]);
      setFinished(db, ME, streamed, false, LATER);
      expect(streamedFinished(db, ME, null)).toEqual([]);
    });

    it('leaves it out when its add-on was removed', async () => {
      removeAddon(db, ADDON, LATER);
      expect(streamedFinished(db, ME, null)).toEqual([]);
      const fetcher = answers({ streams: [stream()] });
      expect([...(await stillOffered(fetcher, db, [streamed]))]).toEqual([]);
      expect(fetcher.asked).toEqual([]);
      expect(ids({ playing: null, offered: new Set([streamed]) })).toEqual([bookId]);
    });

    it('leaves it out when it was added as not to be downloaded', () => {
      add(stream({ downloadable: false }));
      expect(ids({ playing: null, offered: new Set([streamed]) })).toEqual([bookId]);
    });

    it.each<[string, unknown]>([
      ['no longer has the book', { streams: [] }],
      ['has only another recording', { streams: [stream({ sourceKey: 'garden:other' })] }],
      ['no longer allows downloads', { streams: [stream({ downloadable: false })] }],
      ['is still getting it ready', { streams: [stream({ availability: 'preparing' })] }],
      [
        'has fewer parts than were downloaded',
        { streams: [stream({ parts: [{ url: 'https://audio.example/1.mp3' }] })] },
      ],
      ['can’t be reached', 'offline'],
    ])('does not count an add-on that %s', async (_, body) => {
      expect(await ask(answers(body))).toEqual([]);
    });

    it('asks past the kept answers, by the ID the add-on takes', async () => {
      const other = addStreamedBook(db, {
        addonUrl: ADDON,
        meta: { ...meta, id: 'shelf:9' },
        stream: stream({ sourceKey: 'garden:other' }),
        now: 1,
        newId,
      });
      requestDownload(
        db,
        planDownload(db, other),
        { ...meta, id: 'shelf:9', externalIds: { ol: 'OL1W' } },
        1,
      );
      const inits: unknown[] = [];
      const fetcher = answers({ streams: [stream({ sourceKey: 'garden:other' })] });
      const offered = await stillOffered(
        (url, init) => {
          inits.push(init);
          return fetcher(url, init);
        },
        db,
        [other],
      );
      expect([...offered]).toEqual([other]);
      expect(fetcher.asked).toEqual(['https://addon.example/stream/audiobook/ol:OL1W.json']);
      expect(inits).toEqual([expect.objectContaining({ cache: 'no-store' })]);
    });
  });
});
