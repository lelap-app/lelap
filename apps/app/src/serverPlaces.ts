// Places kept on the listener's servers: sending them as the player moves and finishes.
import {
  addonPlaceReport,
  addonSettings,
  addonSourceHosts,
  audiobookshelfItemId,
  duePlaces,
  getBook,
  jellyfinItemId,
  jellyfinPlayedSince,
  listRoots,
  markJellyfinPlayed,
  nextPlaceDue,
  type PendingPlace,
  placeDone,
  placeFailed,
  placeOwner,
  placeToSend,
  queuePlace,
  queueSavedPlace,
  RemoteError,
  reportAudiobookshelfProgress,
  reportJellyfinProgress,
  reportLateAudiobookshelfProgress,
  sameAddonCode,
  ScrobbleTracker,
  startsBeforePlace,
  type TimelineFile,
  toBookPosition,
  toFilePosition,
  type TrackedEvent,
} from '@lelap/core';
import { offersPlaces } from '@lelap/sdk';

import { atServer } from './addresses';
import { codeFingerprint, sourceManifest } from './addonSources';
import { withKey } from './audiobookshelf';
import { withLogin } from './jellyfin';
import { db } from './db';
import type { PlayerState } from './platform/audio';
import { callAddonPlace } from './sandbox';

// Tells servers that keep places (Jellyfin, Audiobookshelf, add-ons with `place` such as
// Subsonic's bookmarks) where the listener is, at the moments the app saves its own place: on
// start and pause, about every five minutes while playing, and at the end of a book. Only for the
// server's owner: the profile that added it, else the first one. Each place waits in the outbox
// until the server takes it (M65), so one reported offline goes out later; a scan in between
// settles any difference (the newest place wins). Places the playback service saved with the app
// closed join them when its journal is folded in (M100). With the app closed, the service asks for
// a server task after each pause, and the background refresh sends what waits about hourly; add-on
// servers' places go too, in a sandbox without a screen (M123).

type Root = ReturnType<typeof listRoots>[number];

const tracker = new ScrobbleTracker();
const send = (url: string, init?: RequestInit) => fetch(url, init);

type Part = TimelineFile & { uri: string; rootId: string | null };

let timeline: { key: string; files: Part[] } | null = null;
function partsOf(bookId: string, profile: string): Part[] {
  const key = `${profile}/${bookId}`;
  if (timeline?.key !== key) timeline = { key, files: getBook(db, profile, bookId)?.files ?? [] };
  return timeline.files;
}

/** Forgets the cached parts of the playing book; a scan may have changed them. */
export function forgetServerPlaceParts(): void {
  timeline = null;
}

/**
 * Whether a book's server keeps places for `profile`, so the service asks for a server task after
 * each pause (M123).
 */
export function keepsServerPlaces(
  files: { rootId: string | null }[],
  profile: string,
  roots: () => Root[] = () => listRoots(db),
): boolean {
  const rootId = files[0]?.rootId;
  if (!rootId || files.some((f) => f.rootId !== rootId)) return false;
  const server = serverOf(rootId, roots);
  return !!server && server.owner === profile && !server.root.needsLogin;
}

/** Whether an add-on server takes places, with the login entered for the add-on it runs. */
function addonKeepsPlaces(remote: Extract<NonNullable<Root['remote']>, { type: 'addon' }>) {
  // Another file under the add-on's ID gets none of the login entered for the old one.
  if (!sameAddonCode(remote, codeFingerprint(remote.addonUrl))) return null;
  const manifest = sourceManifest(remote.addonUrl);
  return manifest && offersPlaces(manifest) ? manifest : null;
}

/** The server that keeps places for these files, and the profile it keeps them for. */
function serverOf(
  rootId: string | null | undefined,
  roots: () => Root[] = () => listRoots(db),
): { root: Root; owner: string } | null {
  const root = rootId ? roots().find((r) => r.id === rootId) : undefined;
  const remote = root?.remote;
  if (!root || !remote) return null;
  if (remote.type === 'addon') {
    if (!addonKeepsPlaces(remote)) return null;
  } else if (remote.type !== 'jellyfin' && remote.type !== 'audiobookshelf') {
    return null;
  }
  return { root, owner: placeOwner(db, remote.profileId) };
}

