import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';

import { createPlannedDb } from '../test/db';
import { seedBook } from '../test/seed';
import { LOCAL_SCHEME } from './addons/local';
import { saveStreamHeaders, streamHeadersFor, streamHeadersFrom } from './addons/streamHeaders';
import { addStreamedBook } from './addons/streamed';
import { seedBigLibrary } from './bigLibrary';
import type { Db } from './db';
import { planDownload, requestDownload } from './downloads';
import { episodeMarks, showAsBook, showAsPodcast } from './library/folderPodcast';
import { hideBooks } from './library/hidden';
import { linkBook } from './library/links';
import { setOwnChapters } from './library/ownChapters';
import { getBook, saveFoundChapters, setFinished, setSpeed } from './library/queries';
import { isLiveBook, streamMime } from './live';
import { type PlayFacts, readPlayFacts } from './playFacts';
import {
  automaticEpisodeFiles,
  chooseEpisodeFile,
  chooseEpisodeFiles,
  setAudioChoice,
} from './podcasts/alternates';
import {
  episodeBook,
  episodeDetail,
  listEpisodes,
  saveFeed,
  setTrim,
  subscribe,
  trimOfBook,
} from './podcasts/repository';
import { parseFeed } from './podcasts/rss';
import { DEFAULT_PROFILE_ID as ME } from './profiles';
import { resumePoint, saveProgress } from './progress';
import { bookFiles, books, chapters, type KindTags, profiles } from './schema';
import { bookSound, setBookSound } from './sound';

const OTHER = 'other-profile';
const NOBODY = 'new-profile';
const HOUR = 3_600_000;
const IN_APP = `${LOCAL_SCHEME}org.example.shelf/manifest.json`;
const hostsOf = () => ['audio.example'];

let n = 0;
const newId = () => `facts-${String(++n).padStart(6, '0')}`;

/** The same answer, one book at a time, as the player's load read it before. */
function oneByOne(db: Db, profileId: string, bookId: string): PlayFacts | null {
  const detail = getBook(db, profileId, bookId);
  const saved = resumePoint(db, profileId, bookId);
  if (!detail || !saved) return null;
  return {
    detail,
    saved,
    trim: trimOfBook(db, profileId, bookId),
    live: isLiveBook(db, bookId),
    mime: streamMime(db, bookId),
    auto: automaticEpisodeFiles(db, profileId, bookId),
    marks: episodeMarks(db, profileId, bookId),
    sound: bookSound(db, profileId, bookId).overrides,
    chaptersUrl: episodeDetail(db, bookId)?.extras?.chaptersUrl ?? null,
    streamHeaders: expect.toSatisfy(
      (row: PlayFacts['streamHeaders']) =>
        JSON.stringify(streamHeadersFrom(row, 'https://audio.example/a.mp3', hostsOf)) ===
        JSON.stringify(streamHeadersFor(db, bookId, 'https://audio.example/a.mp3', hostsOf)),
    ) as PlayFacts['streamHeaders'],
  };
}

const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:podcast="https://podcastindex.org/namespace/1.0"><channel><title>Hour</title>
${[1, 2, 3, 4]
  .map(
    (i) => `<item><title>Episode ${i}</title><guid>ep-${i}</guid>
  <pubDate>Mon, 0${i} Jun 2026 08:00:00 GMT</pubDate>
  <enclosure url="https://cdn.example.org/ep${i}.mp3" type="audio/mpeg" length="9000"/>
  <podcast:chapters url="https://cdn.example.org/ep${i}.json" type="application/json+chapters"/>
  <podcast:alternateEnclosure type="audio/aac" length="100"><podcast:source uri="https://cdn.example.org/ep${i}-small.aac"/></podcast:alternateEnclosure>
  </item>`,
  )
  .join('')}
