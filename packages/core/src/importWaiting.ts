// Changes from an import or from sync whose books aren't on this device yet: kept, and applied
// after a scan brings the books, such as once a server is added. Without them an import or a sync
// before the servers lost places, tags and bookmarks.
import type { Db } from './db';
import type { IdGenerator } from './ids';
import { deviceValue, setDeviceValue } from './profiles';
import { toOwnNames } from './remote/sharedNames';
import { tombstones } from './schema';
import { bookIdForKey } from './sync/keys';
import { applyOps, type Op } from './sync/ops';

/** The device value holding the changes that wait, and until when each does. */
export const IMPORT_WAITING_KEY = 'importWaiting';

/** How long changes wait for their books; a server never added again lets them go. */
export const IMPORT_WAIT_MS = 90 * 24 * 60 * 60 * 1000;

const MAX_WAITING = 50_000;

type Waiting = { op: Op; until: number };

/** The book a change is about, by its synced name; null for one that names none. */
export function bookOfOp(op: Op): string | null {
  switch (op.type) {
    case 'progress':
    case 'entry':
    case 'upNext':
    case 'tags':
    case 'hidden':
    case 'chapters':
    case 'rating':
      return op.key;
    case 'bookmark':
    case 'link':
      return op.data?.book ?? null;
    default:
      return null;
  }
}

function read(db: Db): Waiting[] {
  const text = deviceValue(db, IMPORT_WAITING_KEY);
  if (!text) return [];
  try {
    const parsed: unknown = JSON.parse(text);
    return Array.isArray(parsed) ? (parsed as Waiting[]) : [];
  } catch {
    return [];
  }
}

function write(db: Db, waiting: Waiting[], now: number): void {
  setDeviceValue(db, IMPORT_WAITING_KEY, JSON.stringify(waiting.slice(-MAX_WAITING)), now);
}

const rowOf = (op: Op) => `${op.type}\n${'profile' in op ? op.profile : ''}\n${op.key}`;

/** For each change whether its book is here; null for one that names none. Asks once per book. */
function booksHere(db: Db, ops: Op[]): (boolean | null)[] {
  const here = new Map<string, boolean>();
  return toOwnNames(db, ops).map((op) => {
    const book = bookOfOp(op);
    if (book === null) return null;
    const known = here.get(book) ?? bookIdForKey(db, book) !== null;
    here.set(book, known);
    return known;
  });
}

/** Those of `ops` whose book isn't here; checked after they were applied. */
function unplaced(db: Db, ops: Op[]): Op[] {
  const here = booksHere(db, ops);
  return ops.filter((_, i) => here[i] === false);
}

/**
 * Whether a removal among `ops` takes a waiting change with it: of the same row, its profile or its
 * streamed book, and not older.
 */
function removedBy(ops: Op[]): (op: Op) => boolean {
  const rows = new Map<string, number>();
  const people = new Map<string, number>();
  for (const op of ops) {
    if (op.type !== 'delete') continue;
    const [gone, key] =
      op.kind === 'profile' ? [people, op.key] : [rows, `${op.kind}\n${op.profile}\n${op.key}`];
    gone.set(key, Math.max(gone.get(key) ?? 0, op.at));
  }
  const bookGone = (op: Op) => rows.get(`book\n\n${bookOfOp(op)}`) ?? -Infinity;
  return (op) =>
    op.at <= (rows.get(rowOf(op)) ?? -Infinity) ||
    op.at <= bookGone(op) ||
    ('profile' in op && op.at <= (people.get(op.profile) ?? -Infinity));
}

/** Keeps changes that found no book, after they were applied; returns how many of them wait. */
export function keepWaiting(db: Db, ops: Op[], now: number): number {
  const before = read(db);
  const byRow = new Map(before.map((w) => [rowOf(w.op), w]));
  for (const op of unplaced(db, ops)) {
    const row = rowOf(op);
    const held = byRow.get(row);
    // Per row only the newest change counts, as when it is applied.
    if (!held || held.op.at <= op.at) byRow.set(row, { op, until: now + IMPORT_WAIT_MS });
  }
  if (byRow.size === 0) return 0;
  const removed = removedBy(ops);
  const waiting = [...byRow.values()].filter((w) => !removed(w.op));
  const same = waiting.length === before.length && waiting.every((w, i) => w === before[i]);
  if (!same) write(db, waiting, now);
  const rows = new Set(ops.map(rowOf));
  return waiting.filter((w) => rows.has(rowOf(w.op))).length;
}

/** The types that need their book; the others are kept by the book's name when they are applied. */
const NEED_BOOK = new Set<Op['type']>(['progress', 'entry', 'bookmark', 'upNext', 'tags']);

/** The same for what sync brought. */
export function keepWaitingSync(db: Db, ops: Op[], now: number): void {
  keepWaiting(
    db,
    ops.filter((op) => op.type === 'delete' || NEED_BOOK.has(op.type)),
    now,
  );
}

/** What was removed on this device itself, such as a profile, as the changes sync sends. */
const removedHere = (db: Db): Op[] =>
  db
    .select()
    .from(tombstones)
    .all()
    .map((t) => ({
      type: 'delete',
      kind: t.kind,
      profile: t.profileId,
      key: t.key,
      at: t.deletedAt,
    }));

/** How many changes wait for their books. */
export function waitingCount(db: Db): number {
  return read(db).length;
}

/**
 * Applies the waiting changes whose books are here now, after a scan; the rest go on waiting
 * until their time is up. Returns how many found their book.
 */
export function applyWaiting(db: Db, now: number, newId: IdGenerator): number {
  const all = read(db);
  if (all.length === 0) return 0;
  const removed = removedBy(removedHere(db));
  const live = all.filter((w) => w.until > now && !removed(w.op));
  const here = booksHere(
    db,
    live.map((w) => w.op),
  );
  const ready = live.filter((_, i) => here[i]);
  if (ready.length > 0)
    applyOps(
      db,
      ready.map((w) => w.op),
      now,
      newId,
    );
  const rest = live.filter((_, i) => !here[i]);
  if (rest.length !== all.length) write(db, rest, now);
  return ready.length;
}
