// What the player needs to know of books, read for many of them in a few queries.
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';

import type { SealedStreamHeaders } from './addons/streamHeaders';
import type { Db } from './db';
import { presentFileColumns } from './library/bookFiles';
import { type EpisodeMarks, episodeMarksIn } from './library/folderPodcast';
import { linkedSeriesByKey } from './library/links';
import { fitOwnChapters } from './library/ownChapters';
import { type BookDetail, bookDetail, listBooksById } from './library/queries';
import type { FilePosition } from './library/timeline';
import { audioFilesOf, automaticFilesIn, holdsFile } from './podcasts/alternates';
import { resumePointIn } from './progress';
import {
  bookFiles,
  books,
  chapters,
  downloads,
  episodes,
  libraryEntries,
  ownChapters,
  podcasts,
  progress,
  streamHeaders,
  subscriptions,
} from './schema';
import { pickOverrides, type SoundOverrides } from './sound';
import { episodeKey } from './sync/keys';

/**
 * A book as the player loads it for one profile. Each part is what the function named beside it
 * gives for that book alone; the two share their rules, and a test compares them.
 */
export type PlayFacts = {
  /** `getBook`. */
  detail: BookDetail;
  /** `resumePoint`. */
  saved: FilePosition;
  /** `trimOfBook`. */
  trim: { skipIntroMs: number; skipOutroMs: number };
  /** `isLiveBook`. */
  live: boolean;
  /** `streamMime`. */
  mime: string | null;
  /** `automaticEpisodeFiles`. */
  auto: { unmetered: string; metered: string } | null;
  /** `episodeMarks`. */
  marks: EpisodeMarks | null;
  /** `bookSound`. */
  sound: SoundOverrides;
  /** An episode's chapters file, from `episodeDetail`. */
  chaptersUrl: string | null;
  /** For `streamHeadersFrom`. */
  streamHeaders: SealedStreamHeaders | null;
};

/**
 * Reads many books at once: the car's shelves are about 150, and one at a time each took some 25
 * queries, a second of JavaScript in a large library (M126). Hidden books too. Books that are
 * gone, or have no file on disk, are left out.
 */
export function readPlayFacts(
  db: Db,
  profileId: string,
  bookIds: readonly string[],
): Map<string, PlayFacts> {
  const facts = new Map<string, PlayFacts>();
  const unique = [...new Set(bookIds)];
  // Within SQLite's limit on bound values.
  for (let at = 0; at < unique.length; at += 500) {
    readInto(facts, db, profileId, unique.slice(at, at + 500));
  }
  return facts;
}

function groupBy<T>(rows: readonly T[], keyOf: (row: T) => string | null): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    if (key === null) continue;
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

const byBook = <T extends { bookId: string }>(rows: readonly T[]) =>
  new Map(rows.map((row) => [row.bookId, row]));

