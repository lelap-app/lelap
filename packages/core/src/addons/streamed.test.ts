import type { Meta, Stream } from '@lelap/sdk';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';

import { createTestDb } from '../../test/db';
import { ROOT, scanned } from '../../test/files';
import { addBookmark, listBookmarks } from '../bookmarks';
import type { Db } from '../db';
import { learnFileDuration } from '../library/bookFiles';
import { applyScan, splitScanned, upsertRoot } from '../library/scan';
import {
  bookFraction,
  getBook,
  listBooks,
  listBooksById,
  saveFoundChapters,
} from '../library/queries';
import { DEFAULT_PROFILE_ID as ME } from '../profiles';
import { resumePoint, saveProgress } from '../progress';
import { bookFiles, books, progress } from '../schema';
import {
  addStreamedBook,
  chaptersOnceMeasured,
  findBookBySource,
  findStreamedBook,
  partTranscripts,
  removeStreamedBook,
  takeLaterTranscripts,
} from './streamed';

let n = 0;
const newId = () => `id-${String(++n).padStart(6, '0')}`;

const ADDON = 'https://addon.example/librivox/manifest.json';

const meta: Meta = {
  id: 'librivox:garden',
  type: 'audiobook',
  name: 'The Secret Garden',
  author: 'Frances Hodgson Burnett',
  cover: 'https://img.example/garden.jpg',
};

const parts = (count: number, sourceKey = 'librivox:garden:64kb'): Stream => ({
  sourceKey,
  name: 'LibriVox',
  parts: Array.from({ length: count }, (_, i) => ({
    url: `https://audio.example/garden_${i + 1}.mp3`,
    title: `Chapter ${i + 1}`,
    durationMs: 60_000,
  })),
});

const add = (db: Db, stream: Stream, item: Meta = meta, now = 100) =>
  addStreamedBook(db, { addonUrl: ADDON, meta: item, stream, now, newId });

