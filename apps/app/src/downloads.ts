// Downloads of streamed books: starting, deleting and their Wi-Fi and charging rules.
import { isLineOf, t } from './i18n';
import {
  applyDownloadStatuses,
  canChooseFolder,
  type DownloadEntry,
  downloadFailureEvent,
  getDownload,
  getSettings,
  hasRoomFor,
  isFolderError,
  isLocalAddress,
  keepSavedParts,
  listDownloads,
  moveCheckInterval,
  planDownload,
  removeDownload,
  requestDownload,
  sharedHeaders,
  type Settings,
} from '@lelap/core';
import type { Meta } from '@lelap/sdk';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';

import { locateAddonBook } from './addonLocate';
import { coverAtAddressInUse, coverElsewhere } from './addresses';
import { showAlert } from './dialog';
import { queryClient } from './addons';
import { db } from './db';
import { logDiagnostic } from './diagnostics';
import { onMobileData, pickEpisodeFile } from './episodeFiles';
import { formatBytes } from './format';
import * as audio from './platform/audio';
import * as native from './platform/downloads';
import { reloadBook, resendQueue, useLibrary } from './player';
import { keepTranscripts } from './podcasting';
import { profileId } from './profile';
import { dropTranscripts } from './savedTranscripts';
import { askLocalNetwork } from './localNetwork';
import { fileAccess, fileAccessElsewhere } from './remote';

export type { DownloadLocation, DownloadStatus } from './platform/downloads';

const DOWNLOADS_KEY = ['downloads'];
const LOCATION_KEY = ['download-location'];
const POLL_RUNNING_MS = 1_500;
const POLL_WAITING_MS = 10_000;

export const rulesOf = (settings: Settings): native.DownloadRules => ({
  wifiOnly: settings.downloadOnWifiOnly,
  chargingOnly: settings.downloadWhileChargingOnly,
});

const currentRules = () => rulesOf(getSettings(db, profileId));

/** Notifications for the progress bar, and leave to run while the phone sleeps. */
async function askForBackgroundWork(): Promise<void> {
  if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  }
  if (native.isIgnoringBatteryOptimizations()) return;
  showAlert(
    t('Download while the phone sleeps'),
    t(
      'Android holds background work back while the screen is off. Let Lelap run in the background so a book can download overnight.',
    ),
    [
      { text: t('Not now'), style: 'cancel' },
      { text: t('Allow'), onPress: () => void native.requestBatteryExemption() },
    ],
  );
}

