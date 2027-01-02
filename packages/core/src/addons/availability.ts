// Where a catalog item can be heard from, for the badge on its cover.
import type { ContentType } from '@lelap/sdk';
import { and, eq, like } from 'drizzle-orm';

import type { Db } from '../db';
import { findBook, indexBooks } from '../importers/match';
import { type LibraryBooks, unsharedBooks } from '../library/bookChanges';
import { type LibraryBook, onDevice } from '../library/queries';
import { settings } from '../schema';
import { type Fetcher, fetchMeta, type InstalledAddon } from './client';
import { findSources, type Sources, sourceRequests, workIds } from './sources';
import { APP_PROTOCOL_VERSION } from './revision';
import { streamedBookFinder } from './streamed';

/**
 * Where a catalog item can be heard from, for the badge on its cover. `local` is a file or a
 * finished download on this device; `stream` names the listener's
 * server that holds it, or else the first add-on that has a stream for it;
 * `none` means every add-on that could have one answered without.
 */
export type Availability = { kind: 'local' } | { kind: 'stream'; addon: string } | { kind: 'none' };

/** A catalog item, as far as its badge needs it. */
export type WorkRef = { type: ContentType; id: string; name: string; author?: string };

export const workKey = (work: { type: string; id: string }) => `${work.type}\n${work.id}`;

/** Where `SourceCache` keeps a work's answer: under the app's protocol revision too (M156). */
export const sourceCacheKey = (
  work: { type: string; id: string },
  revision: number = APP_PROTOCOL_VERSION,
) => `${revision}\n${workKey(work)}`;

/**
 * Finds items already in the library: `local` for a finished download or a book in the phone's
 * folder, `stream` with the server's name for one on a server of the listener's that is not
 * downloaded, null for anything else. A book from a folder or server is known by its title and
 * author. Reads the library once, on the first lookup; make a new one when the library changes.
 */
export function libraryLookup(
  db: Db,
  profileId: string,
  library: LibraryBooks = unsharedBooks(db),
): (work: WorkRef) => Availability | null {
  let index: Map<string, LibraryBook[]> | null = null;
  let downloaded: Set<string> | null = null;
  const findStreamed = streamedBookFinder(db);
  const load = () => {
    // A book the listener hid is not one they have: wanted books ask the add-ons instead.
    index ??= indexBooks(library.read(profileId));
    downloaded ??= new Set([...index.values()].flat().flatMap((b) => (b.downloaded ? [b.id] : [])));
    return { index, downloaded };
  };
  // Screens ask again on every render; remember the answers.
  const answers = new Map<string, Availability | null>();
  const lookup = (work: WorkRef): Availability | null => {
    const { index, downloaded } = load();
    const streamed = findStreamed(work.type, work.id);
    if (streamed !== null && downloaded.has(streamed)) return { kind: 'local' };
    if (work.type !== 'audiobook') return null;
    const book = findBook(index, work.name, work.author ? [work.author] : []);
    if (book?.source !== 'local') return null;
    return onDevice(book) ? { kind: 'local' } : { kind: 'stream', addon: book.server ?? '' };
  };
  return (work) => {
    const key = workKey(work);
    let answer = answers.get(key);
    if (answer === undefined) answers.set(key, (answer = lookup(work)));
    return answer;
  };
}

/**
 * One `libraryLookup` for everything on screen: each row of Home asks, and one index of 10,000
 * books per row held the app up for seconds at every library change. `change` is any number that
 * is new when the library may have changed.
 */
export function libraryLookups(
  db: Db,
  library: LibraryBooks = unsharedBooks(db),
): (change: number, profileId: string) => ReturnType<typeof libraryLookup> {
  let last: { change: number; profileId: string; find: ReturnType<typeof libraryLookup> } | null =
    null;
  return (change, profileId) => {
    if (last?.change !== change || last.profileId !== profileId) {
      last = { change, profileId, find: libraryLookup(db, profileId, library) };
    }
    return last.find;
  };
}