describe('addStreamedBook', () => {
  let db: Db;
  beforeEach(() => {
    db = createTestDb();
  });

  it('adds a streamed book with its parts and one chapter per part', () => {
    const bookId = add(db, parts(3));
    const detail = getBook(db, ME, bookId);
    expect(detail?.book).toMatchObject({
      title: 'The Secret Garden',
      author: 'Frances Hodgson Burnett',
      coverUrl: 'https://img.example/garden.jpg',
      source: 'addon',
      durationMs: 180_000,
      missing: false,
    });
    expect(detail?.files.map((f) => f.uri)).toEqual([
      'https://audio.example/garden_1.mp3',
      'https://audio.example/garden_2.mp3',
      'https://audio.example/garden_3.mp3',
    ]);
    expect(detail?.chapters).toEqual([
      { title: 'Chapter 1', startMs: 0 },
      { title: 'Chapter 2', startMs: 60_000 },
      { title: 'Chapter 3', startMs: 120_000 },
    ]);
    expect(listBooks(db, ME, 'recent')).toHaveLength(1);
  });

  it('adds a single-file stream with its own chapters', () => {
    const bookId = add(db, {
      sourceKey: 'one',
      name: 'Source',
      url: 'https://audio.example/garden.m4b',
      durationMs: 3_600_000,
      chapters: [
        { title: 'Opening', startMs: 0 },
        { title: 'Middle', startMs: 1_800_000 },
      ],
    });
    const detail = getBook(db, ME, bookId);
    expect(detail?.files).toHaveLength(1);
    expect(detail?.book.durationMs).toBe(3_600_000);
    expect(detail?.chapters.map((c) => c.title)).toEqual(['Opening', 'Middle']);
  });

  describe('a stream without a length (M140)', () => {
    const bare: Stream = {
      sourceKey: 'bare',
      name: 'Source',
      url: 'https://audio.example/waiting.mp3',
    };
    const fileOf = (bookId: string) => getBook(db, ME, bookId)?.files[0];

    it('takes the length the player measured', () => {
      const bookId = add(db, bare);
      expect(getBook(db, ME, bookId)?.book.durationMs).toBe(0);
      const file = fileOf(bookId);
      expect(learnFileDuration(db, file?.location ?? '', 30_000.4)).toBe(true);
      expect(getBook(db, ME, bookId)?.book.durationMs).toBe(30_000);
      expect(fileOf(bookId)?.durationMs).toBe(30_000);
      // Once known, a later report changes nothing.
      expect(learnFileDuration(db, file?.location ?? '', 31_000)).toBe(false);
      expect(getBook(db, ME, bookId)?.book.durationMs).toBe(30_000);
    });

    it('ignores an unknown length and a file it does not know', () => {
      const bookId = add(db, bare);
      expect(learnFileDuration(db, fileOf(bookId)?.location ?? '', 0)).toBe(false);
      expect(learnFileDuration(db, fileOf(bookId)?.location ?? '', Number.NaN)).toBe(false);
      expect(learnFileDuration(db, 'stream:other:0', 30_000)).toBe(false);
    });

    it('keeps a measured length when the stream is added again without one', () => {
      const bookId = add(db, bare);
      learnFileDuration(db, fileOf(bookId)?.location ?? '', 30_000);
      expect(add(db, bare, meta, 200)).toBe(bookId);
      expect(getBook(db, ME, bookId)?.book.durationMs).toBe(30_000);
    });

    it('takes the add-on’s length over a measured one', () => {
      const bookId = add(db, bare);
      learnFileDuration(db, fileOf(bookId)?.location ?? '', 30_000);
      add(db, { ...bare, durationMs: 29_000 }, meta, 200);
      expect(getBook(db, ME, bookId)?.book.durationMs).toBe(29_000);
    });

    it('forgets a measured length when the file changes', () => {
      const bookId = add(db, bare);
      learnFileDuration(db, fileOf(bookId)?.location ?? '', 30_000);
      add(db, { ...bare, url: 'https://audio.example/other.mp3' }, meta, 200);
      expect(getBook(db, ME, bookId)?.book.durationMs).toBe(0);
    });
  });

  describe('chapters from the meta', () => {
    const chapters = [
      { title: 'Opening Credits', startMs: 0 },
      { title: 'Chapter 1', startMs: 40_000 },
      { title: 'Chapter 2', startMs: 100_000 },
    ];
    const withChapters: Meta = { ...meta, durationMs: 180_000, chapters };
    const file = (durationMs?: number): Stream => ({
      sourceKey: 'file',
      name: 'Source',
      url: 'https://audio.example/garden.m4b',
      ...(durationMs === undefined ? {} : { durationMs }),
    });
    const titles = (bookId: string) => getBook(db, ME, bookId)?.chapters.map((c) => c.title);

    it('apply to a single file of the same length', () => {
      expect(titles(add(db, file(185_000), withChapters))).toEqual([
        'Opening Credits',
        'Chapter 1',
        'Chapter 2',
      ]);
    });

    it('apply to parts of the same length, over the part titles', () => {
      expect(titles(add(db, parts(3), withChapters))).toEqual([
        'Opening Credits',
        'Chapter 1',
        'Chapter 2',
      ]);
    });

    it('are left out for another recording', () => {
      expect(titles(add(db, file(240_000), withChapters))).toEqual([]);
      expect(titles(add(db, parts(4, 'other'), withChapters))).toEqual([
        'Chapter 1',
        'Chapter 2',
        'Chapter 3',
        'Chapter 4',
      ]);
    });

    describe('once the last part is measured (M155)', () => {
      const unmeasured = (count: number): Stream => ({
        sourceKey: 'ia:garden:deriving',
        name: 'Internet Archive',
        parts: Array.from({ length: count }, (_, i) => ({
          url: `https://archive.example/garden_${i + 1}.mp3`,
          title: `Part ${i + 1}`,
        })),
      });
      const waiting = (bookId: string) =>
        db.select({ item: books.addonItem }).from(books).where(eq(books.id, bookId)).get()?.item
          ?.waitingChapters;
      const measure = (bookId: string, ms: number[]) => {
        const files = getBook(db, ME, bookId)?.files ?? [];
        files.forEach((f, i) => {
          if (learnFileDuration(db, f.location, ms[i] ?? 0))
            chaptersOnceMeasured(db, bookId, 500, newId);
        });
      };

      it("take the meta's chapters without adding the book again", () => {
        const bookId = add(db, unmeasured(3), withChapters);
        expect(titles(bookId)).toEqual([]);
        expect(waiting(bookId)?.chapters).toHaveLength(3);
        measure(bookId, [60_000, 60_000]);
        expect(titles(bookId)).toEqual([]);
        measure(bookId, [60_000, 60_000, 61_000]);
        expect(titles(bookId)).toEqual(['Opening Credits', 'Chapter 1', 'Chapter 2']);
        expect(waiting(bookId)).toBeUndefined();
      });

      it('fall back to one chapter per part for another recording', () => {
        const bookId = add(db, unmeasured(2), withChapters);
        measure(bookId, [200_000, 200_000]);
        expect(getBook(db, ME, bookId)?.chapters.map((c) => [c.title, c.startMs])).toEqual([
          ['Part 1', 0],
          ['Part 2', 200_000],
        ]);
      });

      it('replace chapters found from silences', () => {
        const bookId = add(db, unmeasured(3), withChapters);
        saveFoundChapters(db, bookId, [{ title: 'Found', startMs: 0 }], 300, newId);
        measure(bookId, [60_000, 60_000, 60_000]);
        expect(titles(bookId)).toEqual(['Opening Credits', 'Chapter 1', 'Chapter 2']);
      });

      it('wait for nothing when the parts came with lengths', () => {
        const bookId = add(db, parts(3), withChapters);
        expect(waiting(bookId)).toBeUndefined();
      });
    });

    it('are left out when the file has no known length', () => {
      expect(titles(add(db, file(), withChapters))).toEqual([]);
    });

    it('apply to any single file when the meta has no length', () => {
      expect(titles(add(db, file(), { ...meta, chapters }))).toHaveLength(3);
    });

    it("never replace the stream's own", () => {
      const own = { ...file(180_000), chapters: [{ title: 'Own', startMs: 0 }] };
      expect(titles(add(db, own, withChapters))).toEqual(['Own']);
    });
  });

  it('shows the total of eight unmeasured parts once each was opened (M152)', () => {
    const unmeasured: Stream = {
      sourceKey: 'librivox:garden:unmeasured',
      name: 'LibriVox',
      parts: Array.from({ length: 8 }, (_, i) => ({ url: `https://audio.example/u_${i + 1}.mp3` })),
    };
    const bookId = add(db, unmeasured);
    const files = getBook(db, ME, bookId)?.files ?? [];
    expect(files).toHaveLength(8);
    expect(getBook(db, ME, bookId)?.book.durationMs).toBe(0);
    // Part 3 of 8 playing: progress counts parts until the total is known.
    saveProgress(db, ME, {
      bookId,
      fileLocation: files[2]?.location ?? '',
      filePositionMs: 1_000,
      savedAt: 200,
    });
    const listed = listBooksById(db, ME, [bookId])[0];
    expect(listed?.partsDone).toBeCloseTo(2 / 8);
    expect(listed && bookFraction(listed)).toBeCloseTo(0.25);
    for (const [i, f] of files.entries()) {
      learnFileDuration(db, f.location, 60_000);
      const total = getBook(db, ME, bookId)?.book.durationMs;
      expect(total).toBe(i === 7 ? 480_000 : 0);
    }
    const measured = listBooksById(db, ME, [bookId])[0];
    expect(measured?.partsDone).toBeNull();
  });

  it('refreshes the same book and keeps the place in its part', () => {
    const bookId = add(db, parts(3));
    const location = getBook(db, ME, bookId)?.files[1]?.location ?? '';
    saveProgress(db, ME, { bookId, fileLocation: location, filePositionMs: 5_000, savedAt: 200 });

    expect(add(db, parts(4), meta, 300)).toBe(bookId);

    expect(getBook(db, ME, bookId)?.files).toHaveLength(4);
    expect(resumePoint(db, ME, bookId)).toEqual({ index: 1, location, positionMs: 5_000 });
  });

  it('falls back to the book offset when the source changes', () => {
    const bookId = add(db, parts(3));
    const location = getBook(db, ME, bookId)?.files[1]?.location ?? '';
    saveProgress(db, ME, { bookId, fileLocation: location, filePositionMs: 5_000, savedAt: 200 });

    expect(add(db, parts(2, 'other-recording'), meta, 300)).toBe(bookId);

    const files = getBook(db, ME, bookId)?.files ?? [];
    expect(files.every((f) => f.location.startsWith('stream:other-recording:'))).toBe(true);
    expect(resumePoint(db, ME, bookId)).toMatchObject({ index: 1, positionMs: 5_000 });
  });

  it('keeps chapters found from silences only while the parts stay the same', () => {
    const single = (url: string, durationMs = 3_600_000): Stream => ({
      sourceKey: 'librivox:garden:single',
      name: 'LibriVox',
      parts: [{ url, title: 'Whole book', durationMs }],
    });
    const bookId = add(db, single('https://audio.example/garden.mp3'));
    const found = [
      { title: 'Part 1', startMs: 0 },
      { title: 'Part 2', startMs: 600_000 },
    ];
    expect(saveFoundChapters(db, bookId, found, 150, newId)).toBe(true);
    add(db, single('https://audio.example/garden.mp3'), meta, 200);
    expect(getBook(db, ME, bookId)?.chapters).toEqual(found);
    add(db, single('https://audio.example/garden-new.mp3', 3_500_000), meta, 300);
    expect(getBook(db, ME, bookId)?.chapters).toEqual([]);
  });

  it('finds the same book when another item plays the same recording', () => {
    const bookId = add(db, parts(2));
    const other: Meta = { ...meta, id: 'ol:OL1W', name: 'Secret Garden', cover: undefined };
    expect(findBookBySource(db, 'librivox:garden:64kb')).toBe(bookId);
    expect(add(db, parts(2), other, 300)).toBe(bookId);
    expect(findStreamedBook(db, 'audiobook', 'librivox:garden')).toBe(bookId);
    expect(findStreamedBook(db, 'audiobook', 'ol:OL2W')).toBeNull();
    expect(getBook(db, ME, bookId)?.book).toMatchObject({
      title: 'The Secret Garden',
      coverUrl: 'https://img.example/garden.jpg',
    });
  });
});