/** Starts downloading a streamed book in the library. `meta` is kept for offline use. */
export async function startDownload(
  bookId: string,
  meta: Meta | null,
  /** False for downloads nobody just asked for, such as auto-download: they never show a dialog. */
  ask = true,
): Promise<void> {
  const first = listDownloads(db).length === 0;
  // An episode downloads the file its show plays; the smaller one on mobile data only when
  // downloads may use it. A loaded episode downloads the file it plays, so the stream stays.
  if ((await audio.getState().catch(() => null))?.bookId !== bookId) {
    pickEpisodeFile(bookId, onMobileData() && !currentRules().wifiOnly);
  }
  const plan = planDownload(db, bookId);
  // A browser's quota is often a few gigabytes: a book that can't fit isn't started.
  if (!native.RULES_APPLY) {
    const room = await native.storage().catch(() => null);
    // Downloads still running take their share too; their written parts count twice, to be safe.
    const pending = listDownloads(db)
      .filter((d) => d.state === 'queued' && d.bookId !== bookId)
      .reduce((sum, d) => sum + d.bytesTotal, 0);
    const free = Math.max(0, (room?.freeBytes ?? 0) - pending);
    if (room && !hasRoomFor(plan.bytesMissing, free)) {
      if (ask) {
        showAlert(
          t('Not enough space'),
          t('{title} needs {size}, and this browser has {free} left for Lelap.', {
            title: plan.title,
            size: formatBytes(plan.bytesMissing),
            free: formatBytes(free),
          }),
        );
      }
      return;
    }
    // So the browser doesn't clear the downloads when its disk runs low.
    void native.keepStorage();
  }
  // An add-on server says where the files are now, such as Plex away from home (M123).
  await locateAddonBook(bookId, profileId);
  // Files on a server: S3 links signed now, WebDAV with its login (sent to that host only).
  const access = plan.files.map((f) => fileAccess({ uri: f.url, rootId: f.rootId, bookId }));
  // A server's other address (M146): a download held for Wi-Fi or a charger may start where
  // the address in use now is silent, and the worker then takes this one.
  const elsewhere = plan.files.map((f) => fileAccessElsewhere({ uri: f.url, rootId: f.rootId }));
  const coverAway = plan.cover && coverElsewhere(plan.cover.url);
  // Android 17: a server at home needs local network access, asked for now; without it the
  // download would only fail. The worker checks again, in case access is taken away later.
  const localNetwork = access.some((a) => isLocalAddress(a.uri));
  // A home address held as the other one is asked for too, as the worker may need it; turned
  // down, the download still goes ahead from the address in use.
  const homeElsewhere = elsewhere.some((a) => a !== null && isLocalAddress(a.uri));
  if ((localNetwork || homeElsewhere) && ask) {
    const allowed = await askLocalNetwork(true);
    if (!allowed && localNetwork) return;
  }
  requestDownload(db, plan, meta, Date.now());
  await native.enqueue(
    {
      ...plan,
      files: plan.files.map((f, i) => ({
        url: access[i]?.uri ?? f.url,
        name: f.name,
        size: f.size,
        ...(f.integrity ? { integrity: f.integrity } : {}),
        ...(elsewhere[i] ? { also: elsewhere[i].uri } : {}),
      })),
      cover: plan.cover && {
        ...plan.cover,
        url: coverAtAddressInUse(plan.cover.url),
        ...(coverAway ? { also: coverAway } : {}),
      },
      headers: sharedHeaders(access),
      ...(localNetwork ? { localNetwork: true } : {}),
    },
    currentRules(),
  );
  void queryClient.invalidateQueries({ queryKey: DOWNLOADS_KEY });
  // The transcripts go with the files, so they show offline too (M159); on mobile data with
  // Wi-Fi only on, they wait for the download to finish.
  if (!(onMobileData() && currentRules().wifiOnly)) void keepTranscripts(bookId);
  if (first) await askForBackgroundWork();
}

/** Cancels or deletes a download; the book stays in the library and streams again. */
export async function deleteDownload(bookId: string): Promise<void> {
  removeDownload(db, bookId, Date.now());
  dropTranscripts(bookId);
  // Switch the player to the stream before the files go. The book itself may be gone already.
  await reloadBook(bookId, true).catch(() => {});
  // Up Next and the car stream it from now on too.
  await resendQueue().catch(() => {});
  await native.remove(bookId);
  void queryClient.invalidateQueries({ queryKey: DOWNLOADS_KEY });
}

/**
 * Cancels a download that has not finished. A book downloaded before keeps the parts it had, and
 * its new parts stream; any other download is removed.
 */
export async function cancelDownload(bookId: string): Promise<void> {
  const kept = keepSavedParts(db, bookId, Date.now());
  if (!kept) return deleteDownload(bookId);
  // The worker finds every file there and is done; the book's job lists only those from now on.
  await native.enqueue(kept, currentRules());
  void queryClient.invalidateQueries({ queryKey: DOWNLOADS_KEY });
}

/** Asks what to do with a downloaded book whose server has new parts (M10). */
export function askNewParts(entry: DownloadEntry, act: (task: () => Promise<void>) => void): void {
  showAlert(
    newPartsLabel(entry.newParts),
    t('The book got new parts on its server. They stream until you download them.'),
    [
      { text: t('Close'), style: 'cancel' },
      {
        text: t('Remove download'),
        style: 'destructive',
        onPress: () => act(() => deleteDownload(entry.bookId)),
      },
      {
        text: t('Download new parts'),
        onPress: () => act(() => startDownload(entry.bookId, null)),
      },
    ],
  );
}

/** Whether a finished download lacks parts the book got later. */
export const lacksNewParts = (entry: DownloadEntry) =>
  entry.state === 'done' && entry.savedParts > 0 && entry.newParts > 0;