function report(events: TrackedEvent[], profile: string): void {
  let queued = false;
  for (const event of events) {
    const parts = partsOf(event.bookId, profile);
    const rootId = parts[0]?.rootId;
    if (!rootId || parts.some((p) => p.rootId !== rootId)) continue;
    const server = serverOf(rootId);
    if (!server || server.owner !== profile || server.root.needsLogin) continue;
    if (
      event.event === 'start' &&
      startsBeforePlace(event, getBook(db, profile, event.bookId)?.book.bookPositionMs ?? 0)
    ) {
      continue;
    }
    queuePlace(db, rootId, event);
    queued = true;
  }
  if (queued) void flushServerPlaces();
}

/** Feeds a player state; called on every state the player reports. */
export function trackServerPlaces(state: PlayerState, profile: string): void {
  const bookId = state.connected ? state.bookId : null;
  const positionMs =
    bookId && state.fileLocation
      ? toBookPosition(partsOf(bookId, profile), state.fileLocation, state.positionMs)
      : 0;
  report(
    tracker.update({ playing: state.playing && !state.ended, bookId, positionMs }, Date.now()),
    profile,
  );
}

/** The player finished a book: the server hears so too. */
export function serverPlacesFinished(bookId: string, at: number, profile: string): void {
  report([tracker.finished(bookId, at, 0)], profile);
}

/**
 * A place the playback service saved while the app's JavaScript didn't run, taken from its
 * journal: it waits for the book's server as a pause.
 */
export function queueJournalPlace(
  place: { bookId: string; fileLocation: string; filePositionMs: number; savedAt: number },
  profile: string,
): void {
  const parts = partsOf(place.bookId, profile);
  const rootId = parts[0]?.rootId;
  if (!rootId || parts.some((p) => p.rootId !== rootId)) return;
  // A file the book no longer has would put the place at its start.
  if (!parts.some((p) => p.location === place.fileLocation)) return;
  const server = serverOf(rootId);
  if (!server || server.owner !== profile || server.root.needsLogin) return;
  const positionMs = toBookPosition(parts, place.fileLocation, place.filePositionMs);
  queueSavedPlace(db, rootId, { bookId: place.bookId, positionMs, at: place.savedAt });
}

type Place = ReturnType<typeof placeToSend> & { retried: boolean };

/**
 * Whether a place that comes late must give way: the book was played on the server since, and the
 * next scan brings that place here. Audiobookshelf and add-ons see to it as they save.
 */
async function playedSince(root: Root, files: Part[], place: Place): Promise<boolean> {
  const remote = root.remote;
  if (!place.retried || remote?.type !== 'jellyfin') return false;
  const ids = files.flatMap((f) => jellyfinItemId(f.location) ?? []);
  return withLogin(
    root.id,
    remote,
    atServer(root.id, remote, (at) => jellyfinPlayedSince(send, at, ids, place.at, Date.now())),
  );
}