describe('streamed books next to a local folder', () => {
  it('are never marked missing or regrouped by a rescan', () => {
    const db = createTestDb();
    const bookId = add(db, parts(2));
    const location = getBook(db, ME, bookId)?.files[0]?.location ?? '';
    saveProgress(db, ME, { bookId, fileLocation: location, filePositionMs: 9_000, savedAt: 200 });
    addBookmark(db, ME, newId, {
      bookId,
      fileLocation: location,
      filePositionMs: 1_000,
      note: null,
      now: 200,
    });

    const rootId = upsertRoot(
      db,
      { uri: `content://${ROOT}`, name: 'Audiobooks', location: ROOT },
      300,
      newId,
    );
    const { listed, tags } = splitScanned([scanned('Novel/01.mp3')]);
    applyScan(db, {
      rootId,
      rootLocation: ROOT,
      listed,
      tags,
      folderCovers: new Map(),
      now: 300,
      newId,
    });
    // And a second scan in which the local book has gone.
    applyScan(db, {
      rootId,
      rootLocation: ROOT,
      listed: [],
      tags: new Map(),
      folderCovers: new Map(),
      now: 400,
      newId,
    });

    const streamed = db.select().from(books).where(eq(books.id, bookId)).get();
    expect(streamed?.missingSince).toBeNull();
    expect(
      db
        .select()
        .from(bookFiles)
        .where(eq(bookFiles.bookId, bookId))
        .all()
        .map((f) => f.missingSince),
    ).toEqual([null, null]);
    expect(resumePoint(db, ME, bookId)).toEqual({ index: 0, location, positionMs: 9_000 });
    expect(listBookmarks(db, ME, bookId)).toHaveLength(1);
  });
});

