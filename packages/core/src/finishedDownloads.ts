// Which finished books' downloads can go: only those that can surely be fetched again.
import { type ContentType, hasParts } from '@lelap/sdk';
import { and, count, eq, isNotNull } from 'drizzle-orm';

import { bundledAddon } from './addons/bundled';
import { type Fetcher, fetchStreamAnswer } from './addons/client';
import { getLocalAddonCode } from './addons/local';
import { listAddons } from './addons/repository';
import { sourceRequests, workIds } from './addons/sources';
import type { Db } from './db';
import { downloadAllowed, type DownloadEntry, downloadSnapshot, listDownloads } from './downloads';
import { listeningStatus } from './library/byProgress';
import { FINISH_SETTLE_MS, heardAgain } from './library/heardAgain';
import { listRoots } from './library/scan';
import { sameAddonCode } from './remote/addon';
import { bookFiles, books, libraryEntries, progress, upNext } from './schema';

/** What decides whether a download may go with the finished ones. */
export type FinishedDownloadFacts = Pick<
  DownloadEntry,
  'state' | 'savedParts' | 'newParts' | 'requestedAt' | 'completedAt'
> & {
  source: 'local' | 'addon' | 'feed';
  /** Parts gone from the server since; the download may hold their only copy. */
  missingParts: number;
  /** The book is still on its server, and its source allows downloads. */
  downloadable: boolean;
  /** Its server is still added and lets Lelap in, or its add-on is still installed. */
  sourceHere: boolean;
  /** Its add-on was asked now and still has it (`stillOffered`); only for books from an add-on. */
  offered: boolean;
  /** For the profile that is looking. */
  finishedAt: number | null;
  lastPlayedAt: number | null;
  /** Another profile is partway through it: downloads are shared. */
  partwayElsewhere: boolean;
  /** In any profile's Up Next. */
  queued: boolean;
  playing: boolean;
};

/**
 * Whether a finished book's download may be offered for removal. A download can be the only copy
 * left, so a book stays whenever it might not come back, or might still be heard. The finished
 * mark stays when a book is heard again (M79), and an import sets it in the past: only a book
 * neither downloaded nor played since the mark counts.
 */
export function clearsWhenFinished(facts: FinishedDownloadFacts): boolean {
  const { finishedAt, lastPlayedAt, completedAt } = facts;
  if (finishedAt === null || completedAt === null || facts.source === 'feed') return false;
  const whole =
    facts.state === 'done' &&
    facts.savedParts > 0 &&
    facts.newParts === 0 &&
    facts.missingParts === 0;
  const comesBack =
    facts.downloadable && facts.sourceHere && (facts.source !== 'addon' || facts.offered);
  const since =
    facts.requestedAt > finishedAt ||
    completedAt > finishedAt ||
    (lastPlayedAt !== null && lastPlayedAt > finishedAt + FINISH_SETTLE_MS);
  const inUse = facts.partwayElsewhere || facts.queued || facts.playing;
  return whole && comesBack && !since && !inUse;
}

/** The servers that are still added and let Lelap in, by root ID. */
function openServers(db: Db): Set<string> {
  const open = listRoots(db).filter(({ remote, needsLogin }) => {
    if (!remote || needsLogin) return false;
    if (remote.type === 'audiobookshelf') return remote.keyRefused !== true;
    if (remote.type !== 'addon') return remote.refused === undefined;
    // A server listed by an add-on inside the app needs that add-on, with the same code.
    if (bundledAddon(remote.addonUrl)) return sameAddonCode(remote, null);
    const code = getLocalAddonCode(db, remote.addonUrl);
    return code !== null && sameAddonCode(remote, code.sha256);
  });
  return new Set(open.map((root) => root.id));
}

/** Every profile's standing in one book, from its entry and its place. */
function standings(db: Db, bookId: string) {
  const entries = db.select().from(libraryEntries).where(eq(libraryEntries.bookId, bookId)).all();
  const places = db
    .select({ profileId: progress.profileId, bookPositionMs: progress.bookPositionMs })
    .from(progress)
    .where(eq(progress.bookId, bookId))
    .all();
  const profiles = new Set([...entries, ...places].map((row) => row.profileId));
  return [...profiles].map((profileId) => {
    const entry = entries.find((e) => e.profileId === profileId);
    return {
      profileId,
      finishedAt: entry?.finishedAt ?? null,
      abandonedAt: entry?.abandonedAt ?? null,
      lastPlayedAt: entry?.lastPlayedAt ?? null,
      bookPositionMs: places.find((p) => p.profileId === profileId)?.bookPositionMs ?? 0,
      // A book shown as a podcast (M157) keeps marks per episode, also without a place.
      started: Object.values(entry?.parts ?? {}).some((p) => p.played !== null || p.positionMs > 0),
    };
  });
}