const verdict = (sources: Sources): Availability | null => {
  const first = sources.found[0];
  if (first) return { kind: 'stream', addon: first.addon.manifest.name };
  // An add-on that did not answer might have had one: no verdict yet.
  return sources.failed.length > 0 ? null : { kind: 'none' };
};

/**
 * Whether any add-on streams this work, or null when it can't tell. When none has it by the
 * catalog's ID, the work's meta is read for its external IDs (a reading tracker's `hardcover:`
 * book is known to LibriVox by its `ol:` ID), and those are asked too.
 */
export async function streamAvailability(
  fetcher: Fetcher,
  addons: InstalledAddon[],
  type: ContentType,
  id: string,
): Promise<Availability | null> {
  try {
    const first = verdict(await findSources(fetcher, addons, type, id));
    if (first?.kind !== 'none') return first;
    const meta = await fetchMeta(fetcher, addons, type, id);
    const externalIds = meta?.meta.externalIds;
    const before = sourceRequests(addons, type, [id]);
    const after = sourceRequests(addons, type, workIds(id, externalIds));
    const changed = after.some((r, i) => r.id !== before[i]?.id) || after.length !== before.length;
    if (!changed) return first;
    return verdict(await findSources(fetcher, addons, type, id, externalIds));
  } catch {
    return null;
  }
}

export type SourceCacheOptions = {
  /** How long a found stream is trusted. */
  foundTtlMs?: number;
  /** How long "no source" is trusted; shorter, since add-ons gain books. */
  noneTtlMs?: number;
  /** Requests in flight at once. */
  concurrency?: number;
  /** Pause between two requests starting, so a fast scroll never becomes a storm. */
  spacingMs?: number;
  /** Waiting items kept; older ones are dropped, as they have scrolled out of sight. */
  maxPending?: number;
  /** The app's protocol revision, which every answer is kept under; for tests. */
  revision?: number;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
};

type Entry = { value: Availability; at: number };
type Ask = (work: WorkRef) => Promise<Availability | null>;

/**
 * Remembers per work which add-ons answered `stream`, and asks lazily: callers name the items on
 * screen, the cache asks for the newest first, a few at a time, and tells subscribers on change.
 */
export class SourceCache {
  private readonly entries = new Map<string, Entry>();
  private readonly pending = new Map<string, WorkRef>();
  private readonly inFlight = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private readonly options: Required<SourceCacheOptions>;
  private running = 0;
  private lastStart = -Infinity;
  private generation = 0;

  constructor(
    private ask: Ask,
    options: SourceCacheOptions = {},
  ) {
    this.options = {
      foundTtlMs: 24 * 60 * 60_000,
      noneTtlMs: 6 * 60 * 60_000,
      concurrency: 2,
      spacingMs: 250,
      maxPending: 40,
      revision: APP_PROTOCOL_VERSION,
      now: () => Date.now(),
      wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      ...options,
    };
  }

  /** An answer is the app's revision's own (M156): a newer app never reuses an older one's. */
  private key(work: { type: string; id: string }): string {
    return sourceCacheKey(work, this.options.revision);
  }

  /** A fresh answer for this work, if there is one. */
  get(work: { type: string; id: string }): Availability | undefined {
    const entry = this.entries.get(this.key(work));
    if (!entry) return undefined;
    const ttl = entry.value.kind === 'none' ? this.options.noneTtlMs : this.options.foundTtlMs;
    return this.options.now() - entry.at < ttl ? entry.value : undefined;
  }

  /** Stores an answer found elsewhere, such as on the item page. */
  set(work: { type: string; id: string }, value: Availability): void {
    this.entries.set(this.key(work), { value, at: this.options.now() });
    this.emit();
  }

  /** Asks for these works unless known; the newest asks go first. */
  request(works: WorkRef[]): void {
    for (const work of works) {
      const key = this.key(work);
      if (this.get(work) !== undefined || this.inFlight.has(key)) continue;
      // Re-inserting moves the work to the end, which is asked first.
      this.pending.delete(key);
      this.pending.set(key, work);
    }
    while (this.pending.size > this.options.maxPending) {
      const oldest = this.pending.keys().next().value;
      if (oldest === undefined) break;
      this.pending.delete(oldest);
    }
    this.pump();
  }