describe('removeStreamedBook', () => {
  it('removes a streamed book with its place', () => {
    const db = createTestDb();
    const bookId = add(db, parts(2));
    const location = getBook(db, ME, bookId)?.files[0]?.location ?? '';
    saveProgress(db, ME, { bookId, fileLocation: location, filePositionMs: 1, savedAt: 200 });

    expect(removeStreamedBook(db, bookId)).toBe(true);
    expect(db.select().from(books).all()).toHaveLength(0);
    expect(db.select().from(bookFiles).all()).toHaveLength(0);
    expect(db.select().from(progress).all()).toHaveLength(0);
  });

  it('leaves local books alone', () => {
    const db = createTestDb();
    const rootId = upsertRoot(
      db,
      { uri: `content://${ROOT}`, name: 'Audiobooks', location: ROOT },
      1,
      newId,
    );
    const { listed, tags } = splitScanned([scanned('Novel/01.mp3')]);
    applyScan(db, {
      rootId,
      rootLocation: ROOT,
      listed,
      tags,
      folderCovers: new Map(),
      now: 1,
      newId,
    });
    const local = db.select().from(books).get();
    expect(removeStreamedBook(db, local?.id ?? '')).toBe(false);
    expect(db.select().from(books).all()).toHaveLength(1);
  });
});

