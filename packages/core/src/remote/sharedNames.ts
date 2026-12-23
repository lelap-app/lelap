// The names of add-on servers in sync and exports: the same on every device (M16).
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { and, eq, like, type SQL, sql } from 'drizzle-orm';

import type { Db } from '../db';
import { SERIES_ORDER_PREFIX } from '../library/series';
import { RATING_PREFIX } from '../ratings';
import {
  hiddenBooks,
  libraryRoots,
  ownChapters,
  playlists,
  type RemoteSource,
  settings,
  tombstones,
  workLinks,
} from '../schema';
import { withoutEndSlashes } from './http';

// A server from an add-on has a random key on each device, and its books are named by it
// (`addon-source:<key>/Dune`). The key stays: the player's journal, downloads and places hang on
// it. Only what leaves or enters the device is renamed, from the key to `shared` and back, so the
// same server's books match on another device and after a reinstall.

type AddonSource = Extract<RemoteSource, { type: 'addon' }>;

const SCHEME = 'addon-source:';

/** A Plex server's own certificate name; its IP comes before it, so home and away differ. */
const PLEX = /^[^.]+\.([0-9a-f]{32}\.plex\.direct)$/;

/** Where the server is, however its address was typed; null when the settings hold no address. */
function addressOf(settings: Record<string, string>): string | null {
  for (const value of Object.values(settings)) {
    if (!/^\s*https?:\/\//i.test(value)) continue;
    try {
      const url = new URL(value.trim());
      const plex = PLEX.exec(url.hostname)?.[1];
      return `${plex ?? url.host}${withoutEndSlashes(url.pathname)}${url.search}`;
    } catch {
      // Not an address after all.
    }
  }
  return null;
}

const sorted = (entries: [string, string][]) =>
  JSON.stringify(entries.sort(([a], [b]) => (a < b ? -1 : 1)));

/** Who logs in, and which server the sign-in found: its address already says where. */
const LOGIN = new Set(['user', 'username', 'email', 'account', 'server']);

/** What picks the books on a server, such as a folder, a genre or libraries; '' for all of them. */
function choiceOf(settings: Record<string, string>): string {
  const picked = Object.entries(settings).flatMap(([key, value]): [string, string][] => {
    const typed = value
      .split(',')
      .map((v) => v.trim().toLowerCase())
      .filter(Boolean)
      .join(',');
    return typed === '' || LOGIN.has(key) || /^https?:\/\//.test(typed) ? [] : [[key, typed]];
  });
  return picked.length === 0 ? '' : sorted(picked);
}

/**
 * A server's name in sync and exports: from its add-on, its address and what picks its books, not
 * its login. A hash, as an address can hold a key and exports are files.
 */
export function sharedServerName(remote: Pick<AddonSource, 'addonUrl' | 'settings'>): string {
  const address = addressOf(remote.settings);
  const place =
    address === null
      ? sorted(Object.entries(remote.settings))
      : `${address}\n${choiceOf(remote.settings)}`;
  return bytesToHex(sha256(utf8ToBytes(`${remote.addonUrl}\n${place}`))).slice(0, 32);
}

const addonRoots = (db: Db) =>
  db
    .select({ id: libraryRoots.id, remote: libraryRoots.remote })
    .from(libraryRoots)
    .all()
    .flatMap(({ id, remote }) => (remote?.type === 'addon' ? [{ id, remote }] : []));

/** A new server's shared name; a second one of the same name gets a number after it. */
export function freeSharedName(db: Db, remote: AddonSource): string {
  const taken = new Set(addonRoots(db).map((r) => r.remote.shared));
  const name = sharedServerName(remote);
  for (let i = 1; ; i++) {
    const free = i === 1 ? name : `${name}-${i}`;
    if (!taken.has(free)) return free;
  }
}

/**
 * Renames a server in what this device keeps by a book's name and not by its row: tags on it need
 * the book, but a list, a rating or a hidden mark can come from sync before the server is here,
 * and stay when it is removed. A row already under the new name is kept over the old one.
 */
export function renameStored(db: Db, from: string, to: string): void {
  const [was, is] = [`${SCHEME}${from}/`, `${SCHEME}${to}/`];
  for (const [table, column, before] of [
    [hiddenBooks, hiddenBooks.bookKey, ''],
    [ownChapters, ownChapters.bookKey, ''],
    [workLinks, workLinks.bookKey, ''],
    [tombstones, tombstones.key, ''],
    [settings, settings.key, RATING_PREFIX],
  ] as const) {
    const name = sql.identifier(column.name);
    const start = before + was;
    const old = sql`substr(${name}, 1, ${start.length}) = ${start}`;
    db.run(
      sql`update or ignore ${table} set ${name} = ${before + is} || substr(${name}, ${start.length + 1}) where ${old}`,
    );
    db.run(sql`delete from ${table} where ${old}`);
  }
  // Lists of names, as JSON. A book two devices added under a name each is in them once after this.
  const names = new Map([[from, to]]);
  for (const { id, items } of db.select().from(playlists).where(holds(playlists.items, was)).all())
    db.update(playlists)
      .set({ items: rename(items, names) as string[] })
      .where(eq(playlists.id, id))
      .run();
  for (const { profileId, key, value } of db.select().from(settings).where(orderHolds(was)).all())
    db.update(settings)
      .set({ value: JSON.stringify(rename(JSON.parse(value), names)) })
      .where(and(eq(settings.profileId, profileId), eq(settings.key, key)))
      .run();
}

/** Whether a list in this column names a book that starts so. */
const holds = (column: typeof playlists.items | typeof settings.value, start: string): SQL =>
  sql`instr(${column}, ${`"${start}`}) > 0`;

const orderHolds = (start: string): SQL | undefined =>
  and(like(settings.key, `${SERIES_ORDER_PREFIX}%`), holds(settings.value, start));

/**
 * A list and a series order hold books' names, so other devices already have this device's, with
 * the key in them. A millisecond makes the one under the shared name win over that copy, and
 * still lose to any real change. After reading the group, so a list another device renamed first
 * is taken over and not kept beside this one's.
 */
export function newerListsByOne(db: Db): void {
  for (const { remote } of addonRoots(db)) {
    const start = `${SCHEME}${remote.key}/`;
    db.update(playlists)
      .set({ updatedAt: sql`${playlists.updatedAt} + 1` })
      .where(holds(playlists.items, start))
      .run();
    db.update(settings)
      .set({ updatedAt: sql`${settings.updatedAt} + 1` })
      .where(orderHolds(start))
      .run();
  }
}

/** Names the servers an earlier version added; returns how many. */
export function nameUnnamedServers(db: Db, now: number): number {
  const unnamed = addonRoots(db).filter((r) => !r.remote.shared);
  for (const { id, remote } of unnamed) {
    const shared = freeSharedName(db, remote);
    db.update(libraryRoots)
      .set({ remote: { ...remote, shared }, updatedAt: now })
      .where(eq(libraryRoots.id, id))
      .run();
    renameStored(db, shared, remote.key);
  }
  return unnamed.length;
}

/** `value` with the server's key swapped in every location in it, by `names`. */
function rename(value: unknown, names: ReadonlyMap<string, string>): unknown {
  if (typeof value === 'string') {
    if (!value.startsWith(SCHEME)) return value;
    const end = value.indexOf('/');
    const name = names.get(value.slice(SCHEME.length, end));
    return name === undefined || end < 0 ? value : SCHEME + name + value.slice(end);
  }
  if (Array.isArray(value)) {
    const list = value.map((v) => rename(v, names));
    // Two names for one book, from two devices, are one now.
    return list.some((v, i) => typeof v === 'string' && v !== value[i]) ? [...new Set(list)] : list;
  }
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rename(v, names)]));
}

