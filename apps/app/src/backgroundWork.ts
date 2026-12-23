// What the tasks in background.ts do: the refresh, and the server tasks the playback service asks
// for (M123). Loaded when one runs, with or without a screen.
import { appErrorEvent, sendPlacesInTask } from '@lelap/core';
import * as BackgroundTask from 'expo-background-task';
import { AppState } from 'react-native';

import { addWork } from './addons';
import { refreshWanted } from './availability';
import { db, openDb } from './db';
import { loadDiagnosticsSwitch, logDiagnostic } from './diagnostics';
import { foldJournal, playBook, relocateBook } from './player';
import { refreshPodcasts } from './podcasts';
import { loadActiveProfile } from './profile';
import { flushServerPlaces } from './serverPlaces';
import { syncOnce } from './sync';

/** What a run without the UI needs first; harmless when the UI is up too. */
async function prepare(): Promise<void> {
  // Migrated first, as before any screen: the app may have been updated and not opened since.
  await openDb();
  loadActiveProfile();
  // The app reads the switch when its UI opens, which a background run never does.
  loadDiagnosticsSwitch();
}

/** New episodes, auto-downloads, sync and “Now playable”, about once an hour. */
export async function refreshInBackground(): Promise<BackgroundTask.BackgroundTaskResult> {
  try {
    await prepare();
    // Places the player saved with the app closed reach their servers (M100); add-on servers'
    // run in a sandbox without a screen (M123).
    await foldJournal(false).catch(() => {});
    await flushServerPlaces(true);
    // New episodes, then auto-downloads (inside refreshPodcasts), then sync.
    await refreshPodcasts(true, true);
    await syncOnce();
    // Last: it asks add-ons, and a slow one must not hold up the rest.
    await refreshWanted().catch(() => {});
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch (error) {
    logDiagnostic(appErrorEvent(error, 'error'));
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
}

export type ServerTask = { kind?: string; bookId?: string; type?: string; id?: string };

/** What the playback service asked for. */
export async function runServerTask(data: ServerTask | undefined): Promise<void> {
  try {
    await prepare();
    if (data?.kind === 'locate' && data.bookId) {
      await relocateBook(data.bookId);
    } else if (data?.kind === 'play' && data.type && data.id) {
      // Added as the item's Play button adds it, then played from its place.
      await playBook(await addWork(data.type, data.id));
    } else {
      // With the app on screen its own player reports already queued the pause.
      if (AppState.currentState !== 'active') await foldJournal(false).catch(() => {});
      await sendPlacesInTask(
        db,
        () => flushServerPlaces(true),
        (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      );
    }
  } catch (error) {
    logDiagnostic(appErrorEvent(error, 'error'));
  }
}