  /** Forgets every answer, for example when the installed add-ons change. */
  clear(): void {
    this.generation++;
    this.entries.clear();
    this.pending.clear();
    this.emit();
  }

  /** Swaps the function that asks, for new add-ons, and forgets what the old ones said. */
  reset(ask: Ask): void {
    this.ask = ask;
    this.clear();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit() {
    for (const listener of this.listeners) listener();
  }

  private next(): WorkRef | undefined {
    const keys = [...this.pending.keys()];
    const key = keys[keys.length - 1];
    if (key === undefined) return undefined;
    const work = this.pending.get(key);
    this.pending.delete(key);
    return work;
  }

  private pump() {
    while (this.running < this.options.concurrency && this.pending.size > 0) {
      const work = this.next();
      if (!work) return;
      void this.run(work);
    }
  }

  private async run(work: WorkRef) {
    const key = this.key(work);
    const generation = this.generation;
    this.running++;
    this.inFlight.add(key);
    try {
      const gap = this.lastStart + this.options.spacingMs - this.options.now();
      this.lastStart = Math.max(this.options.now(), this.lastStart + this.options.spacingMs);
      if (gap > 0) await this.options.wait(gap);
      const value = await this.ask(work);
      if (value && generation === this.generation) {
        this.entries.set(key, { value, at: this.options.now() });
        this.emit();
      }
    } finally {
      this.inFlight.delete(key);
      this.running--;
      this.pump();
    }
  }
}

// Wanted works live in the settings table under keys `getSettings` ignores and sync never
// sends, like the source choice, so they need no migration.
const WANTED_PREFIX = 'wanted:';
const wantedKey = (type: string, id: string) => `${WANTED_PREFIX}${type}:${id}`;

export type WantedWork = WorkRef & {
  /** Whether a source was known at the last check; only a change to true is news. */
  playable: boolean;
  addedAt: number;
  checkedAt: number | null;
  /**
   * Where it came from when not from a want-to-read shelf, such as `goodreads` for an import
   * (M102). Those stay until the listener removes them: no shelf lists them.
   */
  from?: string;
  cover?: string;
};

function parseWanted(value: string): WantedWork | null {
  try {
    const v = JSON.parse(value) as Partial<WantedWork>;
    if (typeof v.type !== 'string' || typeof v.id !== 'string' || typeof v.name !== 'string')
      return null;
    return {
      type: v.type,
      id: v.id,
      name: v.name,
      ...(typeof v.author === 'string' ? { author: v.author } : {}),
      playable: v.playable === true,
      addedAt: typeof v.addedAt === 'number' ? v.addedAt : 0,
      checkedAt: typeof v.checkedAt === 'number' ? v.checkedAt : null,
      ...(typeof v.from === 'string' ? { from: v.from } : {}),
      ...(typeof v.cover === 'string' && /^https?:\/\//.test(v.cover) ? { cover: v.cover } : {}),
    };
  } catch {
    return null;
  }
}

function writeWanted(db: Db, profileId: string, work: WantedWork, now: number) {
  const value = JSON.stringify(work);
  db.insert(settings)
    .values({ profileId, key: wantedKey(work.type, work.id), value, updatedAt: now })
    .onConflictDoUpdate({
      target: [settings.profileId, settings.key],
      set: { value, updatedAt: now },
    })
    .run();
}

/** Every work this profile wants to read, oldest first. */
export function listWanted(db: Db, profileId: string): WantedWork[] {
  return db
    .select({ value: settings.value })
    .from(settings)
    .where(and(eq(settings.profileId, profileId), like(settings.key, `${WANTED_PREFIX}%`)))
    .all()
    .flatMap((row) => {
      const work = parseWanted(row.value);
      return work ? [work] : [];
    })
    .sort((a, b) => a.addedAt - b.addedAt);
}

/**
 * Makes the wanted list match the want-to-read shelves: new works are added and, with `prune`,
 * works gone from every shelf are dropped. Leave `prune` off when a shelf could not be read.
 */
export function rememberWanted(
  db: Db,
  profileId: string,
  works: (WorkRef & { playable?: boolean })[],
  now: number,
  { prune = true }: { prune?: boolean } = {},
): void {
  const known = new Map(listWanted(db, profileId).map((w) => [workKey(w), w]));
  const keep = new Set(works.map(workKey));
  db.transaction((tx) => {
    for (const work of works) {
      const old = known.get(workKey(work));
      if (old) {
        if (work.playable === true && !old.playable)
          writeWanted(tx, profileId, { ...old, playable: true, checkedAt: now }, now);
        continue;
      }
      writeWanted(
        tx,
        profileId,
        {
          type: work.type,
          id: work.id,
          name: work.name,
          ...(work.author ? { author: work.author } : {}),
          playable: work.playable === true,
          addedAt: now,
          checkedAt: work.playable === undefined ? null : now,
        },
        now,
      );
    }
    for (const [key, old] of known) {
      if (!prune || keep.has(key) || old.from !== undefined) continue;
      tx.delete(settings)
        .where(
          and(eq(settings.profileId, profileId), eq(settings.key, wantedKey(old.type, old.id))),
        )
        .run();
    }
  });
}

/**
 * Adds works the listener wants to read from elsewhere, such as a Goodreads import, marked with
 * `from`. A work already wanted stays as it is. Returns how many were new.
 */
export function addWanted(
  db: Db,
  profileId: string,
  works: (WorkRef & { cover?: string })[],
  from: string,
  now: number,
): number {
  const known = new Set(listWanted(db, profileId).map(workKey));
  let added = 0;
  db.transaction((tx) => {
    for (const work of works) {
      if (known.has(workKey(work))) continue;
      known.add(workKey(work));
      added++;
      writeWanted(
        tx,
        profileId,
        {
          type: work.type,
          id: work.id,
          name: work.name,
          ...(work.author ? { author: work.author } : {}),
          ...(work.cover ? { cover: work.cover } : {}),
          playable: false,
          addedAt: now,
          checkedAt: null,
          from,
        },
        now,
      );
    }
  });
  return added;
}

/** Takes a work off the wanted list, such as one from an import the listener no longer wants. */
export function removeWanted(db: Db, profileId: string, work: { type: string; id: string }): void {
  db.delete(settings)
    .where(and(eq(settings.profileId, profileId), eq(settings.key, wantedKey(work.type, work.id))))
    .run();
}

/**
 * Asks again for wanted works that had no source, oldest check first, at most `limit` per run.
 * Returns the works that just became playable, already marked so they never alert twice. The
 * first check only sets the baseline: a book that played all along is no news.
 */
export async function checkWanted(
  db: Db,
  profileId: string,
  ask: (work: WantedWork) => Promise<Availability | null>,
  now: number,
  limit = 10,
): Promise<WantedWork[]> {
  const due = listWanted(db, profileId)
    .filter((w) => !w.playable)
    .sort((a, b) => (a.checkedAt ?? 0) - (b.checkedAt ?? 0))
    .slice(0, limit);
  const playable: WantedWork[] = [];
  // One at a time: this runs in the background, where nothing is waiting on it.
  for (const work of due) {
    const answer = await ask(work);
    if (answer === null) continue;
    const next = { ...work, playable: answer.kind !== 'none', checkedAt: now };
    writeWanted(db, profileId, next, now);
    if (next.playable && work.checkedAt !== null) playable.push(next);
  }
  return playable;
}

// Asked once per profile, so declining is never followed by more asking.
const ALERTS_ASKED = 'wanted-alerts-asked';

/** Whether this profile was asked to allow “Now playable” notifications. */
export function wantedAlertsAsked(db: Db, profileId: string): boolean {
  return (
    db
      .select({ value: settings.value })
      .from(settings)
      .where(and(eq(settings.profileId, profileId), eq(settings.key, ALERTS_ASKED)))
      .get() !== undefined
  );
}

export function setWantedAlertsAsked(db: Db, profileId: string, now: number): void {
  db.insert(settings)
    .values({ profileId, key: ALERTS_ASKED, value: 'true', updatedAt: now })
    .onConflictDoNothing()
    .run();
}