type Standing = ReturnType<typeof standings>[number];

const isPartway = (standing: Standing, durationMs: number): boolean => {
  const status = listeningStatus(standing);
  if (status === 'finished') return heardAgain({ ...standing, durationMs });
  return status === 'inProgress' || (status === 'notStarted' && standing.started);
};

type Now = {
  /** The book playing now, or about to go on. */
  playing: string | null;
  /** Books whose add-on was just asked and still has them, from `stillOffered`. */
  offered: ReadonlySet<string>;
};

/**
 * The downloads this profile has finished and can remove together, newest first. A book from an
 * add-on is among them only once `stillOffered` said so.
 */
export function finishedDownloads(db: Db, profileId: string, now: Now): DownloadEntry[] {
  const downloaded = listDownloads(db);
  if (downloaded.length === 0) return [];
  const servers = openServers(db);
  const installed = new Set(listAddons(db).map((a) => a.url));
  const queued = new Set(
    db
      .select({ bookId: upNext.bookId })
      .from(upNext)
      .all()
      .map((r) => r.bookId),
  );
  return downloaded.filter((entry) => {
    const everyone = standings(db, entry.bookId);
    const mine = everyone.find((s) => s.profileId === profileId);
    // Most downloads are not finished: they need no more reads.
    if (!mine || mine.finishedAt === null) return false;
    const book = db.select().from(books).where(eq(books.id, entry.bookId)).get();
    if (!book) return false;
    const missingParts =
      db
        .select({ n: count() })
        .from(bookFiles)
        .where(and(eq(bookFiles.bookId, book.id), isNotNull(bookFiles.missingSince)))
        .get()?.n ?? 0;
    return clearsWhenFinished({
      ...entry,
      source: book.source,
      missingParts,
      downloadable: book.missingSince === null && downloadAllowed(db, book.id),
      sourceHere:
        book.source === 'addon'
          ? installed.has(book.addonItem?.addonUrl ?? '')
          : servers.has(book.rootId ?? ''),
      offered: now.offered.has(book.id),
      finishedAt: mine.finishedAt,
      lastPlayedAt: mine.lastPlayedAt,
      partwayElsewhere: everyone.some((s) => s !== mine && isPartway(s, book.durationMs)),
      queued: queued.has(book.id),
      playing: now.playing === book.id,
    });
  });
}

/** The finished downloads from add-ons that could go if their add-on still has them: ask these. */
export function streamedFinished(db: Db, profileId: string, playing: string | null): string[] {
  const all = new Set(listDownloads(db).map((d) => d.bookId));
  return finishedDownloads(db, profileId, { playing, offered: all })
    .map((d) => d.bookId)
    .filter((id) => addonItemOf(db, id) !== null);
}

const addonItemOf = (db: Db, bookId: string) => {
  const book = db
    .select({ source: books.source, addonItem: books.addonItem })
    .from(books)
    .where(eq(books.id, bookId))
    .get();
  return book?.source === 'addon' ? book.addonItem : null;
};

const ASK_AT_ONCE = 4;

/**
 * Asks each book's add-on, past every cache, whether it still has the recording that was
 * downloaded, whole and free to download. Returns the books it said yes to; an add-on that is
 * gone, fails or can't be reached is no yes. Never throws.
 */
export async function stillOffered(
  fetcher: Fetcher,
  db: Db,
  bookIds: readonly string[],
): Promise<Set<string>> {
  const addons = listAddons(db);
  const offers = async (bookId: string): Promise<boolean> => {
    const item = addonItemOf(db, bookId);
    if (!item) return false;
    const type = item.type as ContentType;
    // The add-on may know the work only by an ID of the meta saved with the download.
    const ids = workIds(item.id, downloadSnapshot(db, bookId)?.externalIds);
    const [request] = sourceRequests(
      addons.filter((a) => a.url === item.addonUrl),
      type,
      ids,
    );
    if (!request) return false;
    const parts = db.select().from(bookFiles).where(eq(bookFiles.bookId, bookId)).all().length;
    const { found } = await fetchStreamAnswer(fetcher, request.addon, type, request.id, true);
    return found.some(
      ({ stream }) =>
        stream.sourceKey === item.sourceKey &&
        stream.downloadable !== false &&
        stream.live !== true &&
        stream.availability !== 'preparing' &&
        (hasParts(stream) ? stream.parts.length : 1) >= parts,
    );
  };
  const yes = new Set<string>();
  const left = [...bookIds];
  const ask = async () => {
    for (let id = left.shift(); id !== undefined; id = left.shift()) {
      if (await offers(id).catch(() => false)) yes.add(id);
    }
  };
  await Promise.all(Array.from({ length: ASK_AT_ONCE }, ask));
  return yes;
}
