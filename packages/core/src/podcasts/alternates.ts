// A feed's `podcast:alternateEnclosure` files, and picking one.
import { and, eq, inArray } from 'drizzle-orm';

import type { Db } from '../db';
import { bookFiles, downloads, episodes, subscriptions } from '../schema';
import { asArray, htmlToText, isNode, textOf, type XmlNode } from './xml';

/** One audio `podcast:alternateEnclosure`, at its first web address. */
export type FeedAlternate = {
  url: string;
  mime: string | null;
  /** Bytes; 0 when the feed gives none. */
  size: number;
  /** Bits per second, when the feed gives it. */
  bitrate: number | null;
  title: string | null;
  /** `podcast:integrity type="sri"`: one or more hashes such as `sha256-…`. */
  integrity: string | null;
  default: boolean;
};

const isHttp = (url: string) => /^https?:\/\//i.test(url);
const orNull = (text: string) => (text === '' ? null : text);

function positiveNumber(text: string): number | null {
  const n = Number(text.trim());
  return text.trim() !== '' && Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Every audio alternate of an item, the one marked `default` first. Sources of other schemes
 * are skipped: the player streams over HTTP only. PGP signatures are not kept: there is no key
 * to check them against.
 */
export function alternatesOf(item: XmlNode): FeedAlternate[] {
  const list: FeedAlternate[] = [];
  for (const alt of asArray(item['podcast:alternateEnclosure']).filter(isNode)) {
    const type = textOf(alt['@_type']);
    if (!type.toLowerCase().startsWith('audio/')) continue;
    const url = asArray(alt['podcast:source'])
      .filter(isNode)
      .map((s) => textOf(s['@_uri']))
      .find(isHttp);
    if (!url || list.some((a) => a.url === url)) continue;
    const sri = asArray(alt['podcast:integrity'])
      .filter(isNode)
      .find((i) => textOf(i['@_type']).toLowerCase() === 'sri');
    list.push({
      url,
      mime: type,
      size: positiveNumber(textOf(alt['@_length'])) ?? 0,
      bitrate: positiveNumber(textOf(alt['@_bitrate'])),
      title: orNull(htmlToText(textOf(alt['@_title']))),
      integrity: sri ? orNull(textOf(sri['@_value']).trim()) : null,
      default: textOf(alt['@_default']) === 'true',
    });
  }
  return [...list.filter((a) => a.default), ...list.filter((a) => !a.default)];
}

/**
 * A file an episode can play. `key` names it the same way in every episode of a show, so a
 * choice made once holds for the next episode: `enclosure` for the feed's own file.
 */
export type AudioFile = Omit<FeedAlternate, 'default'> & { key: string };

export const ENCLOSURE_KEY = 'enclosure';
/** Always the smallest file the episode offers. */
export const SMALLEST_KEY = 'smallest';

const alternateKey = (a: FeedAlternate) =>
  `alt:${a.title ?? `${a.mime ?? ''} ${a.bitrate === null ? '' : Math.round(a.bitrate / 1000)}`}`;

/** The feed's own file first, then every other audio alternate. */
export function audioFilesOf(episode: {
  url: string;
  mime: string | null;
  size: number;
  extras: { alternates?: FeedAlternate[] } | null;
}): AudioFile[] {
  const alternates = episode.extras?.alternates ?? [];
  // The enclosure may also be listed as an alternate, with its hash and bitrate.
  const same = alternates.find((a) => a.url === episode.url);
  const files: AudioFile[] = [
    {
      url: episode.url,
      mime: episode.mime ?? same?.mime ?? null,
      size: episode.size || (same?.size ?? 0),
      bitrate: same?.bitrate ?? null,
      title: same?.title ?? null,
      integrity: same?.integrity ?? null,
      key: ENCLOSURE_KEY,
    },
  ];
  for (const a of alternates) {
    if (a.url === episode.url) continue;
    // Two alternates that look alike (no title, same type and bitrate) keep apart by their order.
    const base = alternateKey(a);
    let key = base;
    for (let i = 2; files.some((f) => f.key === key); i++) key = `${base}#${i}`;
    files.push({
      url: a.url,
      mime: a.mime,
      size: a.size,
      bitrate: a.bitrate,
      title: a.title,
      integrity: a.integrity,
      key,
    });
  }
  return files;
}

/** By size, else by bitrate when no file has a size; the first when neither is known. */
function smallest(files: AudioFile[]): AudioFile | undefined {
  const sized = files.filter((f) => f.size > 0);
  if (sized.length > 1) return sized.reduce((a, b) => (b.size < a.size ? b : a));
  const rated = files.filter((f) => f.bitrate !== null);
  if (rated.length > 1)
    return rated.reduce((a, b) => ((b.bitrate ?? 0) < (a.bitrate ?? 0) ? b : a));
  return files[0];
}

/**
 * The file to play. `choice` is the show's: null is automatic (the feed's own file, the
 * smallest on mobile data), `smallest`, or a file's key; a key this episode lacks is automatic.
 */
export function pickAudioFile(
  files: AudioFile[],
  choice: string | null,
  metered: boolean,
): AudioFile | undefined {
  const chosen = choice && choice !== SMALLEST_KEY ? files.find((f) => f.key === choice) : null;
  if (chosen) return chosen;
  if (choice === SMALLEST_KEY || metered) return smallest(files);
  return files[0];
}

const CODECS: [RegExp, string][] = [
  [/mpeg|mp3/, 'MP3'],
  [/opus/, 'Opus'],
  [/ogg|vorbis/, 'Ogg Vorbis'],
  [/aac|mp4|m4a/, 'AAC'],
  [/flac/, 'FLAC'],
  [/wav/, 'WAV'],
];

/** “MP3, 128 kbit/s”, or the feed's own title; empty when the feed says nothing about it. */
export function audioFileLabel(file: AudioFile): string {
  if (file.title) return file.title;
  const mime = file.mime?.toLowerCase() ?? '';
  const codec = CODECS.find(([pattern]) => pattern.test(mime))?.[1] ?? '';
  const rate = file.bitrate === null ? '' : `${Math.round(file.bitrate / 1000)} kbit/s`;
  return [codec, rate].filter((s) => s !== '').join(', ');
}

/** Which file every episode of a show plays, per profile; null is automatic. Syncs. */
export function setAudioChoice(
  db: Db,
  profileId: string,
  podcastId: string,
  choice: string | null,
  now: number,
): void {
  db.update(subscriptions)
    .set({ audioChoice: choice, updatedAt: now })
    .where(and(eq(subscriptions.profileId, profileId), eq(subscriptions.podcastId, podcastId)))
    .run();
}

function episodeFilesOfBook(db: Db, bookId: string) {
  const episode = db
    .select({
      podcastId: episodes.podcastId,
      url: episodes.url,
      mime: episodes.mime,
      size: episodes.size,
      extras: episodes.extras,
    })
    .from(episodes)
    .where(eq(episodes.bookId, bookId))
    .get();
  return episode ? { podcastId: episode.podcastId, files: audioFilesOf(episode) } : null;
}

function audioChoiceOf(db: Db, profileId: string, podcastId: string): string | null {
  return (
    db
      .select({ audioChoice: subscriptions.audioChoice })
      .from(subscriptions)
      .where(and(eq(subscriptions.profileId, profileId), eq(subscriptions.podcastId, podcastId)))
      .get()?.audioChoice ?? null
  );
}

/** Done or on its way; a failed one holds no file. */
export const holdsFile = (state: DownloadState | undefined) =>
  state !== undefined && state !== 'failed';

type DownloadState = typeof downloads.$inferSelect.state;

const isDownload = (db: Db, bookId: string) => holdsFile(downloadStates(db, [bookId]).get(bookId));

function downloadStates(db: Db, bookIds: readonly string[]): Map<string, DownloadState> {
  const rows = db
    .select({ bookId: downloads.bookId, state: downloads.state })
    .from(downloads)
    .where(inArray(downloads.bookId, [...bookIds]))
    .all();
  return new Map(rows.map((r) => [r.bookId, r.state]));
}

/**
 * Points an episode's book at the file its show's choice and the connection call for. The book
 * keeps its ID and its file its location, so the place, bookmarks and what syncs stay. A book
 * with a download, done or on its way, keeps the file it downloads. Returns whether it changed.
 */
export const chooseEpisodeFile = (
  db: Db,
  profileId: string,
  bookId: string,
  metered: boolean,
  now: number,
): boolean => chooseEpisodeFiles(db, profileId, [bookId], metered, now).length > 0;

/**
 * `chooseEpisodeFile` for many books in a few queries (M126); other books are left alone.
 * Returns the books it changed.
 */
export function chooseEpisodeFiles(
  db: Db,
  profileId: string,
  bookIds: readonly string[],
  metered: boolean,
  now: number,
): string[] {
  const changed: string[] = [];
  const unique = [...new Set(bookIds)];
  // Within SQLite's limit on bound values.
  for (let i = 0; i < unique.length; i += 500) {
    const ids = unique.slice(i, i + 500);
    const picks = new Map<string, AudioFile>();
    const rows = db
      .select({
        bookId: episodes.bookId,
        url: episodes.url,
        mime: episodes.mime,
        size: episodes.size,
        extras: episodes.extras,
        audioChoice: subscriptions.audioChoice,
      })
      .from(episodes)
      .leftJoin(
        subscriptions,
        and(
          eq(subscriptions.podcastId, episodes.podcastId),
          eq(subscriptions.profileId, profileId),
        ),
      )
      .where(inArray(episodes.bookId, ids))
      .all();
    for (const row of rows) {
      if (row.bookId === null || picks.has(row.bookId)) continue;
      const pick = pickAudioFile(audioFilesOf(row), row.audioChoice, metered);
      if (pick) picks.set(row.bookId, pick);
    }
    if (picks.size === 0) continue;
    const states = downloadStates(db, [...picks.keys()]);
    const files = new Map<string, { id: string; uri: string }[]>();
    for (const { bookId, ...file } of db
      .select({ bookId: bookFiles.bookId, id: bookFiles.id, uri: bookFiles.uri })
      .from(bookFiles)
      .where(inArray(bookFiles.bookId, [...picks.keys()]))
      .all()) {
      if (bookId !== null) files.set(bookId, [...(files.get(bookId) ?? []), file]);
    }
    for (const id of ids) {
      const pick = picks.get(id);
      const [file, ...more] = files.get(id) ?? [];
      if (!pick || !file || more.length > 0 || file.uri === pick.url) continue;
      if (holdsFile(states.get(id))) continue;
      db.update(bookFiles)
        .set({ uri: pick.url, relPath: pick.url, size: pick.size, updatedAt: now })
        .where(eq(bookFiles.id, file.id))
        .run();
      changed.push(id);
    }
  }
  return changed;
}

/** The SRI hash the feed gives for the file at `url` of an episode's book, if any. */
export function episodeFileIntegrity(db: Db, bookId: string, url: string): string | null {
  return episodeFilesOfBook(db, bookId)?.files.find((f) => f.url === url)?.integrity ?? null;
}

/**
 * The two files an automatic choice moves between, for a streamed episode: the feed's own and the
 * smallest. The playback service picks one by the connection when it starts the episode by
 * itself, for Up Next or the car with the app closed (M121). Null when the show has a fixed
 * choice, the episode has a download, or there is only one file to play.
 */
export function automaticEpisodeFiles(
  db: Db,
  profileId: string,
  bookId: string,
): { unmetered: string; metered: string } | null {
  const found = episodeFilesOfBook(db, bookId);
  if (!found) return null;
  const files = automaticFilesIn(found.files, audioChoiceOf(db, profileId, found.podcastId));
  return files && isDownload(db, bookId) ? null : files;
}

/** The two files `automaticEpisodeFiles` gives, for an episode without a download. */
export function automaticFilesIn(
  files: AudioFile[],
  audioChoice: string | null,
): { unmetered: string; metered: string } | null {
  if (audioChoice !== null) return null;
  const unmetered = pickAudioFile(files, null, false);
  const metered = pickAudioFile(files, null, true);
  if (!unmetered || !metered || unmetered.url === metered.url) return null;
  return { unmetered: unmetered.url, metered: metered.url };
}
