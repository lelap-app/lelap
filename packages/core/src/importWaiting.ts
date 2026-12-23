// Changes from an import whose books aren't on this device yet: kept, and applied after a scan
// brings the books, such as once a server is added. Without them an import before the servers
// lost places, tags and bookmarks while it said they were merged.
import type { Db } from './db';
import type { IdGenerator } from './ids';
import { deviceValue, setDeviceValue } from './profiles';
import { toOwnNames } from './remote/sharedNames';
import { bookIdForKey } from './sync/keys';
import { applyOps, type Op } from './sync/ops';

/** The device value holding the changes that wait, with when each import came in. */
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
      return op.data.book;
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

/** Keeps an import's changes that found no book; returns how many wait. */
export function keepWaiting(db: Db, ops: Op[], now: number): number {
  const byRow = new Map(read(db).map((w) => [rowOf(w.op), w]));
  for (const op of unplaced(db, ops)) {
    const row = rowOf(op);
    const had = byRow.get(row);
    // Per row only the newest change counts, as when it is applied.
    if (!had || had.op.at <= op.at) byRow.set(row, { op, until: now + IMPORT_WAIT_MS });
  }
  const waiting = [...byRow.values()];
  write(db, waiting, now);
  return waiting.length;
}

/** How many imported changes wait for their books. */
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
  const live = all.filter((w) => w.until > now);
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