</channel></rss>`;

/** One of each kind of book the player's load treats in its own way, by name. */
async function seedEveryKind(db: Db): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  db.insert(profiles)
    .values([OTHER, NOBODY].map((id) => ({ id, name: id, createdAt: 0, updatedAt: 0 })))
    .run();
  const local = (name: string, lengths = [HOUR, HOUR, HOUR]) => {
    const files = lengths.map((durationMs, i) => ({ location: `${name}/${i}`, durationMs }));
    const id = seedBook(db, name, files);
    ids.set(name, id);
    return id;
  };
  const place = (profile: string, name: string, file: number, ms: number, at: number) =>
    saveProgress(
      db,
      profile,
      {
        bookId: ids.get(name) ?? '',
        fileLocation: `${name}/${file}`,
        filePositionMs: ms,
        savedAt: at,
      },
      'app',
    );
  const withChapters = (bookId: string, titles: string[]) =>
    db
      .insert(chapters)
      .values(
        titles.map((title, idx) => ({
          id: newId(),
          bookId,
          idx,
          title,
          startMs: idx * 600_000,
          updatedAt: 0,
        })),
      )
      .run();

  local('no chapters, never played');
  withChapters(local('untitled chapters'), ['', 'Two', ' ']);
  place(ME, 'untitled chapters', 1, 5_000, 10);
  place(OTHER, 'untitled chapters', 2, 7_000, 11);

  const found = local('found chapters');
  saveFoundChapters(db, found, [{ title: '', startMs: 0 }, { title: '', startMs: HOUR }], 1, newId); // prettier-ignore
  setOwnChapters(db, OTHER, found, [{ title: '', startMs: HOUR }, { title: 'Mine', startMs: 2 * HOUR }], 3 * HOUR, 2); // prettier-ignore

  const own = local('own chapters past the end');
  withChapters(own, ['One', 'Two']);
  setOwnChapters(db, ME, own, [{ title: 'A', startMs: 0 }, { title: 'B', startMs: 9 * HOUR }], 10 * HOUR, 2); // prettier-ignore

  const gap = local('a file gone in the middle');
  place(ME, 'a file gone in the middle', 1, 9_000, 20);
  place(OTHER, 'a file gone in the middle', 2, 9_000, 20);
  db.update(bookFiles)
    .set({ missingSince: 30 })
    .where(eq(bookFiles.location, 'a file gone in the middle/1'))
    .run();
  const gone = local('every file gone');
  db.update(bookFiles).set({ missingSince: 30 }).where(eq(bookFiles.bookId, gone)).run();
  db.update(books).set({ missingSince: 30 }).where(eq(books.id, gone)).run();

  place(ME, 'found chapters', 1, 9_000, 40);
  setFinished(db, ME, found, true, 50);
  local('heard again');
  setFinished(db, ME, ids.get('heard again') ?? '', true, 50);
  place(ME, 'heard again', 1, 9_000, 50 + HOUR);
  local('stands at its end');
  place(ME, 'stands at its end', 2, HOUR - 500, 60);
  local('lengths unknown', [0, 0]);
  place(ME, 'lengths unknown', 1, 4_000, 60);

  const show = local('shown as a podcast');
  place(ME, 'shown as a podcast', 1, 9_000, 70);
  showAsPodcast(db, ME, show, 71);
  place(ME, 'shown as a podcast', 2, HOUR - 100, 72);
  const back = local('a book again');
  place(ME, 'a book again', 1, 9_000, 70);
  showAsPodcast(db, ME, back, 71);
  showAsBook(db, ME, back, 72);

  const sounds = local('own sound and speed');
  setSpeed(db, ME, sounds, 1.5, 80);
  setBookSound(db, ME, sounds, { voiceEq: true, skipSilence: false }, 80);
  hideBooks(db, ME, [gap], 81);

  const tags = (bookId: string, kindTags: Partial<KindTags>) =>
    db
      .update(bookFiles)
      .set({
        kindTags: {
          genre: null,
          isrc: null,
          track: null,
          year: null,
          narrator: null,
          mediaKind: null,
          ...kindTags,
        },
      })
      .where(eq(bookFiles.bookId, bookId))
      .run();
  tags(local('tagged'), { narrator: ' Ann ', series: 'Dune #1', description: 'D', language: 'en' });
  tags(local('a song'), { narrator: 'Composer', mediaKind: 'music' });
  const matched = local('matched with a catalog');
  tags(matched, { series: 'From tags' });
  db.update(books).set({ coverPath: '/covers/m.jpg' }).where(eq(books.id, matched)).run();
  linkBook(db, matched, { type: 'audiobook', id: 'ol:OL1W' }, 90, {
    title: 'Work',
    author: 'W',
    cover: 'https://c.example/w.jpg',
    series: 'Saga #2',
  });

  const stream = (name: string, over: object, headers?: Record<string, string>) => {
    const id = addStreamedBook(db, {
      addonUrl: IN_APP,
      meta: { type: 'audiobook', id: `x:${name}`, name },
      stream: { sourceKey: name, name: 'Shelf', url: `https://audio.example/${n}.mp3`, ...over },
      now: 100,
      newId,
    });
    saveStreamHeaders(db, id, IN_APP, headers, 100);
    ids.set(name, id);
    return id;
  };
  stream('streamed', { durationMs: HOUR, chapters: [{ title: 'Opening', startMs: 0 }] });
  stream('streamed with a login', { durationMs: HOUR }, { Authorization: 'secret' });
  stream('live', { live: true, mime: 'application/x-mpegurl' });
  const moved = stream('login of another add-on', {}, { Authorization: 'old' });
  const item = db.select().from(books).where(eq(books.id, moved)).get()?.addonItem;
  if (!item) throw new Error('A streamed book keeps its item.');
  db.update(books)
    .set({ addonItem: { ...item, addonUrl: 'https://elsewhere.example/manifest.json' } })
    .where(eq(books.id, moved))
    .run();
  const saved = stream('downloaded', { durationMs: HOUR });
  requestDownload(db, planDownload(db, saved), null, 100);
  db.update(bookFiles)
    .set({ downloadPath: '/downloads/a.mp3' })
    .where(eq(bookFiles.bookId, saved))
    .run();

  const { podcastId } = saveFeed(
    db,
    'https://feeds.example.org/hour.xml',
    await parseFeed(rss),
    { etag: null, lastModified: null },
    110,
    newId,
  );
  for (const profile of [ME, OTHER]) subscribe(db, profile, podcastId, 110);
  setTrim(db, ME, podcastId, { skipIntroMs: 30_000, skipOutroMs: 10_000 }, 111);
  setAudioChoice(db, OTHER, podcastId, 'smallest', 111);
  const episodes = listEpisodes(db, ME, podcastId);
  for (const [i, e] of episodes.slice(0, 3).entries()) {
    ids.set(`episode ${i}`, episodeBook(db, e.id, 112, newId));
  }
  const first = ids.get('episode 0') ?? '';
  setBookSound(db, ME, first, { evenLoudness: true }, 113);
  // Not their show: the episode keeps its own sound.
  setBookSound(db, NOBODY, first, { voiceEq: true }, 113);
  setOwnChapters(db, ME, first, [{ title: 'Own', startMs: 5 }], HOUR, 113);
  requestDownload(db, planDownload(db, ids.get('episode 1') ?? ''), null, 114);
  return ids;
}

