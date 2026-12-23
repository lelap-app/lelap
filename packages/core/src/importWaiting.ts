// Changes from an import or from sync whose books aren't on this device yet: kept, and applied
// after a scan brings the books, such as once a server is added. Without them an import or a sync
// before the servers lost places, tags and bookmarks.
import { eq } from 'drizzle-orm';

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

/** Those of `ops` whose book isn't here; checked after they were applied. */
function unplaced(db: Db, ops: Op[]): Op[] {
  const own = toOwnNames(db, ops);
  return ops.filter((_, i) => {
    const op = own[i];
    const book = op ? bookOfOp(op) : null;
    return book !== null && bookIdForKey(db, book) === null;
  });
}

/** Whether a removal among `ops` takes a waiting change with it: of the same row, and not older. */
function removedBy(ops: Op[]): (op: Op) => boolean {
  const rows = new Map<string, number>();
  const people = new Map<string, number>();
  for (const op of ops) {
    if (op.type !== 'delete') continue;
    const [gone, key] =
      op.kind === 'profile' ? [people, op.key] : [rows, `${op.kind}\n${op.profile}\n${op.key}`];
    gone.set(key, Math.max(gone.get(key) ?? 0, op.at));
  }
  return (op) =>
    op.at <= (rows.get(rowOf(op)) ?? -Infinity) ||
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

/** When each profile deleted here went; a change from before that brings it back otherwise. */
const goneProfiles = (db: Db): Map<string, number> =>
  new Map(
    db
      .select({ id: tombstones.key, at: tombstones.deletedAt })
      .from(tombstones)
      .where(eq(tombstones.kind, 'profile'))
      .all()
      .map(({ id, at }) => [id, at]),
  );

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
  const gone = goneProfiles(db);
  const live = all.filter(
    ({ op, until }) =>
      until > now && !('profile' in op && (gone.get(op.profile) ?? -Infinity) >= op.at),
  );
  const own = toOwnNames(db, live);
  const ready = live.filter((_, i) => {
    const op = own[i]?.op;
    const book = op ? bookOfOp(op) : null;
    return book !== null && bookIdForKey(db, book) !== null;
  });
  if (ready.length > 0)
    applyOps(
      db,
      ready.map((w) => w.op),
      now,
      newId,
    );
  const rest = live.filter((w) => !ready.includes(w));
  if (rest.length !== all.length) write(db, rest, now);
  return ready.length;
}
