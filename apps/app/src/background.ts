// Android's background tasks: defined here, done in backgroundWork.ts.
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import type { ServerTask } from './backgroundWork';
import { registerServerTask } from './platform/headless';

const TASK = 'lelap-background-refresh';
// Android runs it about this often, when the network is up and the battery is not low.
const EVERY_MINUTES = 60;
// Asked for by the playback service (M123, `@lelap/headless`): `places` after a pause of a book
// whose server keeps places, `locate` after it started a book from an add-on server by itself,
// `play` for an add-on's item found by voice or in Android Auto's search (M147).
const SERVER_TASK = 'lelap-server-task';

// Defined as the bundle's entry loads (`index.ts`), not with the first screen: a start without one
// draws nothing, so Expo Router never loads `app/`, and a task it can't find hangs the run
// (`scripts/check-background-entry.mjs`). The database and the rest load when a task runs.
TaskManager.defineTask(TASK, async () => (await import('./backgroundWork')).refreshInBackground());
TaskManager.defineTask<ServerTask>(SERVER_TASK, async ({ data }) =>
  (await import('./backgroundWork')).runServerTask(data),
);

/** Asks Android to run the refresh in the background from now on, and lets the service ask. */
export async function registerBackgroundRefresh(): Promise<void> {
  // Every start: the service finds the task by it, and a new install of the app has none yet.
  await registerServerTask(SERVER_TASK).catch(() => {});
  if (await TaskManager.isTaskRegisteredAsync(TASK)) return;
  await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: EVERY_MINUTES });
}