const newPartsLabel = (n: number) =>
  n === 1 ? t('1 new part streams') : t('{n} new parts stream', { n });

/** Applies changed rules to downloads that have not finished. */
export function applyRules(settings: Settings): Promise<void> {
  return native.setRules(rulesOf(settings));
}

/** Reads the worker's statuses and folds them into the database. */
async function syncDownloads(onChange: () => void): Promise<Map<string, native.DownloadStatus>> {
  const statuses = await native.statuses();
  const fold = applyDownloadStatuses(db, native.directory(), statuses, Date.now());
  for (const orphan of fold.orphans) {
    await native.remove(orphan);
    dropTranscripts(orphan);
  }
  for (const bookId of fold.changed) {
    const row = getDownload(db, bookId);
    if (row?.state === 'failed') logDiagnostic(downloadFailureEvent(bookId, row.error));
    // A paused book picks up its new files now, or streams when they are gone; a playing one at
    // its next load.
    if (row?.state !== 'queued') await reloadBook(bookId, false).catch(() => {});
    if (row?.state === 'done') {
      // Transcripts that couldn't be fetched when it was queued (M159).
      void keepTranscripts(bookId);
    }
  }
  if (fold.changed.length > 0) {
    onChange();
    // Before old copies go: books queued in the service's Up Next get their new paths.
    await resendQueue().catch(() => {});
  }
  // Books that moved to another folder: the old copies go once the player reads the new ones.
  // A book that is playing keeps them until it pauses; a reload then switches it over.
  for (const status of statuses.filter((s) => s.oldCopies && !fold.orphans.includes(s.bookId))) {
    const playing = await audio.getState().catch(() => null);
    if (playing?.bookId === status.bookId) {
      if (playing.playing) continue;
      await reloadBook(status.bookId, false).catch(() => {});
    }
    await native.releaseOld(status.bookId, status.location ?? null).catch(() => {});
  }
  return new Map(
    statuses.filter((s) => !fold.orphans.includes(s.bookId)).map((s) => [s.bookId, s]),
  );
}

/** Live statuses by book ID, polled while a download is waiting or running. */
export function useDownloadStatuses(): Map<string, native.DownloadStatus> {
  const { refresh } = useLibrary();
  const query = useQuery({
    queryKey: DOWNLOADS_KEY,
    queryFn: () => syncDownloads(refresh),
    // Local work: it keeps polling while the browser is offline, so downloads show as waiting.
    networkMode: 'always',
    refetchInterval: (q) => {
      const states = [...(q.state.data?.values() ?? [])].map((s) => s.state);
      if (states.includes('running')) return POLL_RUNNING_MS;
      return states.includes('waiting') ? POLL_WAITING_MS : false;
    },
  });
  return query.data ?? new Map();
}

/**
 * Where downloads go. Polled while earlier downloads are to move there, and each poll folds the books
 * that have landed, so the player reads them from their new place.
 */
export function useDownloadLocation(): native.DownloadLocation | undefined {
  const query = useQuery({
    queryKey: LOCATION_KEY,
    networkMode: 'always',
    queryFn: async () => {
      const location = await native.location();
      void queryClient.invalidateQueries({ queryKey: DOWNLOADS_KEY });
      return location;
    },
    refetchInterval: (q) => (q.state.data ? moveCheckInterval(q.state.data) : false),
  });
  return query.data;
}

/**
 * Android's folder picker for downloads; the ones already made move there in the background. Does
 * nothing in a kids profile, whose Settings don't offer it.
 */
export async function chooseDownloadFolder(): Promise<void> {
  if (!canChooseFolder(db, profileId)) return;
  if (await native.chooseLocation()) {
    await queryClient.invalidateQueries({ queryKey: LOCATION_KEY });
  }
}

/** Downloads go back inside Lelap; the ones in the chosen folder move back too. */
export async function resetDownloadFolder(): Promise<void> {
  if (!canChooseFolder(db, profileId)) return;
  await native.resetLocation();
  await queryClient.invalidateQueries({ queryKey: LOCATION_KEY });
}