describe('partTranscripts', () => {
  const text = (i: number) => ({
    url: `https://addon.example/lectures/transcript/garden/${i}.txt`,
    type: 'text/plain',
    language: 'en',
  });
  const withTranscripts = (): Stream => {
    const stream = parts(3);
    if (!('parts' in stream)) throw new Error('Expected parts');
    return {
      ...stream,
      parts: stream.parts.map((p, i) => (i === 1 ? p : { ...p, transcripts: [text(i)] })),
    };
  };

  it('finds the playing part’s transcripts, shaped like a feed’s', () => {
    const db = createTestDb();
    const bookId = add(db, withTranscripts());
    const at = (i: number) => partTranscripts(db, bookId, `stream:librivox:garden:64kb:${i}`);
    expect(at(0)).toEqual([{ ...text(0), rel: null }]);
    expect(at(1)).toEqual([]);
    expect(at(2)).toEqual([{ ...text(2), rel: null }]);
    expect(at(3)).toEqual([]);
    expect(partTranscripts(db, 'nobody', 'stream:librivox:garden:64kb:0')).toEqual([]);
  });

  it('forgets them when the add-on stops sending them', () => {
    const db = createTestDb();
    const bookId = add(db, withTranscripts());
    expect(db.select().from(books).get()?.addonItem?.transcripts).toHaveLength(3);
    add(db, parts(3), meta, 200);
    expect(db.select().from(books).get()?.addonItem).not.toHaveProperty('transcripts');
    expect(partTranscripts(db, bookId, 'stream:librivox:garden:64kb:0')).toEqual([]);
  });

  it('takes ones the add-on sends later for a book already in the library', () => {
    const db = createTestDb();
    const bookId = add(db, parts(3));
    expect(takeLaterTranscripts(db, bookId, withTranscripts(), 200)).toBe(true);
    expect(partTranscripts(db, bookId, 'stream:librivox:garden:64kb:2')).toEqual([
      { ...text(2), rel: null },
    ]);
    // Newer, so a sync brings it to the other devices.
    expect(db.select().from(books).get()?.updatedAt).toBe(200);
    // Nothing new, none at all, other parts or another recording change nothing.
    expect(takeLaterTranscripts(db, bookId, withTranscripts(), 300)).toBe(false);
    expect(takeLaterTranscripts(db, bookId, parts(3), 300)).toBe(false);
    expect(takeLaterTranscripts(db, bookId, parts(2), 300)).toBe(false);
    const other = { ...withTranscripts(), sourceKey: 'librivox:other' };
    expect(takeLaterTranscripts(db, bookId, other, 300)).toBe(false);
    expect(db.select().from(books).get()?.updatedAt).toBe(200);
  });

  it('takes them from another item that plays the same recording', () => {
    const db = createTestDb();
    const bookId = add(db, parts(3));
    const work: Meta = { ...meta, id: 'openlibrary:OL1W' };
    expect(add(db, withTranscripts(), work, 200)).toBe(bookId);
    expect(db.select().from(books).get()?.addonItem?.id).toBe(meta.id);
    expect(partTranscripts(db, bookId, 'stream:librivox:garden:64kb:2')).toEqual([
      { ...text(2), rel: null },
    ]);
  });
});