function readInto(facts: Map<string, PlayFacts>, db: Db, profileId: string, ids: string[]): void {
  const files = groupBy(
    db
      .select({ bookId: bookFiles.bookId, file: presentFileColumns })
      .from(bookFiles)
      .where(and(inArray(bookFiles.bookId, ids), isNull(bookFiles.missingSince)))
      .orderBy(asc(bookFiles.bookId), asc(bookFiles.idx))
      .all(),
    (f) => f.bookId,
  );
  const found = [...files.keys()];
  if (found.length === 0) return;

  const shown = new Map<string, BookDetail['book']>();
  // By fifty: for more than that the list reads every link with a catalog.
  for (let at = 0; at < found.length; at += 50) {
    for (const book of listBooksById(db, profileId, found.slice(at, at + 50), 'all')) {
      shown.set(book.id, book);
    }
  }
  const rows = new Map(
    db
      .select({
        id: books.id,
        location: books.location,
        source: books.source,
        addonItem: books.addonItem,
      })
      .from(books)
      .where(inArray(books.id, found))
      .all()
      .map((b) => [b.id, b]),
  );
  const entries = byBook(
    db
      .select({
        bookId: libraryEntries.bookId,
        speed: libraryEntries.speed,
        finishedAt: libraryEntries.finishedAt,
        lastPlayedAt: libraryEntries.lastPlayedAt,
        asPodcast: libraryEntries.asPodcast,
        parts: libraryEntries.parts,
        voiceEq: libraryEntries.voiceEq,
        skipSilence: libraryEntries.skipSilence,
        evenLoudness: libraryEntries.evenLoudness,
      })
      .from(libraryEntries)
      .where(and(eq(libraryEntries.profileId, profileId), inArray(libraryEntries.bookId, found)))
      .all(),
  );
  const places = byBook(
    db
      .select({
        bookId: progress.bookId,
        fileLocation: progress.fileLocation,
        filePositionMs: progress.filePositionMs,
        bookPositionMs: progress.bookPositionMs,
      })
      .from(progress)
      .where(and(eq(progress.profileId, profileId), inArray(progress.bookId, found)))
      .all(),
  );
  const chapterLists = groupBy(
    db
      .select({
        bookId: chapters.bookId,
        chapter: { title: chapters.title, startMs: chapters.startMs, found: chapters.found },
      })
      .from(chapters)
      .where(inArray(chapters.bookId, found))
      .orderBy(asc(chapters.bookId), asc(chapters.idx))
      .all(),
    (c) => c.bookId,
  );
  // Only the first file's: a server's tags can hold a long description.
  const tags = new Map(
    db
      .select({ bookId: bookFiles.bookId, kindTags: bookFiles.kindTags })
      .from(bookFiles)
      .where(
        inArray(
          bookFiles.location,
          [...files.values()].flatMap((list) => list[0]?.file.location ?? []),
        ),
      )
      .all()
      .map((f) => [f.bookId, f.kindTags]),
  );
  const downloading = byBook(
    db
      .select({ bookId: downloads.bookId, state: downloads.state })
      .from(downloads)
      .where(inArray(downloads.bookId, found))
      .all(),
  );
  const sealed = byBook(
    db
      .select({
        bookId: streamHeaders.bookId,
        addonUrl: streamHeaders.addonUrl,
        headers: streamHeaders.headers,
      })
      .from(streamHeaders)
      .where(inArray(streamHeaders.bookId, found))
      .all(),
  );
  const shows = groupBy(
    db
      .select({
        bookId: episodes.bookId,
        guid: episodes.guid,
        feedUrl: podcasts.feedUrl,
        url: episodes.url,
        mime: episodes.mime,
        size: episodes.size,
        extras: episodes.extras,
        // Null for a show the profile doesn't follow.
        followed: subscriptions.podcastId,
        skipIntroMs: subscriptions.skipIntroMs,
        skipOutroMs: subscriptions.skipOutroMs,
        voiceEq: subscriptions.voiceEq,
        skipSilence: subscriptions.skipSilence,
        evenLoudness: subscriptions.evenLoudness,
        audioChoice: subscriptions.audioChoice,
      })
      .from(episodes)
      .innerJoin(podcasts, eq(podcasts.id, episodes.podcastId))
      .leftJoin(
        subscriptions,
        and(
          eq(subscriptions.podcastId, episodes.podcastId),
          eq(subscriptions.profileId, profileId),
        ),
      )
      .where(inArray(episodes.bookId, found))
      .all(),
    (e) => e.bookId,
  );

  // The book's synced name (`bookKey`), which the listener's own chapters are kept by.
  const keyOf = (id: string): string | null => {
    const row = rows.get(id);
    if (row?.source !== 'feed') return row?.location ?? null;
    const episode = shows.get(id)?.[0];
    return episode ? episodeKey(episode.feedUrl, episode.guid) : null;
  };
  const own = new Map(
    db
      .select({ bookKey: ownChapters.bookKey, chapters: ownChapters.chapters })
      .from(ownChapters)
      .where(
        and(
          eq(ownChapters.profileId, profileId),
          inArray(
            ownChapters.bookKey,
            found.flatMap((id) => keyOf(id) ?? []),
          ),
        ),
      )
      .all()
      .map((o) => [o.bookKey, o.chapters]),
  );
  const series = linkedSeriesByKey(
    db,
    [...rows.values()].map((b) => b.location),
  );

  for (const id of ids) {
    const book = shown.get(id);
    const row = rows.get(id);
    const present = files.get(id)?.map((f) => f.file);
    if (!book || !row || !present) continue;
    const entry = entries.get(id);
    const saved = resumePointIn(present, places.get(id), entry, book.durationMs);
    if (!saved) continue;
    const list = (chapterLists.get(id) ?? []).map((c) => c.chapter);
    const ownList = own.get(keyOf(id) ?? '');
    const episode = shows.get(id)?.[0];
    const show = shows.get(id)?.find((e) => e.followed !== null);
    const login = sealed.get(id);
    facts.set(id, {
      detail: bookDetail({
        book,
        files: present,
        chapters: list,
        own: ownList ? fitOwnChapters(ownList, book.durationMs, list) : null,
        speed: entry?.speed,
        tags: tags.get(id),
        linkedSeries: series.get(row.location) ?? null,
      }),
      saved,
      trim: { skipIntroMs: show?.skipIntroMs ?? 0, skipOutroMs: show?.skipOutroMs ?? 0 },
      live: row.addonItem?.live === true,
      mime: row.addonItem?.mime ?? null,
      auto:
        episode && !holdsFile(downloading.get(id)?.state)
          ? automaticFilesIn(audioFilesOf(episode), episode.audioChoice)
          : null,
      marks: episodeMarksIn(entry, present),
      // An episode of a show the profile follows takes the show's choices.
      sound: pickOverrides(
        show
          ? {
              voiceEq: show.voiceEq,
              skipSilence: show.skipSilence,
              evenLoudness: show.evenLoudness,
            }
          : entry,
      ),
      chaptersUrl: episode?.extras?.chaptersUrl ?? null,
      streamHeaders: login
        ? {
            addonUrl: login.addonUrl,
            headers: login.headers,
            playsFrom: row.addonItem?.addonUrl ?? null,
          }
        : null,
    });
  }
}