const askGrownUp = () =>
  `${t('Lelap can’t use the download folder.')} ${t('Ask a grown-up to choose the folder again.')}`;

/**
 * Why a download failed, for who looks now: a kids profile, which can't choose the folder, is told
 * to ask a grown-up. The error itself is kept as the worker wrote it, as downloads are shared.
 */
export function downloadError(error: string | null): string | null {
  if (error === null || canChooseFolder(db, profileId)) return error;
  return isFolderError(error, isLineOf) ? askGrownUp() : error;
}

/** How the download folder reads in Settings. */
export function describeLocation(location: native.DownloadLocation): string {
  const path = location.path ?? '';
  const where =
    location.uri === null
      ? t('Inside Lelap on the phone. Removed with the app and not seen by file managers.')
      : location.volume === 'removable'
        ? path
          ? t('{path} on the SD card.', { path })
          : t('The top of the SD card.')
        : path
          ? t('{path} on the phone.', { path })
          : t('The top of the phone’s storage.');
  if (!location.available) {
    if (!canChooseFolder(db, profileId)) return `${where} ${askGrownUp()}`;
    return `${where} ${t('It can’t be reached. Put the SD card back, or choose another folder.')}`;
  }
  if (location.waiting === 0) return where;
  if (location.moving) {
    const left =
      location.waiting === 1
        ? t('Moving downloads: 1 left.')
        : t('Moving downloads: {n} left.', { n: location.waiting });
    return `${where} ${left}`;
  }
  return `${where} ${downloadError(location.error) ?? t('Some downloads are still in the old folder.')}`;
}

/** Keeps downloads folded in while the app runs and when it returns to the foreground. */
export function DownloadSync() {
  useDownloadStatuses();
  useDownloadLocation();
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (status) => {
      if (status !== 'active') return;
      // A move that stopped, or waited for an SD card, carries on.
      void native
        .resumeMove()
        .catch(() => {})
        .finally(() => void queryClient.invalidateQueries({ queryKey: LOCATION_KEY }));
      void queryClient.invalidateQueries({ queryKey: DOWNLOADS_KEY });
    });
    return () => subscription.remove();
  }, []);
  return null;
}

function waitingFor(rules: native.DownloadRules): string {
  if (!native.RULES_APPLY) return t('Waiting for a connection');
  if (rules.wifiOnly && rules.chargingOnly) return t('Waiting for Wi-Fi and a charger');
  if (rules.wifiOnly) return t('Waiting for Wi-Fi');
  if (rules.chargingOnly) return t('Waiting for a charger');
  return t('Waiting for a connection');
}

export type DownloadView = {
  label: string;
  /** 0–1 while downloading. */
  progress: number | null;
  failed: boolean;
};

/** How a download reads on screen. */
export function describeDownload(
  entry: DownloadEntry,
  status: native.DownloadStatus | undefined,
  settings: Settings,
): DownloadView {
  if (lacksNewParts(entry)) {
    return {
      label: `${t('Downloaded')} · ${newPartsLabel(entry.newParts)}`,
      progress: null,
      failed: false,
    };
  }
  if (entry.state === 'done') {
    return {
      label:
        entry.bytesTotal > 0
          ? `${t('Downloaded')} · ${formatBytes(entry.bytesTotal)}`
          : t('Downloaded'),
      progress: null,
      failed: false,
    };
  }
  if (entry.state === 'failed') {
    return {
      label: downloadError(entry.error) ?? t('The download failed.'),
      progress: null,
      failed: true,
    };
  }
  if (status?.state === 'running') {
    const total = status.bytesTotal || entry.bytesTotal;
    const progress = total > 0 ? Math.min(1, status.bytesDone / total) : null;
    return {
      label:
        progress === null
          ? `${t('Downloading')} · ${formatBytes(status.bytesDone)}`
          : `${t('Downloading')} · ${t('{percent}% of {size}', { percent: Math.floor(progress * 100), size: formatBytes(total) })}`,
      progress,
      failed: false,
    };
  }
  return { label: waitingFor(rulesOf(settings)), progress: null, failed: false };
}