function renameAll<T>(list: T[], names: ReadonlyMap<string, string>): T[] {
  return names.size === 0 ? list : list.map((item) => rename(item, names) as T);
}

/**
 * Each server's key, its name in sync, and the name its settings give now: at a new address it
 * keeps the one in sync, but added again after a reinstall it gets the new one.
 */
function serverNames(db: Db): { key: string; shared: string; now: string }[] {
  const roots = addonRoots(db).flatMap(({ remote }) => {
    const { key, shared } = remote;
    return shared ? [{ key, shared, now: sharedServerName(remote) }] : [];
  });
  const free = (r: (typeof roots)[number]) =>
    roots.every((other) => other === r || (other.shared !== r.now && other.now !== r.now));
  return roots.map((r) => (free(r) ? r : { ...r, now: r.shared }));
}

/** Changes on their way out, with this device's servers under their shared names. */
export const toSharedNames = <T>(db: Db, ops: T[]): T[] =>
  renameAll(ops, new Map(serverNames(db).map((s) => [s.key, s.shared])));

/** The same for an export, whose reader adds the servers as they are now. */
export const toExportNames = <T>(db: Db, ops: T[]): T[] =>
  renameAll(ops, new Map(serverNames(db).map((s) => [s.shared, s.now])));

/** Changes from elsewhere, under this device's own keys; those already so stay as they are. */
export const toOwnNames = <T>(db: Db, ops: T[]): T[] =>
  renameAll(
    ops,
    new Map(
      serverNames(db).flatMap(({ key, shared, now }) => [
        [now, key],
        [shared, key],
      ]),
    ),
  );