/** Sends one place; false when the server will never take it, such as for a file it dropped. */
async function sendPlace(root: Root, files: Part[], place: Place): Promise<boolean> {
  const remote = root.remote;
  const finished = place.event === 'finish';
  if (remote?.type === 'jellyfin') {
    if (finished) {
      for (const part of files) {
        const id = jellyfinItemId(part.location);
        if (!id) continue;
        await withLogin(
          root.id,
          remote,
          atServer(root.id, remote, (at) => markJellyfinPlayed(send, at, id, place.at)),
        );
      }
      return true;
    }
    const file = toFilePosition(files, place.positionMs);
    const id = jellyfinItemId(file.location);
    if (!id) return false;
    // A place sent late opens no playing session on the server.
    const state =
      place.event === 'pause' || place.retried
        ? 'pause'
        : place.event === 'start'
          ? 'start'
          : 'progress';
    await withLogin(
      root.id,
      remote,
      atServer(root.id, remote, (at) =>
        reportJellyfinProgress(send, at, id, file.positionMs, state),
      ),
    );
    return true;
  }
  if (remote?.type === 'audiobookshelf') {
    const itemId = audiobookshelfItemId(files[0]?.location ?? '');
    if (!itemId) return false;
    const whole = {
      positionMs: place.positionMs,
      durationMs: files.reduce((sum, p) => sum + Math.max(0, p.durationMs), 0),
      finished,
    };
    await withKey(
      root.id,
      atServer(root.id, remote, (at) =>
        place.retried
          ? reportLateAudiobookshelfProgress(send, at.url, at.token, itemId, {
              ...whole,
              at: place.at,
            })
          : reportAudiobookshelfProgress(send, at.url, at.token, itemId, whole),
      ),
    );
    return true;
  }
  if (remote?.type === 'addon') {
    const manifest = addonKeepsPlaces(remote);
    // A file of unknown length would put the place in the wrong file.
    if (!manifest || files.slice(0, -1).some((p) => p.durationMs <= 0)) return false;
    const last = files.at(-1);
    const file = finished
      ? { location: last?.location ?? '', positionMs: last?.durationMs ?? 0 }
      : toFilePosition(files, place.positionMs);
    const report = addonPlaceReport(root.location, files, {
      location: file.location,
      positionMs: file.positionMs,
      when: place.at,
      finished,
    });
    if (!report) return false;
    const { status } = await callAddonPlace({
      addonUrl: remote.addonUrl,
      sandboxId: root.id,
      hosts: addonSourceHosts(manifest, remote.settings),
      settings: addonSettings(remote),
      place: report,
    });
    if (status !== 200) throw new RemoteError(status, `The add-on answered ${status}.`);
    return true;
  }
  return false;
}

// 4xx other than a refused login, a timeout or too many requests: sending again won't help.
const isPermanent = (error: unknown) =>
  error instanceof RemoteError &&
  error.status >= 400 &&
  error.status < 500 &&
  ![401, 403, 408, 429].includes(error.status);

const LATE_MS = 30_000;

async function sendDue(now: number, all: boolean): Promise<void> {
  // One failure per server per round: the rest of its places wait with it.
  const unreachable = new Set<string>();
  const rows: PendingPlace[] = duePlaces(db, now, all);
  for (const row of rows) {
    const server = serverOf(row.rootId);
    const files = server ? (getBook(db, server.owner, row.bookId)?.files ?? []) : [];
    if (!server || files.length === 0) {
      placeDone(db, row);
      continue;
    }
    if (server.root.needsLogin || unreachable.has(row.rootId)) {
      placeFailed(db, row, now);
      continue;
    }
    // Late: tried before, or waited while the app was closed or a send ran.
    const retried = row.attempts > 0 || now - row.at > LATE_MS;
    const place = { ...placeToSend(db, server.owner, row), retried };
    try {
      if (!(await playedSince(server.root, files, place))) {
        await sendPlace(server.root, files, place);
      }
      placeDone(db, row);
    } catch (error) {
      if (isPermanent(error)) {
        placeDone(db, row);
      } else {
        unreachable.add(row.rootId);
        placeFailed(db, row, Date.now());
      }
    }
  }
}

let sending: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
// Asked for every waiting place while a round was running: one more round after it.
let allAfter = false;

/**
 * Sends the places that are due and plans the next try. `all` sends every waiting place now,
 * such as when the app comes to the front or a server task runs. Never throws; offline is normal.
 */
export function flushServerPlaces(all = false): Promise<void> {
  if (sending) {
    if (all) allAfter = true;
    return sending;
  }
  sending = (async () => {
    let everything = all;
    try {
      for (;;) {
        await sendDue(Date.now(), everything);
        if (!allAfter) break;
        everything = true;
        allAfter = false;
      }
    } catch {
      // The outbox keeps the places; the next flush tries again.
    } finally {
      sending = null;
      schedule();
    }
  })();
  return sending;
}

function schedule(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  const due = nextPlaceDue(db);
  if (due === null) return;
  timer = setTimeout(() => void flushServerPlaces(), Math.max(1_000, due - Date.now()));
}