describe('readPlayFacts', () => {
  const { db, plans } = createPlannedDb();
  let ids: Map<string, string>;

  beforeAll(async () => {
    ids = await seedEveryKind(db);
    seedBigLibrary(db, ME, { books: 120, podcasts: 5, episodesPerPodcast: 4 });
  });

  it.each([ME, OTHER, NOBODY])('reads many books as one by one, for %s', (profile) => {
    const facts = readPlayFacts(db, profile, [...ids.values()]);
    for (const [name, id] of ids) {
      const expected = oneByOne(db, profile, id);
      if (expected) expect(facts.get(id), name).toEqual(expected);
      else expect(facts.has(id), name).toBe(false);
    }
    expect(facts.size).toBe(ids.size - 1);
  });

  it('covers what it says: the kinds of book differ', () => {
    const facts = readPlayFacts(db, ME, [...ids.values()]);
    const of = (name: string) => facts.get(ids.get(name) ?? '');
    expect(of('no chapters, never played')?.detail.chapters).toEqual([]);
    expect(of('untitled chapters')?.saved).toMatchObject({ index: 1, positionMs: 5_000 });
    expect(of('found chapters')?.saved).toMatchObject({ index: 0, positionMs: 0 });
    expect(of('heard again')?.saved).toMatchObject({ index: 1, positionMs: 9_000 });
    expect(of('stands at its end')?.saved.index).toBe(0);
    expect(of('own chapters past the end')?.detail).toMatchObject({
      ownChapters: true,
      chapters: [{ title: 'A', startMs: 0 }],
    });
    expect(of('shown as a podcast')?.marks?.skipsPlayed).toBe(true);
    expect(of('a book again')?.marks?.skipsPlayed).toBe(false);
    expect(of('matched with a catalog')?.detail).toMatchObject({
      series: 'Saga #2',
      book: { coverUrl: 'https://c.example/w.jpg', coverPath: null },
    });
    expect(of('live')).toMatchObject({ live: true, mime: 'application/x-mpegurl' });
    const login = (name: string) =>
      streamHeadersFrom(of(name)?.streamHeaders ?? null, 'https://audio.example/a.mp3', hostsOf);
    expect(login('streamed with a login')).toEqual({ Authorization: 'secret' });
    expect(login('login of another add-on')).toEqual({});
    expect(of('episode 0')).toMatchObject({
      trim: { skipIntroMs: 30_000 },
      sound: { evenLoudness: true },
      auto: { metered: expect.stringContaining('small') as string },
      chaptersUrl: expect.stringContaining('.json') as string,
      detail: { ownChapters: true },
    });
    expect(of('episode 1')?.auto).toBeNull();
    expect(of('every file gone')).toBeUndefined();
  });

  it('leaves out a book that is gone, and takes an id twice', () => {
    const id = ids.get('tagged') ?? '';
    expect([...readPlayFacts(db, ME, [id, 'gone', id]).keys()]).toEqual([id]);
    expect(readPlayFacts(db, ME, []).size).toBe(0);
  });

  it('reads a hundred books in a few queries, none of them through a whole table', () => {
    const many = Array.from({ length: 100 }, (_, i) => `bench-book-${i}`);
    const queries = plans(() => readPlayFacts(db, ME, many));
    // One book took about 25 queries of its own.
    expect(queries.length).toBeLessThan(25);
    for (const { sql, plan } of queries) {
      expect(
        plan.filter((line) => /^SCAN (?!libraryRoots|library_roots)/.test(line)),
        sql,
      ).toEqual([]);
    }
  });
});

describe('chooseEpisodeFiles', () => {
  it.each([true, false])('points each episode as one by one, on mobile data: %s', async (data) => {
    const answers = [];
    for (const together of [true, false]) {
      n = 0;
      const { db } = createPlannedDb();
      const ids = [...(await seedEveryKind(db)).values()];
      for (const profile of [ME, OTHER]) {
        const changed = together
          ? chooseEpisodeFiles(db, profile, ids, data, 200)
          : ids.filter((id) => chooseEpisodeFile(db, profile, id, data, 200));
        const files = db.select().from(bookFiles).all();
        answers.push({
          together,
          changed: changed.map((id) => ids.indexOf(id)),
          files: files.map((f) => [f.location, f.uri, f.relPath, f.size, f.updatedAt]),
        });
      }
    }
    const [a, b, c, d] = answers.map(({ changed, files }) => ({ changed, files }));
    expect(a).toEqual(c);
    expect(b).toEqual(d);
    expect((a?.changed.length ?? 0) + (b?.changed.length ?? 0)).toBeGreaterThan(0);
  });
});
